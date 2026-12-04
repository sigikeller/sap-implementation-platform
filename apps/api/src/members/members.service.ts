import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AccessService } from '../access/access.service';
import { uuidv7 } from '../common/uuid';
import { DbService, RequestContext } from '../db/db.service';
import type { MemberCreate, MemberPatch } from './members.schemas';

const MEMBER_SELECT = `
  SELECT pm.id, pm.user_id, au.display_name, au.email, o.name AS organisation, o.org_type,
         r.id AS role_id, r.key AS role_key, r.name AS role_name, pm.valid_from, pm.valid_to, pm.note,
         pm.updated_at, app_user_name(pm.updated_by) AS updated_by_name
  FROM project_member pm
  JOIN app_user au ON au.id = pm.user_id
  JOIN organisation o ON o.id = au.organisation_id
  JOIN role r ON r.id = pm.role_id`;

@Injectable()
export class MembersService {
  constructor(
    private readonly db: DbService,
    private readonly access: AccessService,
  ) {}

  list(ctx: RequestContext, projectId: string) {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'members.read');
      const res = await c.query(
        `${MEMBER_SELECT} WHERE pm.project_id = $1 AND pm.scope_type = 'project' ORDER BY au.display_name, r.key`,
        [projectId],
      );
      return res.rows;
    });
  }

  /** Auswahl fuer das Formular "Mitglied hinzufuegen": alle aktiven Benutzer des Mandanten und alle Rollen. */
  options(ctx: RequestContext, projectId: string) {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'members.manage');
      const users = await c.query(
        `SELECT au.id, au.display_name, au.email, o.name AS organisation, (o.org_type = 'owner' AND NOT au.is_guest) AS internal
         FROM app_user au JOIN organisation o ON o.id = au.organisation_id
         WHERE au.status = 'active' ORDER BY au.display_name`,
      );
      const roles = await c.query('SELECT id, key, name, description, external_allowed FROM role ORDER BY key');
      return { users: users.rows, roles: roles.rows };
    });
  }

  /** Externe Benutzer duerfen nur Rollen mit external_allowed erhalten; ueberlappende gleiche Zuweisungen sind unzulaessig. */
  private async validate(c: PoolClient, projectId: string, userId: string, roleId: string, from: string | null, to: string | null, ignoreId?: string) {
    const check = await c.query<{ internal: boolean; external_allowed: boolean }>(
      `SELECT (o.org_type = 'owner' AND NOT au.is_guest) AS internal, r.external_allowed
       FROM app_user au JOIN organisation o ON o.id = au.organisation_id, role r
       WHERE au.id = $1 AND au.status = 'active' AND r.id = $2`,
      [userId, roleId],
    );
    const row = check.rows[0];
    if (!row) throw new BadRequestException('User or role not found.');
    if (!row.internal && !row.external_allowed) {
      throw new BadRequestException('This role is not allowed for external users.');
    }
    const overlap = await c.query(
      `SELECT 1 FROM project_member
       WHERE project_id = $1 AND user_id = $2 AND role_id = $3 AND scope_type = 'project'
         AND ($6::uuid IS NULL OR id <> $6::uuid)
         AND daterange(coalesce(valid_from, '-infinity'::date), coalesce(valid_to, 'infinity'::date), '[]')
          && daterange(coalesce($4::date, '-infinity'::date), coalesce($5::date, 'infinity'::date), '[]')`,
      [projectId, userId, roleId, from, to, ignoreId ?? null],
    );
    if ((overlap.rowCount ?? 0) > 0) throw new ConflictException('The user already has this role in this period.');
  }

  add(ctx: RequestContext, projectId: string, input: MemberCreate) {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'members.manage');
      // Standard: gueltig ab heute, ohne Ende (9999-12-31).
      const from = input.valid_from ?? (await c.query<{ d: string }>('SELECT current_date::text AS d')).rows[0]!.d;
      const to = input.valid_to ?? '9999-12-31';
      if (to < from) throw new BadRequestException('valid_to must not be before valid_from.');
      await this.validate(c, projectId, input.user_id, input.role_id, from, to);
      const id = uuidv7();
      await c.query(
        `INSERT INTO project_member (id, tenant_id, project_id, user_id, role_id, valid_from, valid_to, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, ctx.tenantId, projectId, input.user_id, input.role_id, from, to, input.note ?? null],
      );
      return (await c.query(`${MEMBER_SELECT} WHERE pm.id = $1`, [id])).rows[0];
    });
  }

  update(ctx: RequestContext, projectId: string, memberId: string, input: MemberPatch) {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'members.manage');
      const cur = await c.query<{ user_id: string; role_id: string; valid_from: string | null; valid_to: string | null; note: string | null }>(
        'SELECT user_id, role_id, valid_from, valid_to, note FROM project_member WHERE id = $1 AND project_id = $2',
        [memberId, projectId],
      );
      const m = cur.rows[0];
      if (!m) throw new NotFoundException('Member not found.');
      const roleId = input.role_id ?? m.role_id;
      const from = input.valid_from !== undefined ? input.valid_from : m.valid_from;
      const to = input.valid_to !== undefined ? input.valid_to : m.valid_to;
      if (from && to && to < from) throw new BadRequestException('valid_to must not be before valid_from.');
      await this.validate(c, projectId, m.user_id, roleId, from, to, memberId);
      const note = input.note !== undefined ? input.note : m.note;
      await c.query('UPDATE project_member SET role_id = $3, valid_from = $4, valid_to = $5, note = $6 WHERE id = $1 AND project_id = $2', [memberId, projectId, roleId, from, to, note]);
      return (await c.query(`${MEMBER_SELECT} WHERE pm.id = $1`, [memberId])).rows[0];
    });
  }

  remove(ctx: RequestContext, projectId: string, memberId: string) {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, 'members.manage');
      try {
        const res = await c.query('DELETE FROM project_member WHERE id = $1 AND project_id = $2', [memberId, projectId]);
        if (res.rowCount === 0) throw new NotFoundException('Member not found.');
        return { deleted: true };
      } catch (error) {
        if ((error as { code?: string }).code === '23503') {
          throw new ConflictException('The member is still assigned to objects or scope rows and cannot be removed.');
        }
        throw error;
      }
    });
  }
}
