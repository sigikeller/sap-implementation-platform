import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { uuidv7 } from '../common/uuid';
import { AccessService } from '../access/access.service';
import { DbService, RequestContext } from '../db/db.service';

export const createProjectSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(200),
  landscape_type: z.enum(['greenfield', 'brownfield', 'bluefield', 'hybrid', 'rise']),
});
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

const COLUMNS = 'id, code, name, landscape_type, status_key, start_date, end_date';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly db: DbService,
    private readonly access: AccessService,
  ) {}

  /** Nur Projekte, in denen der Benutzer das Recht project.read hat (Mitglied oder Mandanten-Administrator). */
  list(ctx: RequestContext): Promise<ProjectRow[]> {
    return this.db.withTenant(ctx, async (c) => {
      const res = await c.query<ProjectRow>(
        `SELECT ${COLUMNS} FROM project pr
         WHERE EXISTS (SELECT 1 FROM effective_project_permissions(pr.id, $1) AS k(key) WHERE k.key = 'project.read')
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
      if (!who.rows[0]?.allowed) throw new ForbiddenException('Keine Berechtigung, Projekte anzulegen.');
      try {
        const projectId = uuidv7();
        const res = await c.query<ProjectRow>(
          `INSERT INTO project (id, tenant_id, code, name, landscape_type)
           VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
          [projectId, ctx.tenantId, input.code, input.name, input.landscape_type],
        );
        await c.query(
          `INSERT INTO project_member (id, tenant_id, project_id, user_id, role_id)
           SELECT $1, $2, $3, $4, r.id FROM role r WHERE r.tenant_id = $2 AND r.key = 'project_manager'`,
          [uuidv7(), ctx.tenantId, projectId, ctx.userId],
        );
        return res.rows[0] as ProjectRow;
      } catch (error) {
        if ((error as { code?: string }).code === '23505') {
          throw new ConflictException(`Projektcode ${input.code} existiert bereits.`);
        }
        throw error;
      }
    });
  }

  /** Eigene Rechte im Projekt (steuert in der Oberflaeche, was angezeigt und bedient werden kann). */
  permissions(ctx: RequestContext, projectId: string): Promise<string[]> {
    return this.db.withTenant(ctx, async (c) => {
      const perms = await this.access.permissions(c, ctx, projectId);
      if (perms.size === 0) throw new NotFoundException('Projekt nicht gefunden.');
      return [...perms].sort();
    });
  }
}
