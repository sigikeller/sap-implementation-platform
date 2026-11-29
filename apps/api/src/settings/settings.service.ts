import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DbService, RequestContext } from '../db/db.service';
import { mergeSettings, SETTING_GROUPS, Settings } from './settings.schemas';

export interface Me {
  user_id: string;
  display_name: string;
  email: string;
  is_admin: boolean;
  is_internal: boolean;
}

@Injectable()
export class SettingsService {
  constructor(private readonly db: DbService) {}

  /** Liest die Einstellungen des aktuellen Mandanten (Standardwerte, wo nichts gespeichert ist). */
  async readSettings(c: PoolClient): Promise<Settings> {
    const res = await c.query<{ key: string; value: unknown }>('SELECT key, value FROM tenant_setting');
    return mergeSettings(Object.fromEntries(res.rows.map((r) => [r.key, r.value])));
  }

  get(ctx: RequestContext): Promise<Settings> {
    return this.db.withTenant(ctx, (c) => this.readSettings(c));
  }

  async me(ctx: RequestContext): Promise<Me> {
    return this.db.withTenant(ctx, async (c) => {
      const res = await c.query<{ id: string; display_name: string; email: string; is_tenant_admin: boolean; internal: boolean }>(
        `SELECT au.id, au.display_name, au.email, au.is_tenant_admin, (o.org_type = 'owner' AND NOT au.is_guest) AS internal
         FROM app_user au JOIN organisation o ON o.id = au.organisation_id WHERE au.id = $1`,
        [ctx.userId],
      );
      const u = res.rows[0];
      if (!u) throw new UnauthorizedException('Benutzer unbekannt.');
      return { user_id: u.id, display_name: u.display_name, email: u.email, is_admin: u.is_tenant_admin, is_internal: u.internal };
    });
  }

  /** Nur Mandanten-Administratoren duerfen speichern. Die Pruefung liest den Benutzer aus der Datenbank, nicht aus der Anfrage. */
  async save(ctx: RequestContext, input: Settings): Promise<Settings> {
    return this.db.withTenant(ctx, async (c) => {
      const admin = await c.query<{ is_tenant_admin: boolean }>('SELECT is_tenant_admin FROM app_user WHERE id = $1', [ctx.userId]);
      if (!admin.rows[0]?.is_tenant_admin) throw new ForbiddenException('Nur Administratoren dürfen die Einstellungen ändern.');
      for (const group of SETTING_GROUPS) {
        await c.query(
          `INSERT INTO tenant_setting (tenant_id, key, value, updated_by, updated_at)
           VALUES ($1, $2, $3::jsonb, $4, now())
           ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
          [ctx.tenantId, group, JSON.stringify(input[group]), ctx.userId],
        );
      }
      return this.readSettings(c);
    });
  }
}
