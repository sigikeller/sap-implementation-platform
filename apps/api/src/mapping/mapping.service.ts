import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AccessService } from '../access/access.service';
import type { Permission } from '../access/permissions';
import { uuidv7 } from '../common/uuid';
import { DbService, RequestContext } from '../db/db.service';
import { IMPORT_REFERENCE_COLUMNS, LINE_COLUMNS, LOOKUP_FIELDS, LOOKUP_LISTS, SHEET_COLUMNS, lineCreateSchema, parseBool, type LineInput, type SheetCreate, type SheetPatch } from './mapping.schemas';

const SHEET_SELECT = `
  SELECT ms.id, ms.migration_object_id, mo.object_id, mo.object_name,
         ms.interface_type_id, ms.protocol_id, ms.pattern_id, ms.ricefw_id, ms.title, ms.tcode, ms.fiori_app,
         ms.service_name, ms.url, ms.idoc_name, ms.message_type, ms.status_key, ms.note,
         ms.updated_at, app_user_name(ms.updated_by) AS updated_by_name,
         (SELECT count(*) FROM mapping_line l WHERE l.mapping_sheet_id = ms.id AND l.archived_at IS NULL)::int AS line_count
  FROM mapping_sheet ms
  JOIN migration_object mo ON mo.id = ms.migration_object_id AND mo.project_id = ms.project_id`;

const LINE_SELECT = `
  SELECT l.id, l.mapping_sheet_id, l.line_no, l.site_ref_id, st.site_id AS site_key, l.target_section,
         l.source_system_id, ss.system_id AS source_system_key, l.source_table, l.source_field, l.source_field_name, l.source_data_type,
         l.source_field_length, l.source_field_decimals, l.extraction_rule, l.source_sample,
         l.transformation_type_id, tt.key AS transformation_type_key, l.transformation_logic,
         l.mapping_rule_id, mr.key AS mapping_rule_key, l.validation_rule,
         l.target_system_id, ts.system_id AS target_system_key, l.target_table, l.target_field, l.target_field_name, l.target_data_type,
         l.target_field_length, l.target_field_decimals, l.field_usage_id, fu.key AS field_usage_key, l.business_required,
         l.organization_level, l.data_classification_id, dc.key AS data_classification_key, l.sample_value,
         l.technical_table, l.technical_field, l.assumption, l.dependency, l.note,
         l.updated_at, app_user_name(l.updated_by) AS updated_by_name
  FROM mapping_line l
  LEFT JOIN site st ON st.id = l.site_ref_id
  LEFT JOIN system ss ON ss.id = l.source_system_id
  LEFT JOIN system ts ON ts.id = l.target_system_id
  LEFT JOIN lookup_value tt ON tt.id = l.transformation_type_id
  LEFT JOIN lookup_value mr ON mr.id = l.mapping_rule_id
  LEFT JOIN lookup_value fu ON fu.id = l.field_usage_id
  LEFT JOIN lookup_value dc ON dc.id = l.data_classification_id`;

/** Fremdschluessel-/Eindeutigkeitsfehler der Datenbank in verstaendliche Meldungen uebersetzen. */
function mapDbError(error: unknown): unknown {
  const code = (error as { code?: string }).code;
  if (code === '23503') return new BadRequestException('Site or system does not exist or belongs to another project.');
  if (code === '23505') return new ConflictException('This entry already exists.');
  return error;
}

/** Setzt gezielt nur gesendete Spalten (Namen kommen aus einer festen Liste, nie aus der Anfrage). */
function setClause(input: Record<string, unknown>, allowed: readonly string[], firstParam: number) {
  const cols = allowed.filter((c) => input[c] !== undefined);
  return { sql: cols.map((c, i) => `${c} = $${firstParam + i}`).join(', '), values: cols.map((c) => input[c]), empty: cols.length === 0 };
}

@Injectable()
export class MappingService {
  constructor(
    private readonly db: DbService,
    private readonly access: AccessService,
  ) {}

  private async inProject<T>(ctx: RequestContext, projectId: string, permission: Permission, fn: (c: PoolClient) => Promise<T>): Promise<T> {
    try {
      return await this.db.withTenant(ctx, async (c) => {
        await this.access.require(c, ctx, projectId, permission);
        return fn(c);
      });
    } catch (error) {
      throw mapDbError(error);
    }
  }

  /** Auswahllisten fuer die Felder (aktive Werte des Mandanten). */
  lookups(ctx: RequestContext, projectId: string) {
    return this.inProject(ctx, projectId, 'mapping.read', async (c) => {
      const res = await c.query<{ id: string; list_key: string; key: string; label: string }>(
        `SELECT id, list_key, key, label FROM lookup_value WHERE is_active AND list_key = ANY($1::text[]) ORDER BY list_key, sort_order, key`,
        [LOOKUP_LISTS],
      );
      const out: Record<string, { id: string; key: string; label: string }[]> = Object.fromEntries(LOOKUP_LISTS.map((l) => [l, []]));
      for (const r of res.rows) out[r.list_key]!.push({ id: r.id, key: r.key, label: r.label });
      return out;
    });
  }

  /** Jeder uebergebene Lookup-Verweis muss auf einen aktiven Wert der passenden Liste zeigen. */
  private async assertLookups(c: PoolClient, input: Record<string, unknown>) {
    for (const [field, list] of Object.entries(LOOKUP_FIELDS)) {
      const id = input[field];
      if (typeof id !== 'string') continue;
      const res = await c.query('SELECT 1 FROM lookup_value WHERE id = $1 AND list_key = $2 AND is_active', [id, list]);
      if (res.rowCount === 0) throw new BadRequestException(`Invalid value for ${field}.`);
    }
  }

  private async requireSheet(c: PoolClient, projectId: string, sheetId: string, archived?: boolean) {
    const res = await c.query<{ archived_at: string | null }>('SELECT archived_at FROM mapping_sheet WHERE id = $1 AND project_id = $2', [sheetId, projectId]);
    const row = res.rows[0];
    if (!row) throw new NotFoundException('Mapping not found.');
    if (archived === false && row.archived_at) throw new BadRequestException('The mapping is archived.');
  }

  // ---- Mapping-Koepfe ----
  listSheets(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'mapping.read', async (c) =>
      (await c.query(`${SHEET_SELECT} WHERE ms.project_id = $1 AND ms.archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY mo.object_id`, [projectId])).rows,
    );
  }

  createSheet(ctx: RequestContext, projectId: string, input: SheetCreate) {
    return this.inProject(ctx, projectId, 'mapping.write', async (c) => {
      const obj = await c.query('SELECT 1 FROM migration_object WHERE id = $1 AND project_id = $2 AND archived_at IS NULL', [input.migration_object_id, projectId]);
      if (obj.rowCount === 0) throw new BadRequestException('Migration object not found or archived.');
      await this.assertLookups(c, input);
      const id = uuidv7();
      try {
        await c.query(
          `INSERT INTO mapping_sheet (id, tenant_id, project_id, migration_object_id, interface_type_id, protocol_id, pattern_id, ricefw_id, title, tcode, fiori_app, service_name, url, idoc_name, message_type)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [id, ctx.tenantId, projectId, input.migration_object_id, input.interface_type_id ?? null, input.protocol_id ?? null, input.pattern_id ?? null, input.ricefw_id ?? null,
           input.title ?? null, input.tcode ?? null, input.fiori_app ?? null, input.service_name ?? null, input.url ?? null, input.idoc_name ?? null, input.message_type ?? null],
        );
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new ConflictException('A mapping already exists for this migration object.');
        throw e;
      }
      return (await c.query(`${SHEET_SELECT} WHERE ms.id = $1`, [id])).rows[0];
    });
  }

  updateSheet(ctx: RequestContext, projectId: string, sheetId: string, input: SheetPatch) {
    return this.inProject(ctx, projectId, 'mapping.write', async (c) => {
      await this.requireSheet(c, projectId, sheetId, false);
      await this.assertLookups(c, input);
      const set = setClause(input, SHEET_COLUMNS, 3);
      if (set.empty) throw new BadRequestException('Specify at least one field.');
      await c.query(`UPDATE mapping_sheet SET ${set.sql} WHERE id = $1 AND project_id = $2`, [sheetId, projectId, ...set.values]);
      return (await c.query(`${SHEET_SELECT} WHERE ms.id = $1`, [sheetId])).rows[0];
    });
  }

  // ---- Mapping-Zeilen ----
  listLines(ctx: RequestContext, projectId: string, sheetId: string, archived = false) {
    return this.inProject(ctx, projectId, 'mapping.read', async (c) => {
      await this.requireSheet(c, projectId, sheetId);
      return (await c.query(`${LINE_SELECT} WHERE l.mapping_sheet_id = $1 AND l.project_id = $2 AND l.archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY l.line_no`, [sheetId, projectId])).rows;
    });
  }

  createLine(ctx: RequestContext, projectId: string, sheetId: string, input: LineInput) {
    return this.inProject(ctx, projectId, 'mapping.write', async (c) => {
      await this.requireSheet(c, projectId, sheetId, false);
      await this.assertLookups(c, input);
      const cols = LINE_COLUMNS.filter((k) => (input as Record<string, unknown>)[k] !== undefined);
      const id = uuidv7();
      // naechste Zeilennummer; bei gleichzeitiger Anlage greift die Eindeutigkeit (UNIQUE) und die Anfrage wird abgelehnt
      const no = await c.query<{ n: number }>('SELECT coalesce(max(line_no), 0) + 1 AS n FROM mapping_line WHERE mapping_sheet_id = $1', [sheetId]);
      const values = cols.map((k) => (input as Record<string, unknown>)[k]);
      await c.query(
        `INSERT INTO mapping_line (id, tenant_id, project_id, mapping_sheet_id, line_no${cols.map((k) => `, ${k}`).join('')})
         VALUES ($1, $2, $3, $4, $5${cols.map((_, i) => `, $${i + 6}`).join('')})`,
        [id, ctx.tenantId, projectId, sheetId, no.rows[0]!.n, ...values],
      );
      return (await c.query(`${LINE_SELECT} WHERE l.id = $1`, [id])).rows[0];
    });
  }

  updateLine(ctx: RequestContext, projectId: string, lineId: string, input: LineInput) {
    return this.inProject(ctx, projectId, 'mapping.write', async (c) => {
      await this.assertLookups(c, input);
      const set = setClause(input, LINE_COLUMNS, 3);
      if (set.empty) throw new BadRequestException('Specify at least one field.');
      const res = await c.query(`UPDATE mapping_line SET ${set.sql} WHERE id = $1 AND project_id = $2 AND archived_at IS NULL`, [lineId, projectId, ...set.values]);
      if (res.rowCount === 0) throw new NotFoundException('Mapping line not found or archived.');
      return (await c.query(`${LINE_SELECT} WHERE l.id = $1`, [lineId])).rows[0];
    });
  }

  /**
   * Massenimport von Zeilen (haengt an das Mapping an). Schluessel (Standort, System, Auswahlwerte) werden aufgeloest,
   * alles wird vor dem Schreiben geprueft; bei einem Fehler wird nichts geschrieben. Mit dry_run nur pruefen.
   */
  importLines(ctx: RequestContext, projectId: string, sheetId: string, input: { rows: Record<string, string | null | undefined>[]; dry_run: boolean }) {
    return this.inProject(ctx, projectId, 'mapping.write', async (c) => {
      await this.requireSheet(c, projectId, sheetId, false);

      const siteRows = await c.query<{ id: string; site_id: string }>('SELECT id, site_id FROM site WHERE project_id = $1 AND archived_at IS NULL', [projectId]);
      const systemRows = await c.query<{ id: string; system_id: string }>('SELECT id, system_id FROM system WHERE project_id = $1 AND archived_at IS NULL', [projectId]);
      const lookupRows = await c.query<{ id: string; list_key: string; key: string; label: string }>(
        'SELECT id, list_key, key, label FROM lookup_value WHERE is_active AND list_key = ANY($1::text[])',
        [LOOKUP_LISTS],
      );
      const norm = (s: string) => s.trim().toLowerCase();
      const sites = new Map(siteRows.rows.map((r) => [norm(r.site_id), r.id]));
      const systems = new Map(systemRows.rows.map((r) => [norm(r.system_id), r.id]));
      const lookups = new Map<string, Map<string, string>>();
      for (const r of lookupRows.rows) {
        const m = lookups.get(r.list_key) ?? new Map<string, string>();
        m.set(norm(r.key), r.id);
        m.set(norm(r.label), r.id);
        lookups.set(r.list_key, m);
      }

      const allowed = new Set<string>([...LINE_COLUMNS.filter((k) => !(k in LOOKUP_FIELDS) && k !== 'site_ref_id' && k !== 'source_system_id' && k !== 'target_system_id'), ...Object.keys(IMPORT_REFERENCE_COLUMNS)]);
      const errors: string[] = [];
      const unknown = new Set<string>();
      const prepared: LineInput[] = [];

      input.rows.forEach((raw, index) => {
        const label = `Row ${index + 1}`;
        const values: Record<string, unknown> = {};
        let any = false;
        for (const [rawKey, rawValue] of Object.entries(raw)) {
          const key = norm(rawKey);
          const value = (rawValue ?? '').trim();
          if (value === '') continue;
          any = true;
          if (!allowed.has(key)) {
            unknown.add(rawKey);
            continue;
          }
          const ref = IMPORT_REFERENCE_COLUMNS[key];
          if (ref) {
            if (ref.kind === 'site' && ['*', 'alle', 'all'].includes(norm(value))) continue; // alle Standorte
            const id = ref.kind === 'site' ? sites.get(norm(value)) : ref.kind === 'system' ? systems.get(norm(value)) : lookups.get(ref.list!)?.get(norm(value));
            if (!id) errors.push(`${label}: ${key} "${value}" is unknown.`);
            else values[ref.field] = id;
          } else if (key === 'business_required') {
            const b = parseBool(value);
            if (b === undefined) errors.push(`${label}: business_required "${value}" is neither yes nor no.`);
            else values[key] = b;
          } else {
            values[key] = value;
          }
        }
        if (!any) return; // leere Zeile
        const parsed = lineCreateSchema.safeParse(values);
        if (!parsed.success) for (const issue of parsed.error.issues) errors.push(`${label}: ${issue.path.join('.')}: ${issue.message}`);
        else prepared.push(parsed.data);
      });

      if (unknown.size > 0) errors.unshift(`Unbekannte Spalten: ${[...unknown].join(', ')}`);
      if (prepared.length === 0 && errors.length === 0) errors.push('No data to import found.');
      if (errors.length > 0) {
        const shown = errors.slice(0, 25);
        if (errors.length > 25) shown.push(`… and ${errors.length - 25} more errors.`);
        throw new BadRequestException(shown);
      }
      if (input.dry_run) return { rows: prepared.length, created: 0, dry_run: true };

      const start = await c.query<{ n: number }>('SELECT coalesce(max(line_no), 0) + 1 AS n FROM mapping_line WHERE mapping_sheet_id = $1', [sheetId]);
      let lineNo = start.rows[0]!.n;
      for (const line of prepared) {
        const cols = LINE_COLUMNS.filter((k) => (line as Record<string, unknown>)[k] !== undefined);
        await c.query(
          `INSERT INTO mapping_line (id, tenant_id, project_id, mapping_sheet_id, line_no${cols.map((k) => `, ${k}`).join('')})
           VALUES ($1, $2, $3, $4, $5${cols.map((_, i) => `, $${i + 6}`).join('')})`,
          [uuidv7(), ctx.tenantId, projectId, sheetId, lineNo++, ...cols.map((k) => (line as Record<string, unknown>)[k])],
        );
      }
      return { rows: prepared.length, created: prepared.length, dry_run: false };
    });
  }

  // ---- Papierkorb ----
  private static readonly TARGETS: Record<string, { table: string; label: string }> = {
    sheets: { table: 'mapping_sheet', label: 'The mapping' },
    lines: { table: 'mapping_line', label: 'The mapping line' },
  };

  private target(kind: string) {
    const t = MappingService.TARGETS[kind];
    if (!t) throw new BadRequestException('Unknown area.');
    return t;
  }

  setArchived(ctx: RequestContext, projectId: string, kind: string, id: string, action: string) {
    if (action !== 'archive' && action !== 'restore') throw new BadRequestException('Unknown action.');
    const t = this.target(kind);
    return this.inProject(ctx, projectId, 'mapping.write', async (c) => {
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

  /** Endgueltig loeschen: nur aus dem Papierkorb; ein Kopf nur ohne Zeilen und Versionen. */
  remove(ctx: RequestContext, projectId: string, kind: string, id: string) {
    const t = this.target(kind);
    return this.inProject(ctx, projectId, 'mapping.write', async (c) => {
      // Papierkorb (archivieren, wiederherstellen, endgueltig loeschen) nur mit archive.manage (Administratoren)
      await this.access.require(c, ctx, projectId, 'archive.manage');
      try {
        const res = await c.query(`DELETE FROM ${t.table} WHERE id = $1 AND project_id = $2 AND archived_at IS NOT NULL`, [id, projectId]);
        if (res.rowCount === 0) {
          const exists = await c.query(`SELECT 1 FROM ${t.table} WHERE id = $1 AND project_id = $2`, [id, projectId]);
          if (exists.rowCount === 0) throw new NotFoundException('Entry not found.');
          throw new ConflictException('The entry must be archived first (trash).');
        }
        return { deleted: true };
      } catch (error) {
        if ((error as { code?: string }).code === '23503') {
          throw new ConflictException(`${t.label} is still in use (lines or versions) and cannot be deleted permanently.`);
        }
        throw error;
      }
    });
  }
}
