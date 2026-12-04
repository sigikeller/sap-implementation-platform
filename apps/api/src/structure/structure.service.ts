import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { uuidv7 } from '../common/uuid';
import { AccessService } from '../access/access.service';
import type { Permission } from '../access/permissions';
import { DbService, RequestContext } from '../db/db.service';
import { assertLookupKey, type KeyList } from '../lookups/lookup-keys';
import { IdKind, idPatternMessage, matchesPattern } from '../settings/settings.schemas';
import { SettingsService } from '../settings/settings.service';
import type {
  DeliverableInput,
  DeliverablePatch,
  LoadCycleInput,
  LoadCyclePatch,
  ProcessInput,
  ProcessPatch,
  WorkstreamInput,
  WorkstreamPatch,
  ObjectInput,
  ObjectPatch,
  ScopeCreateInput,
  ScopeGenerateInput,
  ScopePatchInput,
  SiteInput,
  SitePatch,
  SystemDetailInput,
  SystemDetailPatch,
  SystemInput,
  SystemPatch,
  WaveInput,
  WavePatch,
} from './structure.schemas';

export interface ScopeRow {
  id: string;
  wave_id: string;
  wave_key: string;
  wave_no: number;
  wave_name: string;
  migration_object_id: string;
  object_id: string;
  object_name: string;
  site_ref_id: string;
  site_id: string;
  site_name: string;
  source_system_id: string;
  system_id: string;
  system_name: string;
  /** Schluessel der Auswahlliste scope_value */
  scope: string;
  volume: string | null; // bigint kommt als Text
  note: string | null;
}

/** Uebersetzt Datenbankfehler in verstaendliche HTTP-Fehler, ohne interne Details. */
function mapDbError(error: unknown): unknown {
  if (error instanceof HttpException) return error;
  const code = (error as { code?: string }).code;
  if (code === '23505') return new ConflictException('This entry already exists.');
  if (code === '23503') return new BadRequestException('A referenced entry does not exist or belongs to another project.');
  if (code === '23514') return new BadRequestException('A value is not allowed.');
  return error;
}

@Injectable()
export class StructureService {
  constructor(
    private readonly db: DbService,
    private readonly settings: SettingsService,
    private readonly access: AccessService,
  ) {}

  /** Prueft einen fachlichen Schluessel gegen das im Konfigurator hinterlegte Muster des Mandanten. */
  private async assertIdPattern(c: PoolClient, kind: IdKind, value: string | undefined): Promise<void> {
    if (value === undefined) return;
    const settings = await this.settings.readSettings(c);
    const pattern = settings.id_patterns[kind];
    if (!matchesPattern(pattern, value)) {
      throw new BadRequestException(idPatternMessage(kind, value, pattern, settings.id_pattern_hints[kind]));
    }
  }

  /**
   * Fuehrt fn im Mandantenkontext aus. Prueft zuerst das Recht des Benutzers im Projekt (inkl. Sichtbarkeit des
   * Projekts fuer diesen Mandanten), weil Fremdschluessel-Pruefungen die RLS umgehen.
   */
  async inProject<T>(
    ctx: RequestContext,
    projectId: string,
    permission: Permission,
    fn: (c: PoolClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.db.withTenant(ctx, async (c) => {
        await this.access.require(c, ctx, projectId, permission);
        return fn(c);
      });
    } catch (error) {
      throw mapDbError(error);
    }
  }

  // ---- Wellen ----
  listWaves(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'waves.read', async (c) =>
      (
        await c.query(
          `SELECT id, wave_id, sequence_no, name, scope_description, planned_golive, actual_golive, status_key, updated_at, app_user_name(updated_by) AS updated_by_name
           FROM wave WHERE project_id = $1 AND archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY sequence_no`,
          [projectId],
        )
      ).rows,
    );
  }

  createWave(ctx: RequestContext, projectId: string, input: WaveInput) {
    return this.inProject(ctx, projectId, 'waves.write', async (c) => {
      await this.assertIdPattern(c, 'wave_id', input.wave_id);
      return this.insertWave(c, ctx, projectId, input);
    });
  }

  /** Legt eine Welle an (ohne Rechte- und Musterpruefung; die macht der Aufrufer). Auch vom Import genutzt. */
  async insertWave(c: PoolClient, ctx: RequestContext, projectId: string, input: WaveInput) {
    return (
      await c.query(
        `INSERT INTO wave (id, tenant_id, project_id, wave_id, sequence_no, name, scope_description, planned_golive, actual_golive)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, wave_id, sequence_no, name, scope_description, planned_golive, actual_golive, status_key`,
        [uuidv7(), ctx.tenantId, projectId, input.wave_id, input.sequence_no, input.name, input.scope_description ?? null, input.planned_golive ?? null, input.actual_golive ?? null],
      )
    ).rows[0];
  }

  // ---- Migrationsobjekte ----
  /** Objekt mit Schluesseln der Verweise und Personen je Rolle: roles = { <role_id>: [{ user_id, name }] } */
  private static readonly OBJECT_SELECT = `
    SELECT mo.id, mo.object_id, mo.object_name, mo.object_description, mo.approach, mo.complexity, mo.status_key, mo.note,
           mo.updated_at, app_user_name(mo.updated_by) AS updated_by_name,
           mo.workstream_id, ws.workstream_id AS workstream_key, mo.process_id, pr.process_id AS process_key,
           mo.source_system_id, ss.system_id AS source_system_key, mo.target_system_id, ts.system_id AS target_system_key,
           coalesce((
             SELECT jsonb_object_agg(x.role_id, x.users)
             FROM (
               SELECT a.role_id, jsonb_agg(DISTINCT jsonb_build_object('user_id', au.id, 'name', au.display_name)) AS users
               FROM migration_object_assignment a
               JOIN project_member pm ON pm.id = a.project_member_id AND pm.project_id = a.project_id
               JOIN app_user au ON au.id = pm.user_id
               WHERE a.migration_object_id = mo.id
               GROUP BY a.role_id
             ) x
           ), '{}'::jsonb) AS roles
    FROM migration_object mo
    LEFT JOIN workstream ws ON ws.id = mo.workstream_id
    LEFT JOIN process pr ON pr.id = mo.process_id
    LEFT JOIN system ss ON ss.id = mo.source_system_id
    LEFT JOIN system ts ON ts.id = mo.target_system_id`;

  /** Workstream, Prozess und Systeme am Objekt muessen aktiv sein (die Projektgrenze sichert der Composite-FK). */
  private async assertObjectRefs(c: PoolClient, projectId: string, input: { workstream_id?: string | null; process_id?: string | null; source_system_id?: string | null; target_system_id?: string | null }) {
    const refs: [string, string | null | undefined, string][] = [
      ['workstream', input.workstream_id, 'Workstream'],
      ['process', input.process_id, 'Process'],
      ['system', input.source_system_id, 'Source system'],
      ['system', input.target_system_id, 'Target system'],
    ];
    for (const [table, id, label] of refs) {
      if (!id) continue;
      const res = await c.query(`SELECT 1 FROM ${table} WHERE id = $1 AND project_id = $2 AND archived_at IS NULL`, [id, projectId]);
      if (res.rowCount === 0) throw new BadRequestException(`${label} not found or archived.`);
    }
  }

  /** Rollen, die als Spalte in der Objektliste erscheinen (role.object_column, im Konfigurator gepflegt) */
  listObjectRoles(ctx: RequestContext, projectId: string) {
    return this.inProject(ctx, projectId, 'objects.read', async (c) => (await c.query('SELECT id, key, name FROM role WHERE object_column ORDER BY name')).rows);
  }

  /** Personen einer Rolle am Objekt setzen (ersetzt die bisherige Zuordnung). Jede Person braucht eine heute gueltige Mitgliedschaft mit dieser Rolle. */
  setObjectRole(ctx: RequestContext, projectId: string, objectId: string, roleId: string, userIds: string[]) {
    return this.inProject(ctx, projectId, 'objects.write', async (c) => {
      const role = await c.query('SELECT 1 FROM role WHERE id = $1 AND object_column', [roleId]);
      if (role.rowCount === 0) throw new BadRequestException('This role is not a column of the object list.');
      const obj = await c.query<{ archived_at: string | null }>('SELECT archived_at FROM migration_object WHERE id = $1 AND project_id = $2', [objectId, projectId]);
      if (!obj.rows[0]) throw new NotFoundException('Migration object not found.');
      if (obj.rows[0].archived_at) throw new BadRequestException('The migration object is archived.');
      const members: string[] = [];
      for (const userId of [...new Set(userIds)]) {
        // nur eine heute gueltige Projekt-Mitgliedschaft mit genau dieser Rolle
        const m = await c.query<{ id: string }>(
          `SELECT id FROM project_member
           WHERE project_id = $1 AND user_id = $2 AND role_id = $3 AND scope_type = 'project'
             AND (valid_from IS NULL OR valid_from <= current_date) AND (valid_to IS NULL OR valid_to >= current_date)
           ORDER BY id LIMIT 1`,
          [projectId, userId, roleId],
        );
        if (!m.rows[0]) throw new BadRequestException('Only project members with this role and a valid period can be assigned.');
        members.push(m.rows[0].id);
      }
      await c.query('DELETE FROM migration_object_assignment WHERE project_id = $1 AND migration_object_id = $2 AND role_id = $3', [projectId, objectId, roleId]);
      for (const memberId of members) {
        await c.query(
          'INSERT INTO migration_object_assignment (id, tenant_id, project_id, migration_object_id, project_member_id, role_id) VALUES ($1, $2, $3, $4, $5, $6)',
          [uuidv7(), ctx.tenantId, projectId, objectId, memberId, roleId],
        );
      }
      return (await c.query(`${StructureService.OBJECT_SELECT} WHERE mo.id = $1`, [objectId])).rows[0];
    });
  }

  listObjects(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'objects.read', async (c) =>
      (
        await c.query(
          `${StructureService.OBJECT_SELECT} WHERE mo.project_id = $1 AND mo.archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY mo.object_id`,
          [projectId],
        )
      ).rows,
    );
  }

  createObject(ctx: RequestContext, projectId: string, input: ObjectInput) {
    return this.inProject(ctx, projectId, 'objects.write', async (c) => {
      await this.assertIdPattern(c, 'object_id', input.object_id);
      await assertLookupKey(c, 'migration_approach', input.approach, 'approach');
      await assertLookupKey(c, 'complexity', input.complexity, 'complexity');
      await this.assertObjectRefs(c, projectId, input);
      return this.insertObject(c, ctx, projectId, input);
    });
  }

  async insertObject(c: PoolClient, ctx: RequestContext, projectId: string, input: ObjectInput) {
    return (
      await c.query(
        `INSERT INTO migration_object (id, tenant_id, project_id, object_id, object_name, object_description, approach, complexity, workstream_id, process_id, source_system_id, target_system_id, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING id, object_id, object_name, object_description, approach, complexity, status_key, note`,
        [
          uuidv7(),
          ctx.tenantId,
          projectId,
          input.object_id,
          input.object_name,
          input.object_description ?? null,
          input.approach ?? null,
          input.complexity ?? null,
          input.workstream_id ?? null,
          input.process_id ?? null,
          input.source_system_id ?? null,
          input.target_system_id ?? null,
          input.note ?? null,
        ],
      )
    ).rows[0];
  }

  // ---- Standorte ----
  listSites(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'sites.read', async (c) =>
      (
        await c.query(
          `SELECT id, site_id, site_name, country_code, unit_level, note, updated_at, app_user_name(updated_by) AS updated_by_name
           FROM site WHERE project_id = $1 AND archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY site_id`,
          [projectId],
        )
      ).rows,
    );
  }

  createSite(ctx: RequestContext, projectId: string, input: SiteInput) {
    return this.inProject(ctx, projectId, 'sites.write', async (c) => {
      await this.assertIdPattern(c, 'site_id', input.site_id);
      await assertLookupKey(c, 'unit_level', input.unit_level, 'unit_level');
      return this.insertSite(c, ctx, projectId, input);
    });
  }

  async insertSite(c: PoolClient, ctx: RequestContext, projectId: string, input: SiteInput) {
    return (
      await c.query(
        `INSERT INTO site (id, tenant_id, project_id, site_id, site_name, country_code, unit_level, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, site_id, site_name, country_code, unit_level, note`,
        [uuidv7(), ctx.tenantId, projectId, input.site_id, input.site_name, input.country_code, input.unit_level, input.note ?? null],
      )
    ).rows[0];
  }

  // ---- Systeme ----
  listSystems(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'systems.read', async (c) =>
      (
        await c.query(
          `SELECT id, system_id, system_name, system_type, updated_at, app_user_name(updated_by) AS updated_by_name
           FROM system WHERE project_id = $1 AND archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY system_id`,
          [projectId],
        )
      ).rows,
    );
  }

  createSystem(ctx: RequestContext, projectId: string, input: SystemInput) {
    return this.inProject(ctx, projectId, 'systems.write', async (c) => {
      await this.assertIdPattern(c, 'system_id', input.system_id);
      await assertLookupKey(c, 'system_type', input.system_type, 'system_type');
      return this.insertSystem(c, ctx, projectId, input);
    });
  }

  async insertSystem(c: PoolClient, ctx: RequestContext, projectId: string, input: SystemInput) {
    return (
      await c.query(
        `INSERT INTO system (id, tenant_id, project_id, system_id, system_name, system_type)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, system_id, system_name, system_type`,
        [uuidv7(), ctx.tenantId, projectId, input.system_id, input.system_name, input.system_type],
      )
    ).rows[0];
  }

  /**
   * Setzt nur die gesendeten Felder. Tabelle und Spaltennamen kommen ausschliesslich aus den festen
   * Zuordnungen unten, nie aus der Anfrage.
   */
  private updateRow(
    ctx: RequestContext,
    projectId: string,
    table: 'wave' | 'migration_object' | 'site' | 'system' | 'system_detail' | 'workstream' | 'process' | 'load_cycle' | 'deliverable',
    columns: Record<string, string>,
    returning: string,
    id: string,
    input: Record<string, unknown>,
    idKind?: IdKind,
    lookups: Record<string, KeyList> = {},
    check?: (c: PoolClient) => Promise<void>,
  ) {
    const permission: Permission = (
      {
        wave: 'waves.write',
        migration_object: 'objects.write',
        site: 'sites.write',
        system: 'systems.write',
        system_detail: 'systems.write',
        workstream: 'workstreams.write',
        process: 'processes.write',
        load_cycle: 'load_cycles.write',
        deliverable: 'deliverables.write',
      } as const
    )[table];
    return this.inProject(ctx, projectId, permission, async (c) => {
      if (idKind) await this.assertIdPattern(c, idKind, input[idKind] as string | undefined);
      for (const [field, list] of Object.entries(lookups)) await assertLookupKey(c, list, input[field] as string | null | undefined, field);
      if (check) await check(c);
      const params: unknown[] = [id, projectId];
      const sets: string[] = [];
      for (const [key, column] of Object.entries(columns)) {
        const value = input[key];
        if (value === undefined) continue;
        params.push(value);
        sets.push(`${column} = $${params.length}`);
      }
      if (sets.length === 0) throw new BadRequestException('Specify at least one field.');
      const res = await c.query(
        `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $1 AND project_id = $2 RETURNING ${returning}`,
        params,
      );
      if (res.rowCount === 0) throw new NotFoundException('Entry not found.');
      return res.rows[0];
    });
  }

  updateWave(ctx: RequestContext, projectId: string, id: string, input: WavePatch) {
    return this.updateRow(ctx, projectId, 'wave',
      { wave_id: 'wave_id', sequence_no: 'sequence_no', name: 'name', scope_description: 'scope_description', planned_golive: 'planned_golive', actual_golive: 'actual_golive', status_key: 'status_key' },
      'id, wave_id, sequence_no, name, scope_description, planned_golive, actual_golive, status_key', id, input, 'wave_id', { status_key: 'wave_status' });
  }

  updateObject(ctx: RequestContext, projectId: string, id: string, input: ObjectPatch) {
    return this.updateRow(ctx, projectId, 'migration_object',
      {
        object_id: 'object_id',
        object_name: 'object_name',
        object_description: 'object_description',
        approach: 'approach',
        complexity: 'complexity',
        status_key: 'status_key',
        workstream_id: 'workstream_id',
        process_id: 'process_id',
        source_system_id: 'source_system_id',
        target_system_id: 'target_system_id',
        note: 'note',
      },
      'id', id, input, 'object_id', { status_key: 'object_status', approach: 'migration_approach', complexity: 'complexity' },
      (c) => this.assertObjectRefs(c, projectId, input),
    ).then(() => this.inProject(ctx, projectId, 'objects.read', async (c) => (await c.query(`${StructureService.OBJECT_SELECT} WHERE mo.id = $1`, [id])).rows[0]));
  }

  updateSite(ctx: RequestContext, projectId: string, id: string, input: SitePatch) {
    return this.updateRow(ctx, projectId, 'site',
      { site_id: 'site_id', site_name: 'site_name', country_code: 'country_code', unit_level: 'unit_level', note: 'note' },
      'id, site_id, site_name, country_code, unit_level, note', id, input, 'site_id', { unit_level: 'unit_level' });
  }

  updateSystem(ctx: RequestContext, projectId: string, id: string, input: SystemPatch) {
    return this.updateRow(ctx, projectId, 'system',
      { system_id: 'system_id', system_name: 'system_name', system_type: 'system_type' },
      'id, system_id, system_name, system_type', id, input, 'system_id', { system_type: 'system_type' });
  }

  // ---- System Details (SID + Client unter einem System, Migration 0018) ----
  private static readonly SYSTEM_DETAIL_SELECT = `
    SELECT d.id, d.system_ref_id, s.system_id AS system_key, s.system_name, d.sid, d.client, d.tier, d.description, d.note,
           d.updated_at, app_user_name(d.updated_by) AS updated_by_name
    FROM system_detail d JOIN system s ON s.id = d.system_ref_id`;

  /** Kopf muss ein aktives System desselben Projekts sein. */
  private async assertActiveSystem(c: PoolClient, projectId: string, systemId: string | undefined) {
    if (systemId === undefined) return;
    const res = await c.query('SELECT 1 FROM system WHERE id = $1 AND project_id = $2 AND archived_at IS NULL', [systemId, projectId]);
    if (res.rowCount === 0) throw new BadRequestException('The system does not exist or is archived.');
  }

  listSystemDetails(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'systems.read', async (c) =>
      (
        await c.query(
          `${StructureService.SYSTEM_DETAIL_SELECT}
           WHERE d.project_id = $1 AND d.archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY s.system_id, d.sid, d.client`,
          [projectId],
        )
      ).rows,
    );
  }

  createSystemDetail(ctx: RequestContext, projectId: string, input: SystemDetailInput) {
    return this.inProject(ctx, projectId, 'systems.write', async (c) => {
      await this.assertIdPattern(c, 'sid', input.sid);
      await assertLookupKey(c, 'system_tier', input.tier, 'tier');
      await this.assertActiveSystem(c, projectId, input.system_ref_id);
      return this.insertSystemDetail(c, ctx, projectId, input);
    });
  }

  async insertSystemDetail(c: PoolClient, ctx: RequestContext, projectId: string, input: SystemDetailInput) {
    const id = uuidv7();
    await c.query(
      `INSERT INTO system_detail (id, tenant_id, project_id, system_ref_id, sid, client, tier, description, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, ctx.tenantId, projectId, input.system_ref_id, input.sid, input.client, input.tier ?? null, input.description ?? null, input.note ?? null],
    );
    return (await c.query(`${StructureService.SYSTEM_DETAIL_SELECT} WHERE d.id = $1`, [id])).rows[0];
  }

  async updateSystemDetail(ctx: RequestContext, projectId: string, id: string, input: SystemDetailPatch) {
    await this.updateRow(
      ctx,
      projectId,
      'system_detail',
      { system_ref_id: 'system_ref_id', sid: 'sid', client: 'client', tier: 'tier', description: 'description', note: 'note' },
      'id',
      id,
      input,
      'sid',
      { tier: 'system_tier' },
      (c) => this.assertActiveSystem(c, projectId, input.system_ref_id),
    );
    return this.inProject(ctx, projectId, 'systems.read', async (c) => (await c.query(`${StructureService.SYSTEM_DETAIL_SELECT} WHERE d.id = $1`, [id])).rows[0]);
  }

  // ---- Workstreams ----
  private static readonly WORKSTREAM_SELECT = `
    SELECT w.id, w.workstream_id, w.workstream_name, w.owner_user_id, au.display_name AS owner_name,
           (SELECT count(*) FROM workstream_member wm WHERE wm.workstream_id = w.id)::int AS member_count,
           w.updated_at, app_user_name(w.updated_by) AS updated_by_name
    FROM workstream w LEFT JOIN app_user au ON au.id = w.owner_user_id`;

  /** Owner muss Projektmitglied sein (irgendeine Rolle). */
  private async assertProjectUser(c: PoolClient, projectId: string, userId: string | null | undefined) {
    if (!userId) return;
    const res = await c.query('SELECT 1 FROM project_member WHERE project_id = $1 AND user_id = $2', [projectId, userId]);
    if (res.rowCount === 0) throw new BadRequestException('The owner must be a project member.');
  }

  listWorkstreams(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'workstreams.read', async (c) =>
      (
        await c.query(`${StructureService.WORKSTREAM_SELECT} WHERE w.project_id = $1 AND w.archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY w.workstream_id`, [
          projectId,
        ])
      ).rows,
    );
  }

  createWorkstream(ctx: RequestContext, projectId: string, input: WorkstreamInput) {
    return this.inProject(ctx, projectId, 'workstreams.write', async (c) => {
      await this.assertIdPattern(c, 'workstream_id', input.workstream_id);
      await this.assertProjectUser(c, projectId, input.owner_user_id);
      return this.insertWorkstream(c, ctx, projectId, input);
    });
  }

  async insertWorkstream(c: PoolClient, ctx: RequestContext, projectId: string, input: WorkstreamInput) {
    const id = uuidv7();
    await c.query('INSERT INTO workstream (id, tenant_id, project_id, workstream_id, workstream_name, owner_user_id) VALUES ($1, $2, $3, $4, $5, $6)', [
      id,
      ctx.tenantId,
      projectId,
      input.workstream_id,
      input.workstream_name,
      input.owner_user_id ?? null,
    ]);
    return (await c.query(`${StructureService.WORKSTREAM_SELECT} WHERE w.id = $1`, [id])).rows[0];
  }

  async updateWorkstream(ctx: RequestContext, projectId: string, id: string, input: WorkstreamPatch) {
    await this.updateRow(
      ctx,
      projectId,
      'workstream',
      { workstream_id: 'workstream_id', workstream_name: 'workstream_name', owner_user_id: 'owner_user_id' },
      'id',
      id,
      input,
      'workstream_id',
      {},
      (c) => this.assertProjectUser(c, projectId, input.owner_user_id),
    );
    return this.inProject(ctx, projectId, 'workstreams.read', async (c) => (await c.query(`${StructureService.WORKSTREAM_SELECT} WHERE w.id = $1`, [id])).rows[0]);
  }

  /** Zugeordnete Projektmitglieder eines Workstreams (Name, Organisation, Rolle aus der Mitgliedschaft) */
  listWorkstreamMembers(ctx: RequestContext, projectId: string, workstreamId: string) {
    return this.inProject(ctx, projectId, 'workstreams.read', async (c) =>
      (
        await c.query(
          `SELECT wm.id, wm.project_member_id, au.display_name, au.email, o.name AS organisation, r.name AS role_name, pm.valid_from, pm.valid_to
           FROM workstream_member wm
           JOIN project_member pm ON pm.id = wm.project_member_id AND pm.project_id = wm.project_id
           JOIN app_user au ON au.id = pm.user_id
           JOIN organisation o ON o.id = au.organisation_id
           JOIN role r ON r.id = pm.role_id
           WHERE wm.project_id = $1 AND wm.workstream_id = $2
           ORDER BY au.display_name, r.name`,
          [projectId, workstreamId],
        )
      ).rows,
    );
  }

  addWorkstreamMember(ctx: RequestContext, projectId: string, workstreamId: string, projectMemberId: string) {
    return this.inProject(ctx, projectId, 'workstreams.write', async (c) => {
      const ws = await c.query('SELECT archived_at FROM workstream WHERE id = $1 AND project_id = $2', [workstreamId, projectId]);
      if (ws.rowCount === 0) throw new NotFoundException('Workstream not found.');
      if (ws.rows[0].archived_at) throw new BadRequestException('The workstream is archived.');
      await c.query(
        'INSERT INTO workstream_member (id, tenant_id, project_id, workstream_id, project_member_id, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
        [uuidv7(), ctx.tenantId, projectId, workstreamId, projectMemberId, ctx.userId],
      );
      return { added: true };
    });
  }

  removeWorkstreamMember(ctx: RequestContext, projectId: string, assignmentId: string) {
    return this.inProject(ctx, projectId, 'workstreams.write', async (c) => {
      const res = await c.query('DELETE FROM workstream_member WHERE id = $1 AND project_id = $2', [assignmentId, projectId]);
      if (res.rowCount === 0) throw new NotFoundException('Assignment not found.');
      return { deleted: true };
    });
  }

  // ---- Prozesse ----
  listProcesses(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'processes.read', async (c) =>
      (
        await c.query(`SELECT id, process_id, process_name, updated_at, app_user_name(updated_by) AS updated_by_name FROM process WHERE project_id = $1 AND archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY process_id`, [
          projectId,
        ])
      ).rows,
    );
  }

  createProcess(ctx: RequestContext, projectId: string, input: ProcessInput) {
    return this.inProject(ctx, projectId, 'processes.write', async (c) => {
      await this.assertIdPattern(c, 'process_id', input.process_id);
      return this.insertProcess(c, ctx, projectId, input);
    });
  }

  async insertProcess(c: PoolClient, ctx: RequestContext, projectId: string, input: ProcessInput) {
    return (
      await c.query('INSERT INTO process (id, tenant_id, project_id, process_id, process_name) VALUES ($1, $2, $3, $4, $5) RETURNING id, process_id, process_name', [
        uuidv7(),
        ctx.tenantId,
        projectId,
        input.process_id,
        input.process_name,
      ])
    ).rows[0];
  }

  updateProcess(ctx: RequestContext, projectId: string, id: string, input: ProcessPatch) {
    return this.updateRow(ctx, projectId, 'process', { process_id: 'process_id', process_name: 'process_name' }, 'id, process_id, process_name', id, input, 'process_id');
  }

  // ---- Load Cycles ----
  private static readonly LOAD_CYCLE_COLUMNS = 'id, load_cycle_id, name, description, sort_order, goal, cycle_type, planned_start, planned_end, status_key';

  listLoadCycles(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'load_cycles.read', async (c) =>
      (
        await c.query(
          `SELECT ${StructureService.LOAD_CYCLE_COLUMNS}, updated_at, app_user_name(updated_by) AS updated_by_name FROM load_cycle WHERE project_id = $1 AND archived_at IS ${archived ? 'NOT ' : ''}NULL
           ORDER BY sort_order NULLS LAST, load_cycle_id`,
          [projectId],
        )
      ).rows,
    );
  }

  createLoadCycle(ctx: RequestContext, projectId: string, input: LoadCycleInput) {
    return this.inProject(ctx, projectId, 'load_cycles.write', async (c) => {
      await this.assertIdPattern(c, 'load_cycle_id', input.load_cycle_id);
      await assertLookupKey(c, 'load_cycle_type', input.cycle_type, 'cycle_type');
      return this.insertLoadCycle(c, ctx, projectId, input);
    });
  }

  async insertLoadCycle(c: PoolClient, ctx: RequestContext, projectId: string, input: LoadCycleInput) {
    return (
      await c.query(
        `INSERT INTO load_cycle (id, tenant_id, project_id, load_cycle_id, name, description, sort_order, goal, cycle_type, planned_start, planned_end)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING ${StructureService.LOAD_CYCLE_COLUMNS}`,
        [
          uuidv7(),
          ctx.tenantId,
          projectId,
          input.load_cycle_id,
          input.name,
          input.description ?? null,
          input.sort_order ?? null,
          input.goal ?? null,
          input.cycle_type ?? null,
          input.planned_start ?? null,
          input.planned_end ?? null,
        ],
      )
    ).rows[0];
  }

  updateLoadCycle(ctx: RequestContext, projectId: string, id: string, input: LoadCyclePatch) {
    return this.updateRow(
      ctx,
      projectId,
      'load_cycle',
      {
        load_cycle_id: 'load_cycle_id',
        name: 'name',
        description: 'description',
        sort_order: 'sort_order',
        goal: 'goal',
        cycle_type: 'cycle_type',
        planned_start: 'planned_start',
        planned_end: 'planned_end',
        status_key: 'status_key',
      },
      StructureService.LOAD_CYCLE_COLUMNS,
      id,
      input,
      'load_cycle_id',
      { cycle_type: 'load_cycle_type', status_key: 'load_cycle_status' },
    );
  }

  // ---- Project Deliverables (Migration 0019) ----
  private static readonly DELIVERABLE_SELECT = `
    SELECT d.id, d.deliverable_id, d.name, d.description, d.area, d.document_type, d.store_location,
           d.parent_ref_id, p.deliverable_id AS parent_key, d.template, d.formality, d.note,
           d.updated_at, app_user_name(d.updated_by) AS updated_by_name
    FROM deliverable d LEFT JOIN deliverable p ON p.id = d.parent_ref_id`;

  /** Auswahllisten der Deliverable-Felder */
  static readonly DELIVERABLE_LOOKUPS = {
    area: 'deliverable_area',
    document_type: 'deliverable_document_type',
    store_location: 'store_location',
    formality: 'deliverable_formality',
  } as const satisfies Record<string, KeyList>;

  /** Parent: aktives Deliverable desselben Projekts oder der Eintrag selbst (Kopf einer Gruppe). */
  private async assertParent(c: PoolClient, projectId: string, parentId: string | null | undefined, selfId?: string) {
    if (parentId === undefined || parentId === null || parentId === selfId) return;
    const res = await c.query('SELECT 1 FROM deliverable WHERE id = $1 AND project_id = $2 AND archived_at IS NULL', [parentId, projectId]);
    if (res.rowCount === 0) throw new BadRequestException('The parent deliverable does not exist or is archived.');
  }

  listDeliverables(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'deliverables.read', async (c) =>
      (
        await c.query(
          `${StructureService.DELIVERABLE_SELECT}
           WHERE d.project_id = $1 AND d.archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY d.created_at, d.id`,
          [projectId],
        )
      ).rows,
    );
  }

  createDeliverable(ctx: RequestContext, projectId: string, input: DeliverableInput) {
    return this.inProject(ctx, projectId, 'deliverables.write', async (c) => {
      await this.assertIdPattern(c, 'deliverable_id', input.deliverable_id);
      for (const [field, list] of Object.entries(StructureService.DELIVERABLE_LOOKUPS)) {
        await assertLookupKey(c, list, input[field as keyof typeof StructureService.DELIVERABLE_LOOKUPS], field);
      }
      await this.assertParent(c, projectId, input.parent_ref_id);
      return this.insertDeliverable(c, ctx, projectId, input);
    });
  }

  /** Legt an und liefert die Zeile; id optional vorgegeben (Import setzt Parents erst nach dem Anlegen aller Zeilen). */
  async insertDeliverable(c: PoolClient, ctx: RequestContext, projectId: string, input: DeliverableInput, id: string = uuidv7()) {
    await c.query(
      `INSERT INTO deliverable (id, tenant_id, project_id, deliverable_id, name, description, area, document_type, store_location,
                                parent_ref_id, template, formality, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        id,
        ctx.tenantId,
        projectId,
        input.deliverable_id,
        input.name,
        input.description ?? null,
        input.area ?? null,
        input.document_type ?? null,
        input.store_location ?? null,
        input.parent_ref_id ?? null,
        input.template ?? null,
        input.formality ?? null,
        input.note ?? null,
      ],
    );
    return (await c.query(`${StructureService.DELIVERABLE_SELECT} WHERE d.id = $1`, [id])).rows[0];
  }

  async updateDeliverable(ctx: RequestContext, projectId: string, id: string, input: DeliverablePatch) {
    await this.updateRow(
      ctx,
      projectId,
      'deliverable',
      {
        deliverable_id: 'deliverable_id',
        name: 'name',
        description: 'description',
        area: 'area',
        document_type: 'document_type',
        store_location: 'store_location',
        parent_ref_id: 'parent_ref_id',
        template: 'template',
        formality: 'formality',
        note: 'note',
      },
      'id',
      id,
      input,
      'deliverable_id',
      StructureService.DELIVERABLE_LOOKUPS,
      (c) => this.assertParent(c, projectId, input.parent_ref_id, id),
    );
    return this.inProject(ctx, projectId, 'deliverables.read', async (c) => (await c.query(`${StructureService.DELIVERABLE_SELECT} WHERE d.id = $1`, [id])).rows[0]);
  }

  // ---- Scope ----
  private static readonly SCOPE_SELECT = `
    SELECT s.id, s.wave_id, w.wave_id AS wave_key, w.sequence_no AS wave_no, w.name AS wave_name,
           s.migration_object_id, mo.object_id, mo.object_name,
           s.site_ref_id, st.site_id, st.site_name,
           s.source_system_id, sy.system_id, sy.system_name,
           s.scope, s.volume, s.note, s.updated_at, app_user_name(s.updated_by) AS updated_by_name
    FROM migration_scope s
    JOIN wave w ON w.id = s.wave_id AND w.project_id = s.project_id
    JOIN migration_object mo ON mo.id = s.migration_object_id AND mo.project_id = s.project_id
    JOIN site st ON st.id = s.site_ref_id AND st.project_id = s.project_id
    JOIN system sy ON sy.id = s.source_system_id AND sy.project_id = s.project_id`;

  listScope(ctx: RequestContext, projectId: string, waveId?: string, archived = false): Promise<ScopeRow[]> {
    return this.inProject(ctx, projectId, 'scope.read', async (c) => {
      const params: unknown[] = [projectId];
      let filter = '';
      if (waveId) {
        params.push(waveId);
        filter = ' AND s.wave_id = $2';
      }
      // Aktive Ansicht: weder die Zeile noch Welle, Objekt, Standort oder System archiviert.
      // Papierkorb: nur einzeln archivierte Zeilen (Zeilen archivierter Eltern kommen mit dem Elternteil zurueck).
      const state = archived
        ? 's.archived_at IS NOT NULL'
        : 's.archived_at IS NULL AND w.archived_at IS NULL AND mo.archived_at IS NULL AND st.archived_at IS NULL AND sy.archived_at IS NULL';
      const res = await c.query<ScopeRow>(
        `${StructureService.SCOPE_SELECT}
         WHERE s.project_id = $1 AND ${state}${filter}
         ORDER BY w.sequence_no, mo.object_id, st.site_id, sy.system_id`,
        params,
      );
      return res.rows;
    });
  }

  /** Scope darf nur auf aktive (nicht archivierte) Wellen, Objekte, Standorte und Systeme zeigen. */
  private async assertActive(c: PoolClient, projectId: string, refs: { table: 'wave' | 'migration_object' | 'site' | 'system'; ids: string[] }[]) {
    for (const r of refs) {
      const ids = [...new Set(r.ids)];
      const res = await c.query<{ n: string }>(
        `SELECT count(*) AS n FROM ${r.table} WHERE project_id = $1 AND id = ANY($2::uuid[]) AND archived_at IS NULL`,
        [projectId, ids],
      );
      if (Number(res.rows[0]!.n) !== ids.length) throw new BadRequestException('Wave, object, site or system not found or archived.');
    }
  }

  createScope(ctx: RequestContext, projectId: string, input: ScopeCreateInput) {
    return this.inProject(ctx, projectId, 'scope.write', async (c) => {
      await this.assertActive(c, projectId, [
        { table: 'wave', ids: [input.wave_id] },
        { table: 'migration_object', ids: [input.migration_object_id] },
        { table: 'site', ids: [input.site_ref_id] },
        { table: 'system', ids: [input.source_system_id] },
      ]);
      await assertLookupKey(c, 'scope_value', input.scope, 'scope');
      const id = uuidv7();
      await c.query(
        `INSERT INTO migration_scope
           (id, tenant_id, project_id, wave_id, migration_object_id, site_ref_id, source_system_id, scope, volume, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [id, ctx.tenantId, projectId, input.wave_id, input.migration_object_id, input.site_ref_id, input.source_system_id, input.scope, input.volume ?? null, input.note ?? null],
      );
      const res = await c.query<ScopeRow>(`${StructureService.SCOPE_SELECT} WHERE s.id = $1`, [id]);
      return res.rows[0];
    });
  }

  /** Bestehende Kombinationen bleiben unveraendert; geliefert wird, wie viele neu angelegt wurden. */
  generateScope(ctx: RequestContext, projectId: string, input: ScopeGenerateInput) {
    return this.inProject(ctx, projectId, 'scope.write', async (c) => {
      await this.assertActive(c, projectId, [
        { table: 'wave', ids: [input.wave_id] },
        { table: 'migration_object', ids: input.migration_object_ids },
        { table: 'site', ids: input.site_ref_ids },
        { table: 'system', ids: input.source_system_ids },
      ]);
      const ids: string[] = [];
      const objects: string[] = [];
      const sites: string[] = [];
      const systems: string[] = [];
      for (const o of input.migration_object_ids) {
        for (const s of input.site_ref_ids) {
          for (const y of input.source_system_ids) {
            ids.push(uuidv7());
            objects.push(o);
            sites.push(s);
            systems.push(y);
          }
        }
      }
      const res = await c.query(
        `INSERT INTO migration_scope (id, tenant_id, project_id, wave_id, migration_object_id, site_ref_id, source_system_id)
         SELECT t.id, $1::uuid, $2::uuid, $3::uuid, t.o, t.s, t.y
         FROM unnest($4::uuid[], $5::uuid[], $6::uuid[], $7::uuid[]) AS t(id, o, s, y)
         ON CONFLICT DO NOTHING`,
        [ctx.tenantId, projectId, input.wave_id, ids, objects, sites, systems],
      );
      return { requested: ids.length, created: res.rowCount ?? 0 };
    });
  }

  updateScope(ctx: RequestContext, projectId: string, scopeId: string, input: ScopePatchInput) {
    return this.inProject(ctx, projectId, 'scope.write', async (c) => {
      await assertLookupKey(c, 'scope_value', input.scope, 'scope');
      const sets: string[] = [];
      const params: unknown[] = [scopeId, projectId];
      if (input.scope !== undefined) {
        params.push(input.scope);
        sets.push(`scope = $${params.length}`);
      }
      if (input.volume !== undefined) {
        params.push(input.volume);
        sets.push(`volume = $${params.length}`);
      }
      if (input.note !== undefined) {
        params.push(input.note);
        sets.push(`note = $${params.length}`);
      }
      const upd = await c.query(`UPDATE migration_scope SET ${sets.join(', ')} WHERE id = $1 AND project_id = $2`, params);
      if (upd.rowCount === 0) throw new NotFoundException('Scope entry not found.');
      const res = await c.query<ScopeRow>(`${StructureService.SCOPE_SELECT} WHERE s.id = $1`, [scopeId]);
      return res.rows[0];
    });
  }

  private static readonly TARGETS: Record<string, { table: string; permission: Permission; label: string }> = {
    waves: { table: 'wave', permission: 'waves.write', label: 'The wave' },
    objects: { table: 'migration_object', permission: 'objects.write', label: 'The migration object' },
    sites: { table: 'site', permission: 'sites.write', label: 'The site' },
    systems: { table: 'system', permission: 'systems.write', label: 'The system' },
    system_details: { table: 'system_detail', permission: 'systems.write', label: 'The system detail' },
    scope: { table: 'migration_scope', permission: 'scope.write', label: 'The scope entry' },
    workstreams: { table: 'workstream', permission: 'workstreams.write', label: 'The workstream' },
    processes: { table: 'process', permission: 'processes.write', label: 'The process' },
    load_cycles: { table: 'load_cycle', permission: 'load_cycles.write', label: 'The load cycle' },
    deliverables: { table: 'deliverable', permission: 'deliverables.write', label: 'The deliverable' },
  };

  private target(kind: string) {
    const t = StructureService.TARGETS[kind];
    if (!t) throw new BadRequestException('Unknown area.');
    return t;
  }

  /** In den Papierkorb legen (archive) oder wiederherstellen (restore); Recht <bereich>.write. */
  setArchived(ctx: RequestContext, projectId: string, kind: string, id: string, action: string) {
    if (action !== 'archive' && action !== 'restore') throw new BadRequestException('Unknown action.');
    const t = this.target(kind);
    return this.inProject(ctx, projectId, t.permission, async (c) => {
      // Papierkorb (archivieren, wiederherstellen, endgueltig loeschen) nur mit archive.manage (Administratoren)
      await this.access.require(c, ctx, projectId, 'archive.manage');
      const res =
        action === 'archive'
          ? await c.query(`UPDATE ${t.table} SET archived_at = now(), archived_by = $3 WHERE id = $1 AND project_id = $2 AND archived_at IS NULL`, [id, projectId, ctx.userId])
          : await c.query(`UPDATE ${t.table} SET archived_at = NULL, archived_by = NULL WHERE id = $1 AND project_id = $2 AND archived_at IS NOT NULL`, [id, projectId]);
      if (res.rowCount === 0) throw new NotFoundException('Entry not found or already in the requested state.');
      return { archived: action === 'archive' };
    });
  }

  /**
   * Endgueltig loeschen: nur Eintraege im Papierkorb. Wird der Eintrag noch verwendet (Fremdschluessel),
   * bleibt er bestehen und es kommt 409. Tabelle und Recht stammen aus einer festen Liste.
   */
  remove(ctx: RequestContext, projectId: string, kind: string, id: string) {
    const t = this.target(kind);
    return this.inProject(ctx, projectId, t.permission, async (c) => {
      // Papierkorb (archivieren, wiederherstellen, endgueltig loeschen) nur mit archive.manage (Administratoren)
      await this.access.require(c, ctx, projectId, 'archive.manage');
      try {
        if (t.table === 'workstream') {
          await c.query(
            'DELETE FROM workstream_member wm USING workstream w WHERE wm.workstream_id = w.id AND w.id = $1 AND w.project_id = $2 AND w.archived_at IS NOT NULL',
            [id, projectId],
          );
        }
        const res = await c.query(`DELETE FROM ${t.table} WHERE id = $1 AND project_id = $2 AND archived_at IS NOT NULL`, [id, projectId]);
        if (res.rowCount === 0) {
          const exists = await c.query(`SELECT 1 FROM ${t.table} WHERE id = $1 AND project_id = $2`, [id, projectId]);
          if (exists.rowCount === 0) throw new NotFoundException('Entry not found.');
          throw new ConflictException('The entry must be archived first (trash).');
        }
        return { deleted: true };
      } catch (error) {
        if ((error as { code?: string }).code === '23503') {
          throw new ConflictException(`${t.label} is still in use and cannot be deleted permanently.`);
        }
        throw error;
      }
    });
  }
}
