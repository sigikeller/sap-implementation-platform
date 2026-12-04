import { BadRequestException, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { uuidv7 } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { idPatternMessage, matchesPattern } from '../settings/settings.schemas';
import { SettingsService } from '../settings/settings.service';
import { lookupResolver, type KeyList } from '../lookups/lookup-keys';
import {
  IMPORT_KEY,
  IMPORT_KINDS,
  IMPORT_PERMISSION,
  OBJECT_REFS,
  type ImportKind,
  limitErrors,
  norm,
  prepareScope,
  prepareSimple,
  prepareSystemDetails,
  prepareDeliverables,
  DELIVERABLE_LOOKUP_FIELDS,
  type SimpleImportKind,
} from './structure-import.rules';
import { StructureService } from './structure.service';
import type { DeliverableInput, LoadCycleInput, ObjectInput, ProcessInput, SiteInput, SystemDetailInput, SystemInput, WaveInput, WorkstreamInput } from './structure.schemas';

/** Felder mit Auswahlliste je Import-Liste (Wert = Schluessel oder Bezeichnung des Listenwerts) */
const LOOKUP_COLUMNS: Partial<Record<ImportKind, Record<string, KeyList>>> = {
  sites: { unit_level: 'unit_level' },
  systems: { system_type: 'system_type' },
  load_cycles: { cycle_type: 'load_cycle_type' },
  objects: { approach: 'migration_approach', complexity: 'complexity' },
};

export interface ImportResult {
  rows: number;
  created: number;
  updated: number;
  dry_run: boolean;
}

type RawRows = Record<string, string | null | undefined>[];

/**
 * Massenimport fuer Wellen, Objekte, Standorte, Systeme und Scope. Alles wird vor dem Schreiben geprueft, bei einem
 * Fehler wird nichts geschrieben (eine Transaktion). Mit dry_run wird nur geprueft. Recht: <bereich>.write.
 * Wellen, Objekte, Standorte und Systeme werden nur angelegt (vorhandene Schluessel sind ein Fehler);
 * beim Scope werden vorhandene Kombinationen aktualisiert (Scope, Menge), neue angelegt.
 */
@Injectable()
export class StructureImportService {
  constructor(
    private readonly structure: StructureService,
    private readonly settings: SettingsService,
  ) {}

  importRows(ctx: RequestContext, projectId: string, kind: string, input: { rows: RawRows; dry_run: boolean }): Promise<ImportResult> {
    if (!(IMPORT_KINDS as readonly string[]).includes(kind)) throw new BadRequestException('Unknown area.');
    const k = kind as ImportKind;
    return this.structure.inProject(ctx, projectId, IMPORT_PERMISSION[k], async (c) => {
      const result =
        k === 'scope'
          ? await this.importScope(c, ctx, projectId, input)
          : k === 'system_details'
            ? await this.importSystemDetails(c, ctx, projectId, input)
            : k === 'deliverables'
              ? await this.importDeliverables(c, ctx, projectId, input)
              : await this.importSimple(c, ctx, projectId, k, input);
      return result;
    });
  }

  private fail(errors: string[]): never {
    throw new BadRequestException(limitErrors(errors));
  }

  private async importSimple(c: PoolClient, ctx: RequestContext, projectId: string, kind: SimpleImportKind, input: { rows: RawRows; dry_run: boolean }): Promise<ImportResult> {
    const prepared = prepareSimple(kind, input.rows);
    const errors = [...prepared.errors];
    const key = IMPORT_KEY[kind];

    // ID-Muster des Mandanten (Konfigurator)
    const settings = await this.settings.readSettings(c);
    const pattern = settings.id_patterns[key.pattern];
    const hint = settings.id_pattern_hints[key.pattern];
    // Vorhandene Schluessel, auch archivierte (bleiben reserviert)
    const existing = await c.query<{ k: string; n: number | null }>(
      `SELECT ${key.column} AS k${kind === 'waves' ? ', sequence_no AS n' : ', NULL::int AS n'} FROM ${key.table} WHERE project_id = $1`,
      [projectId],
    );
    const existingKeys = new Set(existing.rows.map((r) => r.k));
    const existingNumbers = new Set(existing.rows.map((r) => r.n).filter((n): n is number => n !== null));

    // Auswahllisten: Schluessel oder Bezeichnung eines aktiven Werts
    for (const [field, list] of Object.entries(LOOKUP_COLUMNS[kind] ?? {})) {
      const resolve = await lookupResolver(c, list);
      for (const { line, data } of prepared.rows) {
        if (data[field] === undefined || data[field] === null) continue;
        const k = resolve(String(data[field]));
        if (k) data[field] = k;
        else errors.push(`Row ${line}: ${field} "${String(data[field])}" is not a valid value of the selection list.`);
      }
    }
    // Objekte: Workstream, Prozess und Systeme ueber ihre fachlichen Schluessel (aktiv, im Projekt)
    if (kind === 'objects') {
      const keyed = async (table: string, column: string) => {
        const res = await c.query<{ id: string; k: string }>(`SELECT id, ${column} AS k FROM ${table} WHERE project_id = $1 AND archived_at IS NULL`, [projectId]);
        return new Map(res.rows.map((r) => [norm(r.k), r.id]));
      };
      const maps = {
        workstream: { map: await keyed('workstream', 'workstream_id'), column: 'workstream_id' },
        process: { map: await keyed('process', 'process_id'), column: 'process_id' },
        source_system: { map: await keyed('system', 'system_id'), column: 'source_system_id' },
        target_system: { map: await keyed('system', 'system_id'), column: 'target_system_id' },
      };
      for (const { line, data } of prepared.rows) {
        for (const ref of OBJECT_REFS) {
          if (data[ref] === undefined) continue;
          const id = maps[ref].map.get(norm(String(data[ref])));
          if (!id) errors.push(`Row ${line}: ${ref} "${String(data[ref])}" is unknown or archived.`);
          data[maps[ref].column] = id ?? null;
          delete data[ref];
        }
      }
    }
    // Workstream-Owner: E-Mail oder Name eines Projektmitglieds
    if (kind === 'workstreams') {
      const members = await c.query<{ user_id: string; email: string; display_name: string }>(
        'SELECT DISTINCT au.id AS user_id, au.email, au.display_name FROM project_member pm JOIN app_user au ON au.id = pm.user_id WHERE pm.project_id = $1',
        [projectId],
      );
      const byKey = new Map<string, string>();
      for (const m of members.rows) {
        byKey.set(norm(m.email), m.user_id);
        byKey.set(norm(m.display_name), m.user_id);
      }
      for (const { line, data } of prepared.rows) {
        if (data.owner === undefined) continue;
        const userId = byKey.get(norm(String(data.owner)));
        if (!userId) errors.push(`Row ${line}: owner "${String(data.owner)}" is not a project member (email or name).`);
        data.owner_user_id = userId ?? null;
        delete data.owner;
      }
    }

    for (const { line, data } of prepared.rows) {
      const value = String(data[key.column]);
      if (!matchesPattern(pattern, value)) errors.push(`Row ${line}: ${idPatternMessage(key.column, value, pattern, hint)}`);
      if (existingKeys.has(value)) errors.push(`Row ${line}: ${key.column} "${value}" already exists (possibly in the trash).`);
      if (kind === 'waves' && existingNumbers.has(data.sequence_no as number)) errors.push(`Row ${line}: sequence_no ${String(data.sequence_no)} is already in use.`);
    }
    if (errors.length === 0 && prepared.rows.length === 0) errors.push('No data to import found.');
    if (errors.length > 0) this.fail(errors);
    if (input.dry_run) return { rows: prepared.rows.length, created: 0, updated: 0, dry_run: true };

    for (const { data } of prepared.rows) {
      if (kind === 'waves') await this.structure.insertWave(c, ctx, projectId, data as WaveInput);
      else if (kind === 'objects') await this.structure.insertObject(c, ctx, projectId, data as ObjectInput);
      else if (kind === 'sites') await this.structure.insertSite(c, ctx, projectId, data as SiteInput);
      else if (kind === 'systems') await this.structure.insertSystem(c, ctx, projectId, data as SystemInput);
      else if (kind === 'workstreams') await this.structure.insertWorkstream(c, ctx, projectId, data as WorkstreamInput);
      else if (kind === 'processes') await this.structure.insertProcess(c, ctx, projectId, data as ProcessInput);
      else await this.structure.insertLoadCycle(c, ctx, projectId, data as LoadCycleInput);
    }
    return { rows: prepared.rows.length, created: prepared.rows.length, updated: 0, dry_run: false };
  }

  /**
   * System Details: nur anlegen. System (Kopf) ueber seinen Schluessel (aktiv), Tier ueber die Auswahlliste, SID gegen das
   * ID-Muster; SID + Client duerfen im Projekt noch nicht vorkommen (auch nicht im Papierkorb).
   */
  private async importSystemDetails(c: PoolClient, ctx: RequestContext, projectId: string, input: { rows: RawRows; dry_run: boolean }): Promise<ImportResult> {
    const prepared = prepareSystemDetails(input.rows);
    const errors = [...prepared.errors];
    const settings = await this.settings.readSettings(c);
    const pattern = settings.id_patterns.sid;
    const hint = settings.id_pattern_hints.sid;
    const systems = await c.query<{ id: string; k: string }>('SELECT id, system_id AS k FROM system WHERE project_id = $1 AND archived_at IS NULL', [projectId]);
    const systemByKey = new Map(systems.rows.map((r) => [norm(r.k), r.id]));
    const existing = await c.query<{ sid: string; client: string }>('SELECT sid, client FROM system_detail WHERE project_id = $1', [projectId]);
    const existingCombos = new Set(existing.rows.map((r) => `${r.sid}|${r.client}`));
    const resolveTier = await lookupResolver(c, 'system_tier');

    const inserts: SystemDetailInput[] = [];
    for (const { line, data } of prepared.rows) {
      const label = `Row ${line}`;
      const systemRef = systemByKey.get(norm(data.system));
      if (!systemRef) errors.push(`${label}: system "${data.system}" is unknown or archived.`);
      if (!matchesPattern(pattern, data.sid)) errors.push(`${label}: ${idPatternMessage('sid', data.sid, pattern, hint)}`);
      if (existingCombos.has(`${data.sid}|${data.client}`)) errors.push(`${label}: SID ${data.sid} with client ${data.client} already exists (possibly in the trash).`);
      let tier: string | null = null;
      if (data.tier !== undefined) {
        tier = resolveTier(data.tier) ?? null;
        if (!tier) errors.push(`${label}: tier "${data.tier}" is not a valid value of the selection list.`);
      }
      if (systemRef) inserts.push({ system_ref_id: systemRef, sid: data.sid, client: data.client, tier, description: data.description ?? null, note: data.note ?? null });
    }
    if (errors.length === 0 && prepared.rows.length === 0) errors.push('No data to import found.');
    if (errors.length > 0) this.fail(errors);
    if (input.dry_run) return { rows: prepared.rows.length, created: 0, updated: 0, dry_run: true };
    for (const row of inserts) await this.structure.insertSystemDetail(c, ctx, projectId, row);
    return { rows: prepared.rows.length, created: inserts.length, updated: 0, dry_run: false };
  }

  /**
   * Deliverables: nur anlegen. ID gegen das ID-Muster, noch nicht im Projekt (auch nicht im Papierkorb); Auswahlwerte ueber
   * Schluessel oder Bezeichnung; Parent ueber die Deliverable-ID aus der Datei (auch spaeter in der Datei oder die eigene)
   * oder ein aktives Deliverable des Projekts. Erst alle anlegen, dann die Parents setzen.
   */
  private async importDeliverables(c: PoolClient, ctx: RequestContext, projectId: string, input: { rows: RawRows; dry_run: boolean }): Promise<ImportResult> {
    const prepared = prepareDeliverables(input.rows);
    const errors = [...prepared.errors];
    const settings = await this.settings.readSettings(c);
    const pattern = settings.id_patterns.deliverable_id;
    const hint = settings.id_pattern_hints.deliverable_id;
    const existing = await c.query<{ id: string; k: string; archived: boolean }>(
      'SELECT id, deliverable_id AS k, archived_at IS NOT NULL AS archived FROM deliverable WHERE project_id = $1',
      [projectId],
    );
    const existingKeys = new Set(existing.rows.map((r) => r.k));
    const activeByKey = new Map(existing.rows.filter((r) => !r.archived).map((r) => [norm(r.k), r.id]));
    const resolvers = Object.fromEntries(
      await Promise.all(DELIVERABLE_LOOKUP_FIELDS.map(async (f) => [f, await lookupResolver(c, StructureService.DELIVERABLE_LOOKUPS[f])] as const)),
    ) as Record<(typeof DELIVERABLE_LOOKUP_FIELDS)[number], (raw: string) => string | undefined>;

    // neue IDs vorab, damit Parents auf Zeilen weiter unten in der Datei zeigen koennen
    const newIdByKey = new Map(prepared.rows.map(({ data }) => [norm(data.deliverable_id), uuidv7()]));
    const rows: { id: string; input: DeliverableInput; parent: string | null }[] = [];
    for (const { line, data } of prepared.rows) {
      const label = `Row ${line}`;
      if (!matchesPattern(pattern, data.deliverable_id)) errors.push(`${label}: ${idPatternMessage('deliverable_id', data.deliverable_id, pattern, hint)}`);
      if (existingKeys.has(data.deliverable_id)) errors.push(`${label}: deliverable_id "${data.deliverable_id}" already exists (possibly in the trash).`);
      const lookups: Partial<Record<(typeof DELIVERABLE_LOOKUP_FIELDS)[number], string>> = {};
      for (const f of DELIVERABLE_LOOKUP_FIELDS) {
        const raw = data[f];
        if (raw === undefined) continue;
        const k = resolvers[f](raw);
        if (k) lookups[f] = k;
        else errors.push(`${label}: ${f} "${raw}" is not a valid value of the selection list.`);
      }
      let parent: string | null = null;
      if (data.parent !== undefined) {
        parent = newIdByKey.get(norm(data.parent)) ?? activeByKey.get(norm(data.parent)) ?? null;
        if (!parent) errors.push(`${label}: parent "${data.parent}" is neither in the file nor an active deliverable of the project.`);
      }
      rows.push({
        id: newIdByKey.get(norm(data.deliverable_id))!,
        parent,
        input: {
          deliverable_id: data.deliverable_id,
          name: data.name,
          description: data.description ?? null,
          template: data.template ?? null,
          note: data.note ?? null,
          ...lookups,
        },
      });
    }
    if (errors.length === 0 && prepared.rows.length === 0) errors.push('No data to import found.');
    if (errors.length > 0) this.fail(errors);
    if (input.dry_run) return { rows: prepared.rows.length, created: 0, updated: 0, dry_run: true };
    for (const row of rows) await this.structure.insertDeliverable(c, ctx, projectId, row.input, row.id);
    for (const row of rows) {
      if (row.parent) await c.query('UPDATE deliverable SET parent_ref_id = $2 WHERE id = $1 AND project_id = $3', [row.id, row.parent, projectId]);
    }
    return { rows: prepared.rows.length, created: rows.length, updated: 0, dry_run: false };
  }

  private async importScope(c: PoolClient, ctx: RequestContext, projectId: string, input: { rows: RawRows; dry_run: boolean }): Promise<ImportResult> {
    const prepared = prepareScope(input.rows);
    const errors = [...prepared.errors];

    const active = async (table: string, column: string) => {
      const res = await c.query<{ id: string; k: string }>(`SELECT id, ${column} AS k FROM ${table} WHERE project_id = $1 AND archived_at IS NULL`, [projectId]);
      return new Map(res.rows.map((r) => [norm(r.k), r.id]));
    };
    const [waves, objects, sites, systems] = await Promise.all([
      active('wave', 'wave_id'),
      active('migration_object', 'object_id'),
      active('site', 'site_id'),
      active('system', 'system_id'),
    ]);
    const existingRes = await c.query<{ id: string; wave_id: string; migration_object_id: string; site_ref_id: string; source_system_id: string; archived_at: string | null }>(
      'SELECT id, wave_id, migration_object_id, site_ref_id, source_system_id, archived_at FROM migration_scope WHERE project_id = $1',
      [projectId],
    );
    const existing = new Map(existingRes.rows.map((r) => [`${r.wave_id}|${r.migration_object_id}|${r.site_ref_id}|${r.source_system_id}`, r]));

    const resolveScope = await lookupResolver(c, 'scope_value');
    for (const { line, data } of prepared.rows) {
      if (data.scope === undefined) continue;
      const k = resolveScope(data.scope);
      if (k) data.scope = k;
      else errors.push(`Row ${line}: scope "${data.scope}" is not a valid value of the selection list (e.g. yes, no, tbd).`);
    }

    const inserts: { wave: string; object: string; site: string; system: string; scope: string; volume: number | null; note: string | null }[] = [];
    const updates: { id: string; scope?: string; volume?: number; note?: string }[] = [];
    const seen = new Set<string>();

    for (const { line, data } of prepared.rows) {
      const label = `Row ${line}`;
      // Der Export der Scope-Liste zeigt die Welle als "W1 Name"; dann gilt das erste Wort als Schluessel.
      const w = waves.get(norm(data.wave)) ?? waves.get(norm(data.wave.split(/\s+/)[0] ?? ''));
      const o = objects.get(norm(data.object));
      const s = sites.get(norm(data.site));
      const y = systems.get(norm(data.source_system));
      const before = errors.length;
      if (!w) errors.push(`${label}: Wave "${data.wave}" is unknown or archived.`);
      if (!o) errors.push(`${label}: Object "${data.object}" is unknown or archived.`);
      if (!s) errors.push(`${label}: Site "${data.site}" is unknown or archived.`);
      if (!y) errors.push(`${label}: Source system "${data.source_system}" is unknown or archived.`);
      if (errors.length > before) continue;
      const combo = `${w}|${o}|${s}|${y}`;
      if (seen.has(combo)) {
        errors.push(`${label}: This combination occurs more than once in the file.`);
        continue;
      }
      seen.add(combo);
      const found = existing.get(combo);
      if (found?.archived_at) {
        errors.push(`${label}: The combination is in the trash, please restore it first.`);
      } else if (found) {
        if (data.scope !== undefined || data.volume !== undefined || data.note !== undefined) updates.push({ id: found.id, scope: data.scope, volume: data.volume, note: data.note });
      } else {
        inserts.push({ wave: w!, object: o!, site: s!, system: y!, scope: data.scope ?? 'tbd', volume: data.volume ?? null, note: data.note ?? null });
      }
    }
    if (errors.length === 0 && prepared.rows.length === 0) errors.push('No data to import found.');
    if (errors.length > 0) this.fail(errors);
    if (input.dry_run) return { rows: prepared.rows.length, created: inserts.length, updated: updates.length, dry_run: true };

    for (const r of inserts) {
      await c.query(
        `INSERT INTO migration_scope (id, tenant_id, project_id, wave_id, migration_object_id, site_ref_id, source_system_id, scope, volume, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [uuidv7(), ctx.tenantId, projectId, r.wave, r.object, r.site, r.system, r.scope, r.volume, r.note],
      );
    }
    for (const u of updates) {
      const sets: string[] = [];
      const params: unknown[] = [u.id, projectId];
      if (u.scope !== undefined) {
        params.push(u.scope);
        sets.push(`scope = $${params.length}`);
      }
      if (u.volume !== undefined) {
        params.push(u.volume);
        sets.push(`volume = $${params.length}`);
      }
      if (u.note !== undefined) {
        params.push(u.note);
        sets.push(`note = $${params.length}`);
      }
      await c.query(`UPDATE migration_scope SET ${sets.join(', ')} WHERE id = $1 AND project_id = $2`, params);
    }
    return { rows: prepared.rows.length, created: inserts.length, updated: updates.length, dry_run: false };
  }
}
