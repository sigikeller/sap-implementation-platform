import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { uuidv7 } from '../common/uuid';
import { DbService, RequestContext } from '../db/db.service';
import type { OrgCreate, OrgPatch, UserCreate, UserPatch } from './admin.schemas';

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
      const id = uuidv7();
      await c.query('INSERT INTO organisation (id, tenant_id, name, org_type) VALUES ($1, $2, $3, $4)', [id, ctx.tenantId, input.name, input.org_type]);
      return (await c.query('SELECT id, name, org_type FROM organisation WHERE id = $1', [id])).rows[0];
    });
  }

  updateOrganisation(ctx: RequestContext, orgId: string, input: OrgPatch) {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      const set = setClause(input, ['name', 'org_type'], 2);
      if (set.empty) throw new BadRequestException('Mindestens ein Feld angeben.');
      const res = await c.query(`UPDATE organisation SET ${set.sql} WHERE id = $1`, [orgId, ...set.values]);
      if (res.rowCount === 0) throw new NotFoundException('Organisation nicht gefunden.');
      return (await c.query('SELECT id, name, org_type FROM organisation WHERE id = $1', [orgId])).rows[0];
    });
  }
}
