import { Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { uuidv7 } from '../common/uuid';
import { DbService, RequestContext } from '../db/db.service';
import type { LayoutSave } from './layouts.schemas';

const COLUMNS = 'id, grid_key, name, state, is_default';

/**
 * Persoenliche Listenvarianten. Jeder sieht und aendert nur seine eigenen:
 * die Datenbank-Policy prueft Mandant und Benutzer (app.user_id), die Abfragen filtern zusaetzlich auf den Benutzer.
 */
@Injectable()
export class LayoutsService {
  constructor(private readonly db: DbService) {}

  private list(c: PoolClient, ctx: RequestContext, gridKey: string) {
    return c.query(`SELECT ${COLUMNS} FROM user_grid_layout WHERE user_id = $1 AND grid_key = $2 ORDER BY lower(name)`, [ctx.userId, gridKey]).then((r) => r.rows);
  }

  get(ctx: RequestContext, gridKey: string) {
    return this.db.withTenant(ctx, (c) => this.list(c, ctx, gridKey));
  }

  /** Legt eine Variante an oder ueberschreibt die gleichnamige. Mit is_default wird sie zur Standardvariante dieser Liste. */
  save(ctx: RequestContext, input: LayoutSave) {
    return this.db.withTenant(ctx, async (c) => {
      if (input.is_default) await c.query('UPDATE user_grid_layout SET is_default = false WHERE user_id = $1 AND grid_key = $2 AND is_default', [ctx.userId, input.grid_key]);
      await c.query(
        `INSERT INTO user_grid_layout (id, tenant_id, user_id, grid_key, name, state, is_default)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
         ON CONFLICT (user_id, grid_key, name)
         DO UPDATE SET state = EXCLUDED.state, is_default = user_grid_layout.is_default OR EXCLUDED.is_default, updated_at = now()`,
        [uuidv7(), ctx.tenantId, ctx.userId, input.grid_key, input.name, JSON.stringify(input.state), input.is_default ?? false],
      );
      return this.list(c, ctx, input.grid_key);
    });
  }

  setDefault(ctx: RequestContext, id: string, isDefault: boolean) {
    return this.db.withTenant(ctx, async (c) => {
      const cur = await c.query<{ grid_key: string }>('SELECT grid_key FROM user_grid_layout WHERE id = $1 AND user_id = $2', [id, ctx.userId]);
      const row = cur.rows[0];
      if (!row) throw new NotFoundException('Layout variant not found.');
      if (isDefault) await c.query('UPDATE user_grid_layout SET is_default = false WHERE user_id = $1 AND grid_key = $2 AND is_default', [ctx.userId, row.grid_key]);
      await c.query('UPDATE user_grid_layout SET is_default = $3, updated_at = now() WHERE id = $1 AND user_id = $2', [id, ctx.userId, isDefault]);
      return this.list(c, ctx, row.grid_key);
    });
  }

  remove(ctx: RequestContext, id: string) {
    return this.db.withTenant(ctx, async (c) => {
      const res = await c.query<{ grid_key: string }>('DELETE FROM user_grid_layout WHERE id = $1 AND user_id = $2 RETURNING grid_key', [id, ctx.userId]);
      const row = res.rows[0];
      if (!row) throw new NotFoundException('Layout variant not found.');
      return this.list(c, ctx, row.grid_key);
    });
  }
}
