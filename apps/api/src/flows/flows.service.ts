import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AccessService } from '../access/access.service';
import { uuidv7 } from '../common/uuid';
import { DbService, RequestContext } from '../db/db.service';
import { assertLookupKey, lookupResolver } from '../lookups/lookup-keys';
import { prepareFlowImport, roleResolver } from './flows.rules';
import type { ExecutionInput, FlowCreate, FlowPatch, StepCreate, StepPatch, TaskCreate, TaskPatch } from './flows.schemas';

/** Vorlage des Mandanten (projectId = null) oder Ablauf eines Projekts */
export interface FlowScope {
  projectId: string | null;
}

export interface FlowRow {
  id: string;
  project_id: string | null;
  approach: string;
  name: string;
  description: string | null;
  source_flow_id: string | null;
  archived_at: string | null;
  step_count: number;
  task_count: number;
}
export interface FlowStepRow {
  id: string;
  step_key: string;
  name: string;
  sort_order: number;
}
export interface FlowTaskRow {
  id: string;
  flow_step_id: string;
  task_no: number;
  name: string;
  description: string | null;
  role_id: string | null;
  role_key: string | null;
  role_name: string | null;
  classification: string | null;
  tool: string | null;
  is_active: boolean;
  predecessor_ids: string[];
  execution_count: number;
}
export interface FlowDetail {
  flow: FlowRow;
  steps: FlowStepRow[];
  tasks: FlowTaskRow[];
  links: { id: string; from_task_id: string; to_task_id: string; label: string | null }[];
  /** Rollen des Mandanten (Auswahl Team) */
  roles: { id: string; key: string; name: string }[];
}

const FLOW_SELECT = `
  SELECT f.id, f.project_id, f.approach, f.name, f.description, f.source_flow_id, f.archived_at,
         f.updated_at, app_user_name(f.updated_by) AS updated_by_name,
         (SELECT count(*) FROM flow_step s WHERE s.flow_id = f.id)::int AS step_count,
         (SELECT count(*) FROM flow_task t WHERE t.flow_id = f.id)::int AS task_count
  FROM flow f`;

/** Datenbankfehler in verstaendliche Meldungen ohne interne Details uebersetzen */
function mapDbError(error: unknown): unknown {
  if (error instanceof HttpException) return error;
  const code = (error as { code?: string }).code;
  if (code === '23505') return new ConflictException('This entry already exists (key or number already in use).');
  if (code === '23503') return new ConflictException('The entry is still in use or a referenced entry does not exist.');
  if (code === '23514') return new BadRequestException('A value is not allowed.');
  return error;
}

/**
 * Process Flow: Schritte und Tasks je Migrationsvorgehen (Vorlage des Mandanten oder Kopie im Projekt) und
 * Ausfuehrung je Load Cycle und Migrationsobjekt.
 * Vorlagen: nur Mandanten-Administratoren. Projekt: flows.read / flows.write, Ausfuehrung flow_tasks.write,
 * Archivieren und endgueltiges Loeschen eines Ablaufs zusaetzlich archive.manage (Regel 13).
 */
@Injectable()
export class FlowsService {
  constructor(
    private readonly db: DbService,
    private readonly access: AccessService,
  ) {}

  /** Mandantenkontext, Rechtepruefung, Fehlerubersetzung */
  private run<T>(ctx: RequestContext, scope: FlowScope, write: boolean, fn: (c: PoolClient) => Promise<T>): Promise<T> {
    return this.db
      .withTenant(ctx, async (c) => {
        if (scope.projectId === null) {
          const res = await c.query<{ is_tenant_admin: boolean }>("SELECT is_tenant_admin FROM app_user WHERE id = $1 AND status = 'active'", [ctx.userId]);
          if (!res.rows[0]?.is_tenant_admin) throw new ForbiddenException('Only administrators can maintain process flow templates.');
        } else {
          await this.access.require(c, ctx, scope.projectId, write ? 'flows.write' : 'flows.read');
        }
        return fn(c);
      })
      .catch((e) => {
        throw mapDbError(e);
      });
  }

  /** Ablauf im Bereich (Vorlage bzw. Projekt) laden; fremde: 404. Schreiben nur in aktiven Ablaeufen. */
  private async loadFlow(c: PoolClient, scope: FlowScope, flowId: string, mustBeActive: boolean) {
    const res = await c.query<{ id: string; archived_at: string | null; project_id: string | null }>(
      'SELECT id, archived_at, project_id FROM flow WHERE id = $1 AND project_id IS NOT DISTINCT FROM $2',
      [flowId, scope.projectId],
    );
    const f = res.rows[0];
    if (!f) throw new NotFoundException('Process flow not found.');
    if (mustBeActive && f.archived_at) throw new BadRequestException('The process flow is archived.');
    return f;
  }

  private async detail(c: PoolClient, flowId: string): Promise<FlowDetail> {
    const flow = (await c.query<FlowRow>(`${FLOW_SELECT} WHERE f.id = $1`, [flowId])).rows[0]!;
    const steps = (await c.query<FlowStepRow>('SELECT id, step_key, name, sort_order FROM flow_step WHERE flow_id = $1 ORDER BY sort_order, step_key', [flowId])).rows;
    const tasks = (
      await c.query<FlowTaskRow>(
        `SELECT t.id, t.flow_step_id, t.task_no, t.name, t.description, t.role_id, r.key AS role_key, r.name AS role_name,
                t.classification, t.tool, t.is_active, t.updated_at, app_user_name(t.updated_by) AS updated_by_name,
                coalesce((SELECT array_agg(l.from_task_id ORDER BY l.from_task_id) FROM flow_link l WHERE l.to_task_id = t.id), '{}') AS predecessor_ids,
                (SELECT count(*) FROM flow_task_execution e WHERE e.flow_task_id = t.id)::int AS execution_count
         FROM flow_task t LEFT JOIN role r ON r.id = t.role_id
         WHERE t.flow_id = $1 ORDER BY t.task_no`,
        [flowId],
      )
    ).rows;
    const links = (await c.query('SELECT id, from_task_id, to_task_id, label FROM flow_link WHERE flow_id = $1', [flowId])).rows;
    const roles = (await c.query<{ id: string; key: string; name: string }>('SELECT id, key, name FROM role ORDER BY key')).rows;
    return { flow, steps, tasks, links, roles };
  }

  // ---- Ablaeufe ----

  list(ctx: RequestContext, scope: FlowScope, archived = false): Promise<FlowRow[]> {
    return this.run(ctx, scope, false, async (c) =>
      (
        await c.query<FlowRow>(
          `${FLOW_SELECT} WHERE f.project_id IS NOT DISTINCT FROM $1 AND f.archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY f.approach`,
          [scope.projectId],
        )
      ).rows,
    );
  }

  get(ctx: RequestContext, scope: FlowScope, flowId: string): Promise<FlowDetail> {
    return this.run(ctx, scope, false, async (c) => {
      await this.loadFlow(c, scope, flowId, false);
      return this.detail(c, flowId);
    });
  }

  /** Neuer Ablauf; im Projekt standardmaessig als Kopie der Vorlage des Mandanten fuer dieses Vorgehen. */
  create(ctx: RequestContext, scope: FlowScope, input: FlowCreate): Promise<FlowDetail> {
    return this.run(ctx, scope, true, async (c) => {
      await assertLookupKey(c, 'migration_approach', input.approach, 'approach');
      const exists = await c.query('SELECT 1 FROM flow WHERE project_id IS NOT DISTINCT FROM $1 AND approach = $2 AND archived_at IS NULL', [scope.projectId, input.approach]);
      if ((exists.rowCount ?? 0) > 0) throw new ConflictException(`A process flow for approach ${input.approach} already exists.`);
      const template =
        scope.projectId !== null && input.from_template
          ? (await c.query<{ id: string; name: string; description: string | null }>(
              'SELECT id, name, description FROM flow WHERE project_id IS NULL AND approach = $1 AND archived_at IS NULL',
              [input.approach],
            )).rows[0]
          : undefined;
      const id = uuidv7();
      await c.query(
        `INSERT INTO flow (id, tenant_id, project_id, approach, name, description, source_flow_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, ctx.tenantId, scope.projectId, input.approach, input.name ?? template?.name ?? input.approach, input.description ?? template?.description ?? null, template?.id ?? null, ctx.userId],
      );
      if (template) await this.copyContent(c, ctx, template.id, id, scope.projectId);
      return this.detail(c, id);
    });
  }

  /** Schritte, Tasks und Verbindungen einer Vorlage in einen anderen Ablauf kopieren (neue IDs). */
  private async copyContent(c: PoolClient, ctx: RequestContext, fromFlow: string, toFlow: string, projectId: string | null) {
    const steps = (await c.query<{ id: string; step_key: string; name: string; sort_order: number }>('SELECT id, step_key, name, sort_order FROM flow_step WHERE flow_id = $1', [fromFlow])).rows;
    const stepMap = new Map<string, string>();
    for (const s of steps) {
      const id = uuidv7();
      stepMap.set(s.id, id);
      await c.query('INSERT INTO flow_step (id, tenant_id, flow_id, step_key, name, sort_order) VALUES ($1, $2, $3, $4, $5, $6)', [id, ctx.tenantId, toFlow, s.step_key, s.name, s.sort_order]);
    }
    const tasks = (
      await c.query<{ id: string; flow_step_id: string; task_no: number; name: string; description: string | null; role_id: string | null; classification: string | null; tool: string | null; is_active: boolean }>(
        'SELECT id, flow_step_id, task_no, name, description, role_id, classification, tool, is_active FROM flow_task WHERE flow_id = $1',
        [fromFlow],
      )
    ).rows;
    const taskMap = new Map<string, string>();
    for (const t of tasks) {
      const id = uuidv7();
      taskMap.set(t.id, id);
      await c.query(
        `INSERT INTO flow_task (id, tenant_id, flow_id, project_id, flow_step_id, task_no, name, description, role_id, classification, tool, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [id, ctx.tenantId, toFlow, projectId, stepMap.get(t.flow_step_id), t.task_no, t.name, t.description, t.role_id, t.classification, t.tool, t.is_active],
      );
    }
    const links = (await c.query<{ from_task_id: string; to_task_id: string; label: string | null }>('SELECT from_task_id, to_task_id, label FROM flow_link WHERE flow_id = $1', [fromFlow])).rows;
    for (const l of links) {
      await c.query('INSERT INTO flow_link (id, tenant_id, flow_id, from_task_id, to_task_id, label) VALUES ($1, $2, $3, $4, $5, $6)', [
        uuidv7(),
        ctx.tenantId,
        toFlow,
        taskMap.get(l.from_task_id),
        taskMap.get(l.to_task_id),
        l.label,
      ]);
    }
  }

  update(ctx: RequestContext, scope: FlowScope, flowId: string, input: FlowPatch): Promise<FlowDetail> {
    return this.run(ctx, scope, true, async (c) => {
      await this.loadFlow(c, scope, flowId, true);
      if (input.name !== undefined) await c.query('UPDATE flow SET name = $2 WHERE id = $1', [flowId, input.name]);
      if (input.description !== undefined) await c.query('UPDATE flow SET description = $2 WHERE id = $1', [flowId, input.description]);
      return this.detail(c, flowId);
    });
  }

  /** Projekt: archivieren/wiederherstellen (archive.manage). Vorlagen werden nicht archiviert, sondern geloescht. */
  setArchived(ctx: RequestContext, projectId: string, flowId: string, action: 'archive' | 'restore') {
    const scope = { projectId };
    return this.run(ctx, scope, true, async (c) => {
      await this.access.require(c, ctx, projectId, 'archive.manage');
      const f = await this.loadFlow(c, scope, flowId, false);
      if (action === 'archive') {
        if (f.archived_at) throw new BadRequestException('The process flow is already archived.');
        await c.query('UPDATE flow SET archived_at = now(), archived_by = $2 WHERE id = $1', [flowId, ctx.userId]);
      } else {
        if (!f.archived_at) throw new BadRequestException('The process flow is not archived.');
        await c.query('UPDATE flow SET archived_at = NULL, archived_by = NULL WHERE id = $1', [flowId]);
      }
      return this.detail(c, flowId);
    });
  }

  /** Endgueltig loeschen: Projekt nur archiviert und ohne Ausfuehrungen (archive.manage); Vorlage jederzeit (Administratoren). */
  remove(ctx: RequestContext, scope: FlowScope, flowId: string) {
    return this.run(ctx, scope, true, async (c) => {
      const f = await this.loadFlow(c, scope, flowId, false);
      if (scope.projectId !== null) {
        await this.access.require(c, ctx, scope.projectId, 'archive.manage');
        if (!f.archived_at) throw new ConflictException('The process flow must be archived first (trash).');
        const used = await c.query('SELECT 1 FROM flow_task_execution e JOIN flow_task t ON t.id = e.flow_task_id WHERE t.flow_id = $1 LIMIT 1', [flowId]);
        if ((used.rowCount ?? 0) > 0) throw new ConflictException('The process flow has task status entries and cannot be deleted permanently.');
      }
      await c.query('DELETE FROM flow WHERE id = $1', [flowId]);
      return { deleted: true };
    });
  }

  // ---- Schritte ----

  createStep(ctx: RequestContext, scope: FlowScope, flowId: string, input: StepCreate): Promise<FlowDetail> {
    return this.run(ctx, scope, true, async (c) => {
      await this.loadFlow(c, scope, flowId, true);
      const order =
        input.sort_order ?? (await c.query<{ n: number }>('SELECT coalesce(max(sort_order), 0) + 1 AS n FROM flow_step WHERE flow_id = $1', [flowId])).rows[0]!.n;
      await c.query('INSERT INTO flow_step (id, tenant_id, flow_id, step_key, name, sort_order) VALUES ($1, $2, $3, $4, $5, $6)', [uuidv7(), ctx.tenantId, flowId, input.step_key, input.name, order]);
      return this.detail(c, flowId);
    });
  }

  updateStep(ctx: RequestContext, scope: FlowScope, flowId: string, stepId: string, input: StepPatch): Promise<FlowDetail> {
    return this.run(ctx, scope, true, async (c) => {
      await this.loadFlow(c, scope, flowId, true);
      const cols = (['step_key', 'name', 'sort_order'] as const).filter((k) => input[k] !== undefined);
      const res = await c.query(`UPDATE flow_step SET ${cols.map((k, i) => `${k} = $${i + 3}`).join(', ')} WHERE id = $1 AND flow_id = $2`, [stepId, flowId, ...cols.map((k) => input[k])]);
      if (res.rowCount === 0) throw new NotFoundException('Step not found.');
      return this.detail(c, flowId);
    });
  }

  removeStep(ctx: RequestContext, scope: FlowScope, flowId: string, stepId: string): Promise<FlowDetail> {
    return this.run(ctx, scope, true, async (c) => {
      await this.loadFlow(c, scope, flowId, true);
      const used = await c.query('SELECT 1 FROM flow_task WHERE flow_step_id = $1 LIMIT 1', [stepId]);
      if ((used.rowCount ?? 0) > 0) throw new ConflictException('The step still has tasks. Move or delete them first.');
      const res = await c.query('DELETE FROM flow_step WHERE id = $1 AND flow_id = $2', [stepId, flowId]);
      if (res.rowCount === 0) throw new NotFoundException('Step not found.');
      return this.detail(c, flowId);
    });
  }

  // ---- Tasks ----

  /** Rolle, Klassifizierung, Schritt und Vorgaenger pruefen (alles im selben Ablauf bzw. Mandanten) */
  private async assertTaskRefs(c: PoolClient, flowId: string, input: { flow_step_id?: string; role_id?: string | null; classification?: string | null; predecessor_ids?: string[] }, taskId?: string) {
    if (input.flow_step_id !== undefined) {
      const s = await c.query('SELECT 1 FROM flow_step WHERE id = $1 AND flow_id = $2', [input.flow_step_id, flowId]);
      if (s.rowCount === 0) throw new BadRequestException('Step not found in this process flow.');
    }
    if (input.role_id) {
      const r = await c.query('SELECT 1 FROM role WHERE id = $1', [input.role_id]);
      if (r.rowCount === 0) throw new BadRequestException('Role (team) not found.');
    }
    await assertLookupKey(c, 'task_classification', input.classification, 'classification');
    if (input.predecessor_ids?.length) {
      if (taskId && input.predecessor_ids.includes(taskId)) throw new BadRequestException('A task cannot be its own predecessor.');
      const p = await c.query<{ n: number }>('SELECT count(*)::int AS n FROM flow_task WHERE flow_id = $1 AND id = ANY($2::uuid[])', [flowId, input.predecessor_ids]);
      if (p.rows[0]!.n !== new Set(input.predecessor_ids).size) throw new BadRequestException('A predecessor is not a task of this process flow.');
    }
  }

  private async setPredecessors(c: PoolClient, ctx: RequestContext, flowId: string, taskId: string, ids: string[]) {
    await c.query('DELETE FROM flow_link WHERE to_task_id = $1 AND NOT (from_task_id = ANY($2::uuid[]))', [taskId, ids]);
    for (const from of new Set(ids)) {
      await c.query(
        'INSERT INTO flow_link (id, tenant_id, flow_id, from_task_id, to_task_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (from_task_id, to_task_id) DO NOTHING',
        [uuidv7(), ctx.tenantId, flowId, from, taskId],
      );
    }
  }

  createTask(ctx: RequestContext, scope: FlowScope, flowId: string, input: TaskCreate): Promise<FlowDetail> {
    return this.run(ctx, scope, true, async (c) => {
      await this.loadFlow(c, scope, flowId, true);
      await this.assertTaskRefs(c, flowId, input);
      const no = input.task_no ?? (await c.query<{ n: number }>('SELECT coalesce(max(task_no), 0) + 1 AS n FROM flow_task WHERE flow_id = $1', [flowId])).rows[0]!.n;
      const id = uuidv7();
      await c.query(
        `INSERT INTO flow_task (id, tenant_id, flow_id, project_id, flow_step_id, task_no, name, description, role_id, classification, tool)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [id, ctx.tenantId, flowId, scope.projectId, input.flow_step_id, no, input.name, input.description ?? null, input.role_id ?? null, input.classification ?? null, input.tool ?? null],
      );
      if (input.predecessor_ids) await this.setPredecessors(c, ctx, flowId, id, input.predecessor_ids);
      return this.detail(c, flowId);
    });
  }

  updateTask(ctx: RequestContext, scope: FlowScope, flowId: string, taskId: string, input: TaskPatch): Promise<FlowDetail> {
    return this.run(ctx, scope, true, async (c) => {
      await this.loadFlow(c, scope, flowId, true);
      const cur = await c.query('SELECT 1 FROM flow_task WHERE id = $1 AND flow_id = $2', [taskId, flowId]);
      if (cur.rowCount === 0) throw new NotFoundException('Task not found.');
      await this.assertTaskRefs(c, flowId, input, taskId);
      const cols = (['flow_step_id', 'task_no', 'name', 'description', 'role_id', 'classification', 'tool', 'is_active'] as const).filter((k) => input[k] !== undefined);
      if (cols.length) {
        await c.query(`UPDATE flow_task SET ${cols.map((k, i) => `${k} = $${i + 3}`).join(', ')} WHERE id = $1 AND flow_id = $2`, [taskId, flowId, ...cols.map((k) => input[k])]);
      }
      if (input.predecessor_ids) await this.setPredecessors(c, ctx, flowId, taskId, input.predecessor_ids);
      return this.detail(c, flowId);
    });
  }

  /** Loeschen nur ohne erfassten Status; sonst deaktivieren (is_active = false). */
  removeTask(ctx: RequestContext, scope: FlowScope, flowId: string, taskId: string): Promise<FlowDetail> {
    return this.run(ctx, scope, true, async (c) => {
      await this.loadFlow(c, scope, flowId, true);
      const used = await c.query('SELECT 1 FROM flow_task_execution WHERE flow_task_id = $1 LIMIT 1', [taskId]);
      if ((used.rowCount ?? 0) > 0) throw new ConflictException('The task already has status entries. Deactivate it instead.');
      const res = await c.query('DELETE FROM flow_task WHERE id = $1 AND flow_id = $2', [taskId, flowId]);
      if (res.rowCount === 0) throw new NotFoundException('Task not found.');
      return this.detail(c, flowId);
    });
  }

  /** Import der Tasks: alles pruefen, bei Fehler nichts schreiben; Schritte werden bei Bedarf angelegt, Tasks nach Nummer aktualisiert. */
  importTasks(ctx: RequestContext, scope: FlowScope, flowId: string, input: { rows: Record<string, string | null | undefined>[]; dry_run: boolean }) {
    return this.run(ctx, scope, true, async (c) => {
      await this.loadFlow(c, scope, flowId, true);
      const prepared = prepareFlowImport(input.rows);
      const errors = [...prepared.errors];
      const roles = roleResolver((await c.query<{ id: string; key: string; name: string }>('SELECT id, key, name FROM role')).rows);
      const cls = await lookupResolver(c, 'task_classification', { M: ['mandatory', 'm - mandatory'], O: ['optional', 'o - optional'], C: ['compliance', 'c - compliance'] });
      const steps = new Map((await c.query<{ id: string; step_key: string }>('SELECT id, step_key FROM flow_step WHERE flow_id = $1', [flowId])).rows.map((s) => [s.step_key, s.id]));
      const tasks = new Map((await c.query<{ id: string; task_no: number }>('SELECT id, task_no FROM flow_task WHERE flow_id = $1', [flowId])).rows.map((t) => [t.task_no, t.id]));
      const fileNos = new Set(prepared.rows.map((r) => r.task_no));
      const newSteps = new Map<string, string>();
      const resolved = prepared.rows.map((r) => {
        const label = `Row ${r.line}`;
        const roleId = r.team === undefined ? null : roles(r.team);
        if (r.team !== undefined && !roleId) errors.push(`${label}: team "${r.team}" is not a role (key or name).`);
        const classification = r.classification === undefined ? null : cls(r.classification);
        if (r.classification !== undefined && !classification) errors.push(`${label}: classification "${r.classification}" is not a valid value of the selection list.`);
        if (!steps.has(r.step) && !newSteps.has(r.step)) {
          if (!r.step_name) errors.push(`${label}: step ${r.step} does not exist yet; step_name is required to create it.`);
          else newSteps.set(r.step, r.step_name);
        }
        for (const p of r.predecessors ?? []) if (!tasks.has(p) && !fileNos.has(p)) errors.push(`${label}: predecessor ${p} is not a task of this process flow.`);
        return { ...r, roleId, classification };
      });
      if (errors.length === 0 && resolved.length === 0) errors.push('No data to import found.');
      if (errors.length > 0) throw new BadRequestException(errors.length > 25 ? [...errors.slice(0, 25), `… and ${errors.length - 25} more errors.`] : errors);
      const created = resolved.filter((r) => !tasks.has(r.task_no)).length;
      const summary = { rows: resolved.length, created, updated: resolved.length - created, steps_created: newSteps.size, dry_run: input.dry_run };
      if (input.dry_run) return summary;

      let order = (await c.query<{ n: number }>('SELECT coalesce(max(sort_order), 0) AS n FROM flow_step WHERE flow_id = $1', [flowId])).rows[0]!.n;
      for (const [key, name] of newSteps) {
        const id = uuidv7();
        await c.query('INSERT INTO flow_step (id, tenant_id, flow_id, step_key, name, sort_order) VALUES ($1, $2, $3, $4, $5, $6)', [id, ctx.tenantId, flowId, key, name, ++order]);
        steps.set(key, id);
      }
      for (const r of resolved) {
        const existing = tasks.get(r.task_no);
        if (existing) {
          await c.query(
            `UPDATE flow_task SET flow_step_id = $2, name = $3, role_id = $4, classification = $5, tool = $6, description = coalesce($7, description) WHERE id = $1`,
            [existing, steps.get(r.step), r.task, r.roleId, r.classification, r.tool ?? null, r.description ?? null],
          );
        } else {
          const id = uuidv7();
          await c.query(
            `INSERT INTO flow_task (id, tenant_id, flow_id, project_id, flow_step_id, task_no, name, description, role_id, classification, tool)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [id, ctx.tenantId, flowId, scope.projectId, steps.get(r.step), r.task_no, r.task, r.description ?? null, r.roleId, r.classification, r.tool ?? null],
          );
          tasks.set(r.task_no, id);
        }
      }
      for (const r of resolved) {
        if (r.predecessors === undefined) continue;
        await this.setPredecessors(c, ctx, flowId, tasks.get(r.task_no)!, r.predecessors.map((p) => tasks.get(p)!));
      }
      return summary;
    });
  }

  // ---- Ausfuehrung je Load Cycle und Migrationsobjekt ----

  /** Ablauf zum Vorgehen des Objekts mit Status je Task und den Personen je Rolle am Objekt. */
  getRun(ctx: RequestContext, projectId: string, loadCycleId: string, objectId: string) {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'flows.read');
      const lc = await c.query('SELECT id, load_cycle_id, name FROM load_cycle WHERE id = $1 AND project_id = $2', [loadCycleId, projectId]);
      if (!lc.rows[0]) throw new NotFoundException('Load cycle not found.');
      const obj = await c.query<{ id: string; object_id: string; object_name: string; approach: string | null }>(
        'SELECT id, object_id, object_name, approach FROM migration_object WHERE id = $1 AND project_id = $2',
        [objectId, projectId],
      );
      const o = obj.rows[0];
      if (!o) throw new NotFoundException('Migration object not found.');
      const flowId = o.approach
        ? (await c.query<{ id: string }>('SELECT id FROM flow WHERE project_id = $1 AND approach = $2 AND archived_at IS NULL', [projectId, o.approach])).rows[0]?.id
        : undefined;
      const executions = (
        await c.query(
          `SELECT e.id, e.flow_task_id, e.status_key, e.planned_date, e.actual_date, e.note, e.updated_at, au.display_name AS updated_by
           FROM flow_task_execution e LEFT JOIN app_user au ON au.id = e.updated_by
           WHERE e.project_id = $1 AND e.load_cycle_id = $2 AND e.migration_object_id = $3 AND e.archived_at IS NULL`,
          [projectId, loadCycleId, objectId],
        )
      ).rows;
      const people = (
        await c.query<{ role_id: string; name: string }>(
          `SELECT DISTINCT a.role_id, au.display_name AS name
           FROM migration_object_assignment a
           JOIN project_member pm ON pm.id = a.project_member_id AND pm.project_id = a.project_id
           JOIN app_user au ON au.id = pm.user_id
           WHERE a.migration_object_id = $1 ORDER BY 2`,
          [objectId],
        )
      ).rows;
      const responsible: Record<string, string[]> = {};
      for (const p of people) (responsible[p.role_id] ??= []).push(p.name);
      return { load_cycle: lc.rows[0], object: o, flow: flowId ? await this.detail(c, flowId) : null, executions, responsible };
    });
  }

  /** Status je Objekt in einem Load Cycle: Anzahl aktiver Tasks und Zaehlung je Status (Uebersicht). */
  summary(ctx: RequestContext, projectId: string, loadCycleId: string) {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'flows.read');
      const res = await c.query<{ migration_object_id: string; object_id: string; object_name: string; approach: string | null; flow_id: string | null; task_count: number; status: Record<string, number> | null }>(
        `SELECT mo.id AS migration_object_id, mo.object_id, mo.object_name, mo.approach, f.id AS flow_id,
                (SELECT count(*) FROM flow_task t WHERE t.flow_id = f.id AND t.is_active)::int AS task_count,
                (SELECT jsonb_object_agg(x.status_key, x.n) FROM (
                   SELECT e.status_key, count(*)::int AS n FROM flow_task_execution e JOIN flow_task t ON t.id = e.flow_task_id
                   WHERE e.load_cycle_id = $2 AND e.migration_object_id = mo.id AND e.archived_at IS NULL AND t.flow_id = f.id AND t.is_active
                   GROUP BY e.status_key) x) AS status
         FROM migration_object mo
         LEFT JOIN flow f ON f.project_id = mo.project_id AND f.approach = mo.approach AND f.archived_at IS NULL
         WHERE mo.project_id = $1 AND mo.archived_at IS NULL
         ORDER BY mo.object_id`,
        [projectId, loadCycleId],
      );
      return res.rows.map((r) => ({ ...r, status: r.status ?? {} }));
    });
  }

  /** Status, Datum und Notiz eines Tasks setzen (legt die Zeile bei der ersten Erfassung an). */
  saveExecution(ctx: RequestContext, projectId: string, input: ExecutionInput) {
    return this.db
      .withTenant(ctx, async (c) => {
        await this.access.require(c, ctx, projectId, 'flow_tasks.write');
        const lc = await c.query('SELECT 1 FROM load_cycle WHERE id = $1 AND project_id = $2 AND archived_at IS NULL', [input.load_cycle_id, projectId]);
        if (lc.rowCount === 0) throw new BadRequestException('Load cycle not found or archived.');
        const task = await c.query<{ ok: boolean }>(
          `SELECT (f.approach = mo.approach) AS ok
           FROM flow_task t JOIN flow f ON f.id = t.flow_id, migration_object mo
           WHERE t.id = $1 AND t.project_id = $2 AND t.is_active AND f.archived_at IS NULL
             AND mo.id = $3 AND mo.project_id = $2 AND mo.archived_at IS NULL`,
          [input.flow_task_id, projectId, input.migration_object_id],
        );
        if (!task.rows[0]) throw new BadRequestException('Task or migration object not found, inactive or archived.');
        if (!task.rows[0].ok) throw new BadRequestException("The task does not belong to the process flow of the object's migration approach.");
        await assertLookupKey(c, 'task_status', input.status_key, 'status_key');
        const sets: string[] = [];
        const params: unknown[] = [uuidv7(), ctx.tenantId, projectId, input.load_cycle_id, input.migration_object_id, input.flow_task_id, ctx.userId];
        for (const k of ['status_key', 'planned_date', 'actual_date', 'note'] as const) {
          if (input[k] === undefined) continue;
          params.push(input[k]);
          sets.push(`${k} = $${params.length}`);
        }
        const cols = ['status_key', 'planned_date', 'actual_date', 'note'].filter((k) => input[k as keyof ExecutionInput] !== undefined);
        const res = await c.query(
          `INSERT INTO flow_task_execution (id, tenant_id, project_id, load_cycle_id, migration_object_id, flow_task_id, updated_by${cols.map((k) => `, ${k}`).join('')})
           VALUES ($1, $2, $3, $4, $5, $6, $7${cols.map((_, i) => `, $${i + 8}`).join('')})
           ON CONFLICT (load_cycle_id, migration_object_id, flow_task_id)
           DO UPDATE SET ${[...sets, 'updated_by = $7', 'updated_at = now()'].join(', ')}
           RETURNING id, flow_task_id, status_key, planned_date, actual_date, note, updated_at`,
          params,
        );
        return res.rows[0];
      })
      .catch((e) => {
        throw mapDbError(e);
      });
  }
}
