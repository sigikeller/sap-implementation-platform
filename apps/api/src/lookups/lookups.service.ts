import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { uuidv7 } from '../common/uuid';
import { DbService, RequestContext } from '../db/db.service';
import { isProtectedKey } from './lookup-keys';
import { CONFIGURABLE_LISTS, type LookupCreate, type LookupPatch } from './lookups.schemas';

export interface LookupRow {
  id: string;
  /** Wert wird von der Anwendung benoetigt (nicht deaktivierbar) */
  protected?: boolean;
  list_key: string;
  key: string;
  label: string;
  sort_order: number;
  is_active: boolean;
}

/**
 * Auswahllisten (lookup_value). Lesen der aktiven Werte: jeder angemeldete Benutzer des Mandanten.
 * Pflegen: nur Mandanten-Administratoren (Regel 10). Werte werden deaktiviert statt geloescht,
 * damit bestehende Verweise (z. B. in Mapping-Zeilen) gueltig bleiben.
 */
@Injectable()
export class LookupsService {
  constructor(private readonly db: DbService) {}

  private async requireAdmin(c: PoolClient, ctx: RequestContext) {
    const res = await c.query<{ is_tenant_admin: boolean }>("SELECT is_tenant_admin FROM app_user WHERE id = $1 AND status = 'active'", [ctx.userId]);
    if (!res.rows[0]?.is_tenant_admin) throw new ForbiddenException('Only administrators can maintain selection lists.');
  }

  /** Aktive Werte aller pflegbaren Listen: { list_key: [{ id, key, label }] } */
  active(ctx: RequestContext): Promise<Record<string, { id: string; key: string; label: string }[]>> {
    return this.db.withTenant(ctx, async (c) => {
      const res = await c.query<LookupRow>(
        'SELECT id, list_key, key, label FROM lookup_value WHERE is_active AND list_key = ANY($1::text[]) ORDER BY list_key, sort_order, key',
        [CONFIGURABLE_LISTS],
      );
      const out: Record<string, { id: string; key: string; label: string }[]> = Object.fromEntries(CONFIGURABLE_LISTS.map((l) => [l, []]));
      for (const r of res.rows) out[r.list_key]!.push({ id: r.id, key: r.key, label: r.label });
      return out;
    });
  }

  /** Alle Werte (auch inaktive) fuer den Konfigurator */
  listAll(ctx: RequestContext): Promise<LookupRow[]> {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      const rows = (
        await c.query<LookupRow>(
          'SELECT id, list_key, key, label, sort_order, is_active, updated_at, app_user_name(updated_by) AS updated_by_name FROM lookup_value WHERE list_key = ANY($1::text[]) ORDER BY list_key, sort_order, key',
          [CONFIGURABLE_LISTS],
        )
      ).rows;
      return rows.map((r) => ({ ...r, protected: isProtectedKey(r.list_key, r.key) }));
    });
  }

  create(ctx: RequestContext, input: LookupCreate): Promise<LookupRow> {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      const sort =
        input.sort_order ??
        (await c.query<{ n: number }>('SELECT coalesce(max(sort_order) + 1, 0)::int AS n FROM lookup_value WHERE list_key = $1', [input.list_key])).rows[0]!.n;
      const id = uuidv7();
      try {
        await c.query('INSERT INTO lookup_value (id, tenant_id, list_key, key, label, sort_order) VALUES ($1, $2, $3, $4, $5, $6)', [
          id,
          ctx.tenantId,
          input.list_key,
          input.key,
          input.label,
          sort,
        ]);
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new ConflictException('This key already exists in the list.');
        throw e;
      }
      return (await c.query<LookupRow>('SELECT id, list_key, key, label, sort_order, is_active, updated_at, app_user_name(updated_by) AS updated_by_name FROM lookup_value WHERE id = $1', [id])).rows[0]!;
    });
  }

  update(ctx: RequestContext, id: string, patch: LookupPatch): Promise<LookupRow> {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireAdmin(c, ctx);
      const cols = (['label', 'sort_order', 'is_active'] as const).filter((k) => patch[k] !== undefined);
      if (cols.length === 0) throw new BadRequestException('Specify at least one field.');
      if (patch.is_active === false) {
        const cur = (await c.query<{ list_key: string; key: string }>('SELECT list_key, key FROM lookup_value WHERE id = $1', [id])).rows[0];
        if (cur && isProtectedKey(cur.list_key, cur.key)) throw new BadRequestException(`The value "${cur.key}" is required by the application and cannot be deactivated.`);
      }
      // Nur Werte der pflegbaren Listen; RLS beschraenkt zusaetzlich auf den eigenen Mandanten
      const res = await c.query<LookupRow>(
        `UPDATE lookup_value SET ${cols.map((k, i) => `${k} = $${i + 3}`).join(', ')}
         WHERE id = $1 AND list_key = ANY($2::text[])
         RETURNING id, list_key, key, label, sort_order, is_active`,
        [id, CONFIGURABLE_LISTS, ...cols.map((k) => patch[k])],
      );
      if (!res.rows[0]) throw new NotFoundException('Value not found.');
      return res.rows[0];
    });
  }
}
