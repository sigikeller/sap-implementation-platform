import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { uuidv7 } from '../common/uuid';
import { assertLookupKey } from '../lookups/lookup-keys';
import { DbService, RequestContext } from '../db/db.service';
import type { OrgCreate, OrgPatch, RoleCreate, RolePatch, UserCreate, UserPatch } from './admin.schemas';

const USER_SELECT = `
  SELECT au.id, au.display_name, au.email, au.organisation_id, o.name AS organisation, o.org_type,
         au.is_guest, au.is_tenant_admin, au.status
  FROM app_user au JOIN organisation o ON o.id = au.organisation_id`;

/** Setzt gezielt nur die uebergebenen Spalten. Spaltennamen kommen aus einer festen Liste, nie aus der Anfrage. */
function setClause(patch: Record<string, unknown>, allowed: readonly string[], firstParam: number) {
  const cols = Object.keys(patch).filter((k) => allowed.includes(k) && patch[k] !== undefined);
  return { sql: cols.map((c, i) => `${c} = $${firstParam + i}`).join(', '), values: cols.map((c) => patch[c]), empty: cols.length === 0 };
}

function mapDbError(error: unknown): never {
  const code = (error as { code?: string }).code;
  if (code === '23505') throw new ConflictException('Diese E-Mail-Adresse ist bereits vergeben.');
  if (code === '23514') throw new BadRequestException('Gäste dürfen keine Administratoren sein.');
  throw error;
}

/** Benutzer- und Organisationsverwaltung: nur Mandanten-Administratoren (Pruefung gegen die Datenbank). */
@Injectable()
export class AdminService {
  constructor(private readonly db: DbService) {}

  private async requireAdmin(c: PoolClient, ctx: RequestContext) {
    const res = await c.query<{ is_tenant_admin: boolean }>('SELECT is_tenant_admin FROM app_user WHERE id = $1 AND status = \'active\'', [ctx.userId]);
    if (!res.rows[0]?.is_tenant_admin) throw new ForbiddenException('Nur Administratoren dürfen Benutzer und Organisationen verwalten.');
  }

  private async requireOrganisation(c: PoolClient, id: string) {
    // RLS filtert auf den eigenen Mandanten: eine fremde Organisation wird nicht gefunden.
    const res = await c.query('SELECT 1 FROM organisation WHERE id = $1', [id]);
    if (res.rowCount === 0) throw new BadRequestException('Organisation nicht gefunden.');
  }

  listUsers(ctx: RequestContext) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      return (await c.query(`${USER_SELECT} ORDER BY au.display_name`)).rows;
    });
  }

  createUser(ctx: RequestContext, input: UserCreate) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      await this.requireOrganisation(c, input.organisation_id);
      const id = uuidv7();
      try {
        await c.query(
          `INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name, is_guest, is_tenant_admin)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, ctx.tenantId, input.organisation_id, input.email, input.display_name, input.is_guest, input.is_tenant_admin],
        );
      } catch (e) {
        mapDbError(e);
      }
      return (await c.query(`${USER_SELECT} WHERE au.id = $1`, [id])).rows[0];
    });
  }

  updateUser(ctx: RequestContext, userId: string, input: UserPatch) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      if (userId === ctx.userId && (input.is_tenant_admin === false || input.status === 'inactive')) {
        throw new BadRequestException('Du kannst dir selbst die Administratorrolle nicht entziehen oder dich nicht deaktivieren.');
      }
      if (input.organisation_id) await this.requireOrganisation(c, input.organisation_id);
      const set = setClause(input, ['display_name', 'email', 'organisation_id', 'is_guest', 'is_tenant_admin', 'status'], 2);
      if (set.empty) throw new BadRequestException('Mindestens ein Feld angeben.');
      try {
        const res = await c.query(`UPDATE app_user SET ${set.sql} WHERE id = $1`, [userId, ...set.values]);
        if (res.rowCount === 0) throw new NotFoundException('Benutzer nicht gefunden.');
      } catch (e) {
        if (e instanceof NotFoundException) throw e;
        mapDbError(e);
      }
      return (await c.query(`${USER_SELECT} WHERE au.id = $1`, [userId])).rows[0];
    });
  }

  listOrganisations(ctx: RequestContext) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      return (await c.query('SELECT id, name, org_type FROM organisation ORDER BY name')).rows;
    });
  }

  createOrganisation(ctx: RequestContext, input: OrgCreate) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      await assertLookupKey(c, 'org_type', input.org_type);
      const id = uuidv7();
      await c.query('INSERT INTO organisation (id, tenant_id, name, org_type) VALUES ($1, $2, $3, $4)', [id, ctx.tenantId, input.name, input.org_type]);
      return (await c.query('SELECT id, name, org_type FROM organisation WHERE id = $1', [id])).rows[0];
    });
  }

  updateOrganisation(ctx: RequestContext, orgId: string, input: OrgPatch) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      await assertLookupKey(c, 'org_type', input.org_type);
      const set = setClause(input, ['name', 'org_type'], 2);
      if (set.empty) throw new BadRequestException('Mindestens ein Feld angeben.');
      const res = await c.query(`UPDATE organisation SET ${set.sql} WHERE id = $1`, [orgId, ...set.values]);
      if (res.rowCount === 0) throw new NotFoundException('Organisation nicht gefunden.');
      return (await c.query('SELECT id, name, org_type FROM organisation WHERE id = $1', [orgId])).rows[0];
    });
  }

  // ---- Rollen ----

  private async readRoles(c: PoolClient, tenantId: string) {
    const roles = await c.query<{ id: string; key: string; name: string; description: string | null; external_allowed: boolean; object_column: boolean; permissions: string[] }>(
      `SELECT r.id, r.key, r.name, r.description, r.external_allowed, r.object_column,
              coalesce(array_agg(p.key ORDER BY p.key) FILTER (WHERE p.key IS NOT NULL), '{}') AS permissions
       FROM role r
       LEFT JOIN role_permission rp ON rp.role_id = r.id
       LEFT JOIN permission p ON p.id = rp.permission_id
       WHERE r.tenant_id = $1
       GROUP BY r.id ORDER BY r.key`,
      [tenantId],
    );
    const permissions = await c.query<{ key: string; description: string | null }>('SELECT key, description FROM permission ORDER BY key');
    return { roles: roles.rows, permissions: permissions.rows };
  }

  listRoles(ctx: RequestContext) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      return this.readRoles(c, ctx.tenantId);
    });
  }

  private async setRolePermissions(c: PoolClient, roleId: string, keys: string[]) {
    const unique = [...new Set(keys)];
    const found = await c.query<{ id: string }>('SELECT id FROM permission WHERE key = ANY($1::text[])', [unique]);
    if (found.rows.length !== unique.length) throw new BadRequestException('Unbekanntes Recht in der Liste.');
    await c.query('DELETE FROM role_permission WHERE role_id = $1', [roleId]);
    if (found.rows.length > 0) {
      await c.query('INSERT INTO role_permission (role_id, permission_id) SELECT $1, unnest($2::uuid[])', [roleId, found.rows.map((r) => r.id)]);
    }
  }

  createRole(ctx: RequestContext, input: RoleCreate) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      const id = uuidv7();
      try {
        await c.query('INSERT INTO role (id, tenant_id, key, name, description, external_allowed) VALUES ($1, $2, $3, $4, $5, $6)', [
          id, ctx.tenantId, input.key, input.name, input.description ?? null, input.external_allowed,
        ]);
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new ConflictException('Dieser Rollenschlüssel existiert bereits.');
        throw e;
      }
      await this.setRolePermissions(c, id, input.permissions);
      return this.readRoles(c, ctx.tenantId);
    });
  }

  updateRole(ctx: RequestContext, roleId: string, input: RolePatch) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      const cur = await c.query('SELECT 1 FROM role WHERE id = $1 AND tenant_id = $2', [roleId, ctx.tenantId]);
      if (cur.rowCount === 0) throw new NotFoundException('Rolle nicht gefunden.');
      if (input.external_allowed === false) {
        // Externe Mitglieder mit dieser Rolle wuerden sonst unzulaessige Rechte behalten.
        const ext = await c.query(
          `SELECT 1 FROM project_member pm JOIN app_user au ON au.id = pm.user_id JOIN organisation o ON o.id = au.organisation_id
           WHERE pm.role_id = $1 AND (o.org_type <> 'owner' OR au.is_guest) LIMIT 1`,
          [roleId],
        );
        if ((ext.rowCount ?? 0) > 0) throw new ConflictException('Die Rolle ist externen Mitgliedern zugewiesen und kann nicht auf „nur intern" gesetzt werden.');
      }
      const set = setClause(input, ['name', 'description', 'external_allowed', 'object_column'], 2);
      if (!set.empty) await c.query(`UPDATE role SET ${set.sql} WHERE id = $1`, [roleId, ...set.values]);
      if (input.permissions) await this.setRolePermissions(c, roleId, input.permissions);
      return this.readRoles(c, ctx.tenantId);
    });
  }

  /** Loescht eine Rolle, die nirgends verwendet wird; die Rechtezuordnung wird mitgeloescht. */
  deleteRole(ctx: RequestContext, roleId: string) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      const used = await c.query('SELECT 1 FROM project_member WHERE role_id = $1 LIMIT 1', [roleId]);
      if ((used.rowCount ?? 0) > 0) throw new ConflictException('Die Rolle ist Mitgliedern zugewiesen und kann nicht gelöscht werden.');
      try {
        await c.query('DELETE FROM role_permission WHERE role_id = $1', [roleId]);
        const res = await c.query('DELETE FROM role WHERE id = $1 AND tenant_id = $2', [roleId, ctx.tenantId]);
        if (res.rowCount === 0) throw new NotFoundException('Rolle nicht gefunden.');
      } catch (e) {
        if ((e as { code?: string }).code === '23503') throw new ConflictException('Die Rolle wird noch verwendet und kann nicht gelöscht werden.');
        throw e;
      }
      return this.readRoles(c, ctx.tenantId);
    });
  }

  /** Loescht eine Organisation ohne Benutzer und ohne Projektbezug. */
  deleteOrganisation(ctx: RequestContext, orgId: string) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      try {
        const res = await c.query('DELETE FROM organisation WHERE id = $1 AND tenant_id = $2', [orgId, ctx.tenantId]);
        if (res.rowCount === 0) throw new NotFoundException('Organisation nicht gefunden.');
        return { deleted: true };
      } catch (e) {
        if ((e as { code?: string }).code === '23503') throw new ConflictException('Die Organisation hat noch Benutzer oder Projektbezug und kann nicht gelöscht werden.');
        throw e;
      }
    });
  }
}
