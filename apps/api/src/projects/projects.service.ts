import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { uuidv7 } from '../common/uuid';
import { AccessService } from '../access/access.service';
import { DbService, RequestContext } from '../db/db.service';
import { assertLookupKey, lookupKey } from '../lookups/lookup-keys';
import { DEFAULT_PROCESSES } from '../structure/structure.schemas';

export const createProjectSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(200),
  landscape_type: lookupKey,
});
export const patchProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    landscape_type: lookupKey.optional(),
    status_key: lookupKey.optional(),
    start_date: z.string().date().nullable().optional(),
    end_date: z.string().date().nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Specify at least one field.' })
  .refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, { message: 'end_date must not be before start_date.' });
export type PatchProjectInput = z.infer<typeof patchProjectSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export interface ProjectRow {
  id: string;
  code: string;
  name: string;
  landscape_type: string;
  status_key: string;
  start_date: string | null;
  end_date: string | null;
}

const COLUMNS = 'id, code, name, landscape_type, status_key, start_date, end_date, updated_at, app_user_name(updated_by) AS updated_by_name';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly db: DbService,
    private readonly access: AccessService,
  ) {}

  /** Nur Projekte, in denen der Benutzer das Recht project.read hat (Mitglied oder Mandanten-Administrator). */
  list(ctx: RequestContext, archived = false): Promise<ProjectRow[]> {
    return this.db.withTenant(ctx, async (c) => {
      const res = await c.query<ProjectRow>(
        `SELECT ${COLUMNS} FROM project pr
         WHERE pr.archived_at IS ${archived ? 'NOT ' : ''}NULL
           AND EXISTS (SELECT 1 FROM effective_project_permissions(pr.id, $1) AS k(key) WHERE k.key = 'project.read')
         ORDER BY code`,
        [ctx.userId],
      );
      return res.rows;
    });
  }

  /** Projekte anlegen duerfen Mandanten-Administratoren und interne Benutzer; der Ersteller wird Projektleiter. */
  create(ctx: RequestContext, input: CreateProjectInput): Promise<ProjectRow> {
    return this.db.withTenant(ctx, async (c) => {
      const who = await c.query<{ allowed: boolean }>(
        `SELECT (au.is_tenant_admin OR (o.org_type = 'owner' AND NOT au.is_guest)) AS allowed
         FROM app_user au JOIN organisation o ON o.id = au.organisation_id
         WHERE au.id = $1 AND au.status = 'active'`,
        [ctx.userId],
      );
      if (!who.rows[0]?.allowed) throw new ForbiddenException('You are not authorized to create projects.');
      await assertLookupKey(c, 'landscape_type', input.landscape_type);
      try {
        const projectId = uuidv7();
        const res = await c.query<ProjectRow>(
          `INSERT INTO project (id, tenant_id, code, name, landscape_type)
           VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
          [projectId, ctx.tenantId, input.code, input.name, input.landscape_type],
        );
        await c.query(
          `INSERT INTO project_member (id, tenant_id, project_id, user_id, role_id)
           SELECT $1, $2, $3, $4, r.id FROM role r WHERE r.tenant_id = $2 AND r.key = 'PROJECT_MANAGER'`,
          [uuidv7(), ctx.tenantId, projectId, ctx.userId],
        );
        // Standardprozesse (wie seed_default_processes in Migration 0012)
        for (const p of DEFAULT_PROCESSES) {
          await c.query('INSERT INTO process (id, tenant_id, project_id, process_id, process_name) VALUES ($1, $2, $3, $4, $5)', [uuidv7(), ctx.tenantId, projectId, p.process_id, p.process_name]);
        }
        return res.rows[0] as ProjectRow;
      } catch (error) {
        if ((error as { code?: string }).code === '23505') {
          throw new ConflictException(`Project code ${input.code} already exists.`);
        }
        throw error;
      }
    });
  }

  /** Projektstammdaten aendern (Recht project.write). Der Projektcode bleibt unveraendert. */
  update(ctx: RequestContext, projectId: string, input: PatchProjectInput): Promise<ProjectRow> {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'project.write');
      const cur = await c.query<ProjectRow>(`SELECT ${COLUMNS} FROM project WHERE id = $1`, [projectId]);
      const p = cur.rows[0];
      if (!p) throw new NotFoundException('Project not found.');
      await assertLookupKey(c, 'landscape_type', input.landscape_type);
      await assertLookupKey(c, 'project_status', input.status_key, 'status_key');
      const name = input.name ?? p.name;
      const landscape = input.landscape_type ?? p.landscape_type;
      const status = input.status_key ?? p.status_key;
      const start = input.start_date !== undefined ? input.start_date : p.start_date;
      const end = input.end_date !== undefined ? input.end_date : p.end_date;
      if (start && end && end < start) throw new BadRequestException('end_date must not be before start_date.');
      const res = await c.query<ProjectRow>(
        `UPDATE project SET name = $2, landscape_type = $3, start_date = $4, end_date = $5, status_key = $6 WHERE id = $1 RETURNING ${COLUMNS}`,
        [projectId, name, landscape, start, end, status],
      );
      return res.rows[0]!;
    });
  }

  /** Projekt in den Papierkorb legen (archive) oder wiederherstellen (restore); Recht project.write. */
  setArchived(ctx: RequestContext, projectId: string, action: string) {
    if (action !== 'archive' && action !== 'restore') throw new BadRequestException('Unknown action.');
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'project.write');
      await this.access.require(c, ctx, projectId, 'archive.manage');
      const res =
        action === 'archive'
          ? await c.query('UPDATE project SET archived_at = now(), archived_by = $2 WHERE id = $1 AND archived_at IS NULL', [projectId, ctx.userId])
          : await c.query('UPDATE project SET archived_at = NULL, archived_by = NULL WHERE id = $1 AND archived_at IS NOT NULL', [projectId]);
      if (res.rowCount === 0) throw new NotFoundException('Project not found or already in the requested state.');
      return { archived: action === 'archive' };
    });
  }

  /**
   * Loescht ein archiviertes, leeres Projekt endgueltig (Recht project.write). Mitgliedschaften werden mitgeloescht;
   * enthaelt das Projekt noch Wellen, Objekte usw., bleibt alles bestehen (409).
   */
  remove(ctx: RequestContext, projectId: string) {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'project.write');
      await this.access.require(c, ctx, projectId, 'archive.manage');
      const cur = await c.query<{ archived_at: string | null }>('SELECT archived_at FROM project WHERE id = $1', [projectId]);
      if (!cur.rows[0]) throw new NotFoundException('Project not found.');
      if (!cur.rows[0].archived_at) throw new ConflictException('The project must be archived first (trash).');
      try {
        await c.query('DELETE FROM project_member WHERE project_id = $1', [projectId]);
        await c.query('DELETE FROM project_organisation WHERE project_id = $1', [projectId]);
        await c.query('DELETE FROM project WHERE id = $1', [projectId]);
        return { deleted: true };
      } catch (error) {
        if ((error as { code?: string }).code === '23503') {
          throw new ConflictException('The project still contains data (waves, objects, sites, systems or scope) and cannot be deleted permanently.');
        }
        throw error;
      }
    });
  }

  /** Eigene Rechte im Projekt (steuert in der Oberflaeche, was angezeigt und bedient werden kann). */
  permissions(ctx: RequestContext, projectId: string): Promise<string[]> {
    return this.db.withTenant(ctx, async (c) => {
      const perms = await this.access.permissions(c, ctx, projectId);
      if (perms.size === 0) throw new NotFoundException('Project not found.');
      return [...perms].sort();
    });
  }
}
