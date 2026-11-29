import { BadRequestException, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { uuidv7 } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { matchesPattern } from '../settings/settings.schemas';
import { SettingsService } from '../settings/settings.service';
import {
  IMPORT_KEY,
  IMPORT_KINDS,
  IMPORT_PERMISSION,
  type ImportKind,
  limitErrors,
  norm,
  prepareScope,
  prepareSimple,
} from './structure-import.rules';
import { StructureService } from './structure.service';
import type { ObjectInput, SiteInput, SystemInput, WaveInput } from './structure.schemas';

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
    if (!(IMPORT_KINDS as readonly string[]).includes(kind)) throw new BadRequestException('Unbekannter Bereich.');
    const k = kind as ImportKind;
    return this.structure.inProject(ctx, projectId, IMPORT_PERMISSION[k], async (c) => {
      const result = k === 'scope' ? await this.importScope(c, ctx, projectId, input) : await this.importSimple(c, ctx, projectId, k, input);
      return result;
    });
  }

  private fail(errors: string[]): never {
    throw new BadRequestException(limitErrors(errors));
  }

  private async importSimple(c: PoolClient, ctx: RequestContext, projectId: string, kind: Exclude<ImportKind, 'scope'>, input: { rows: RawRows; dry_run: boolean }): Promise<ImportResult> {
    const prepared = prepareSimple(kind, input.rows);
    const errors = [...prepared.errors];
    const key = IMPORT_KEY[kind];

    // ID-Muster des Mandanten (Konfigurator)
    const pattern = (await this.settings.readSettings(c)).id_patterns[key.pattern];
    // Vorhandene Schluessel, auch archivierte (bleiben reserviert)
    const existing = await c.query<{ k: string; n: number | null }>(
      `SELECT ${key.column} AS k${kind === 'waves' ? ', sequence_no AS n' : ', NULL::int AS n'} FROM ${key.table} WHERE project_id = $1`,
      [projectId],
    );
    const existingKeys = new Set(existing.rows.map((r) => r.k));
    const existingNumbers = new Set(existing.rows.map((r) => r.n).filter((n): n is number => n !== null));

    for (const { line, data } of prepared.rows) {
      const value = String(data[key.column]);
      if (!matchesPattern(pattern, value)) errors.push(`Zeile ${line}: ${key.column} "${value}" entspricht nicht dem erlaubten Muster ${pattern}.`);
      if (existingKeys.has(value)) errors.push(`Zeile ${line}: ${key.column} "${value}" existiert bereits (evtl. im Papierkorb).`);
      if (kind === 'waves' && existingNumbers.has(data.sequence_no as number)) errors.push(`Zeile ${line}: sequence_no ${String(data.sequence_no)} ist bereits vergeben.`);
    }
    if (errors.length === 0 && prepared.rows.length === 0) errors.push('Keine Daten zum Import gefunden.');
    if (errors.length > 0) this.fail(errors);
    if (input.dry_run) return { rows: prepared.rows.length, created: 0, updated: 0, dry_run: true };

    for (const { data } of prepared.rows) {
      if (kind === 'waves') await this.structure.insertWave(c, ctx, projectId, data as WaveInput);
      else if (kind === 'objects') await this.structure.insertObject(c, ctx, projectId, data as ObjectInput);
      else if (kind === 'sites') await this.structure.insertSite(c, ctx, projectId, data as SiteInput);
      else await this.structure.insertSystem(c, ctx, projectId, data as SystemInput);
    }
    return { rows: prepared.rows.length, created: prepared.rows.length, updated: 0, dry_run: false };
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

    const inserts: { wave: string; object: string; site: string; system: string; scope: string; volume: number | null }[] = [];
    const updates: { id: string; scope?: string; volume?: number }[] = [];
    const seen = new Set<string>();

    for (const { line, data } of prepared.rows) {
      const label = `Zeile ${line}`;
      // Der Export der Scope-Liste zeigt die Welle als "W1 Name"; dann gilt das erste Wort als Schluessel.
      const w = waves.get(norm(data.wave)) ?? waves.get(norm(data.wave.split(/\s+/)[0] ?? ''));
      const o = objects.get(norm(data.object));
      const s = sites.get(norm(data.site));
      const y = systems.get(norm(data.source_system));
      const before = errors.length;
      if (!w) errors.push(`${label}: Welle "${data.wave}" ist unbekannt oder archiviert.`);
      if (!o) errors.push(`${label}: Objekt "${data.object}" ist unbekannt oder archiviert.`);
      if (!s) errors.push(`${label}: Standort "${data.site}" ist unbekannt oder archiviert.`);
      if (!y) errors.push(`${label}: Quellsystem "${data.source_system}" ist unbekannt oder archiviert.`);
      if (errors.length > before) continue;
      const combo = `${w}|${o}|${s}|${y}`;
      if (seen.has(combo)) {
        errors.push(`${label}: Diese Kombination kommt in der Datei mehrfach vor.`);
        continue;
      }
      seen.add(combo);
      const found = existing.get(combo);
      if (found?.archived_at) {
        errors.push(`${label}: Die Kombination liegt im Papierkorb, bitte zuerst wiederherstellen.`);
      } else if (found) {
        if (data.scope !== undefined || data.volume !== undefined) updates.push({ id: found.id, scope: data.scope, volume: data.volume });
      } else {
        inserts.push({ wave: w!, object: o!, site: s!, system: y!, scope: data.scope ?? 'tbd', volume: data.volume ?? null });
      }
    }
    if (errors.length === 0 && prepared.rows.length === 0) errors.push('Keine Daten zum Import gefunden.');
    if (errors.length > 0) this.fail(errors);
    if (input.dry_run) return { rows: prepared.rows.length, created: inserts.length, updated: updates.length, dry_run: true };

    for (const r of inserts) {
      await c.query(
        `INSERT INTO migration_scope (id, tenant_id, project_id, wave_id, migration_object_id, site_ref_id, source_system_id, scope, volume)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [uuidv7(), ctx.tenantId, projectId, r.wave, r.object, r.site, r.system, r.scope, r.volume],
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
      await c.query(`UPDATE migration_scope SET ${sets.join(', ')} WHERE id = $1 AND project_id = $2`, params);
    }
    return { rows: prepared.rows.length, created: inserts.length, updated: updates.length, dry_run: false };
  }
}
