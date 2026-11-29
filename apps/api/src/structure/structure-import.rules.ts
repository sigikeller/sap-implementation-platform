import { z } from 'zod';
import { objectSchema, siteSchema, systemSchema, waveSchema } from './structure.schemas';

/** Listen, die per CSV/XLSX/Zwischenablage importiert werden koennen. */
export const IMPORT_KINDS = ['waves', 'objects', 'sites', 'systems', 'scope'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const MAX_IMPORT_ROWS = 5000;

export const importBodySchema = z.object({
  rows: z.array(z.record(z.string(), z.string().nullish())).min(1, 'Keine Daten zum Import gefunden.').max(MAX_IMPORT_ROWS, `Höchstens ${MAX_IMPORT_ROWS} Zeilen auf einmal.`),
  dry_run: z.boolean().default(false),
});

export const IMPORT_PERMISSION = {
  waves: 'waves.write',
  objects: 'objects.write',
  sites: 'sites.write',
  systems: 'systems.write',
  scope: 'scope.write',
} as const satisfies Record<ImportKind, string>;

export const norm = (s: string) => s.trim().toLowerCase();

/** Datum aus ISO, TT.MM.JJJJ oder einer Excel-Seriennummer (XLSX liefert Datumszellen als Zahl). Sonst undefined. */
export function normalizeDate(raw: string): string | undefined {
  const v = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v);
  if (de) return `${de[3]}-${de[2]!.padStart(2, '0')}-${de[1]!.padStart(2, '0')}`;
  if (/^\d{5}(\.\d+)?$/.test(v)) {
    const days = Math.floor(Number(v));
    if (days >= 20000 && days <= 80000) return new Date(Date.UTC(1899, 11, 30) + days * 86_400_000).toISOString().slice(0, 10);
  }
  return undefined;
}

const aliases = (map: Record<string, string[]>) => {
  const out = new Map<string, string>();
  for (const [value, names] of Object.entries(map)) for (const n of [value, ...names]) out.set(norm(n), value);
  return out;
};

const UNIT_LEVELS = aliases({ site: ['standort'], country: ['land'] });
const SYSTEM_TYPES = aliases({ source: ['quelle', 'quellsystem'], target: ['ziel', 'zielsystem'], staging: [], other: ['sonstige', 'sonstiges'] });
const SCOPE_VALUES = aliases({ yes: ['ja', 'j', 'y', 'true', '1'], no: ['nein', 'n', 'false', '0'], tbd: ['offen', 'unklar', 'tbc'] });

/** Spalten je Liste (technische Namen der API); alles andere wird als unbekannte Spalte gemeldet. */
export const IMPORT_COLUMNS: Record<ImportKind, readonly string[]> = {
  waves: ['wave_id', 'sequence_no', 'name', 'scope_description', 'planned_golive', 'actual_golive'],
  objects: ['object_id', 'object_name', 'object_description'],
  sites: ['site_id', 'site_name', 'country_code', 'unit_level'],
  systems: ['system_id', 'system_name', 'system_type'],
  scope: ['wave', 'object', 'site', 'source_system', 'scope', 'volume'],
};

/** Fachlicher Schluessel je Liste (muss je Projekt eindeutig sein) und die Tabelle dazu. */
export const IMPORT_KEY = {
  waves: { column: 'wave_id', table: 'wave', pattern: 'wave_id' },
  objects: { column: 'object_id', table: 'migration_object', pattern: 'object_id' },
  sites: { column: 'site_id', table: 'site', pattern: 'site_id' },
  systems: { column: 'system_id', table: 'system', pattern: 'system_id' },
} as const;

const SCHEMAS = { waves: waveSchema, objects: objectSchema, sites: siteSchema, systems: systemSchema } as const;
const DATE_COLUMNS = ['planned_golive', 'actual_golive'];

export interface PreparedRows<T> {
  /** Zeilennummer (ab 1, ohne Kopfzeile) und der geprueften Datensatz */
  rows: { line: number; data: T }[];
  errors: string[];
}

/** Zeilen als Objekte: Schluessel normalisiert, Werte getrimmt, leere Zellen weggelassen; ganz leere Zeilen entfallen. */
export function cleanRows(rows: Record<string, string | null | undefined>[], allowed: readonly string[]) {
  const unknown = new Set<string>();
  const out: { line: number; values: Record<string, string> }[] = [];
  rows.forEach((raw, index) => {
    const values: Record<string, string> = {};
    for (const [rawKey, rawValue] of Object.entries(raw)) {
      const value = (rawValue ?? '').trim();
      if (value === '') continue;
      const key = norm(rawKey);
      if (!allowed.includes(key)) {
        unknown.add(rawKey);
        continue;
      }
      values[key] = value;
    }
    if (Object.keys(values).length > 0) out.push({ line: index + 1, values });
  });
  return { rows: out, unknown: [...unknown] };
}

/**
 * Wellen, Objekte, Standorte und Systeme pruefen: Spalten, Datumsformate, Auswahlwerte (Schluessel oder Bezeichnung),
 * Schema der Anlage und Doppelte im Import selbst. Datenbankabhaengiges (vorhandene Schluessel, ID-Muster) macht der Dienst.
 */
export function prepareSimple(kind: Exclude<ImportKind, 'scope'>, rows: Record<string, string | null | undefined>[]): PreparedRows<Record<string, unknown>> {
  const errors: string[] = [];
  const cleaned = cleanRows(rows, IMPORT_COLUMNS[kind]);
  if (cleaned.unknown.length > 0) errors.push(`Unbekannte Spalten: ${cleaned.unknown.join(', ')}`);
  const keyColumn = IMPORT_KEY[kind].column;
  const seenKeys = new Set<string>();
  const seenNumbers = new Set<string>();
  const prepared: PreparedRows<Record<string, unknown>>['rows'] = [];

  for (const { line, values } of cleaned.rows) {
    const label = `Zeile ${line}`;
    const input: Record<string, unknown> = { ...values };
    let ok = true;
    for (const col of DATE_COLUMNS) {
      if (kind !== 'waves' || values[col] === undefined) continue;
      const iso = normalizeDate(values[col]!);
      if (!iso) {
        errors.push(`${label}: ${col} "${values[col]}" ist kein Datum (JJJJ-MM-TT oder TT.MM.JJJJ).`);
        ok = false;
      } else input[col] = iso;
    }
    if (kind === 'sites' && values.unit_level !== undefined) {
      const level = UNIT_LEVELS.get(norm(values.unit_level));
      if (!level) {
        errors.push(`${label}: unit_level "${values.unit_level}" ist unbekannt (Standort oder Land).`);
        ok = false;
      } else input.unit_level = level;
    }
    if (kind === 'systems' && values.system_type !== undefined) {
      const type = SYSTEM_TYPES.get(norm(values.system_type));
      if (!type) {
        errors.push(`${label}: system_type "${values.system_type}" ist unbekannt (Quelle, Ziel, Staging, Sonstige).`);
        ok = false;
      } else input.system_type = type;
    }
    if (!ok) continue;
    const parsed = SCHEMAS[kind].safeParse(input);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errors.push(`${label}: ${issue.path.join('.') || 'Eingabe'}: ${issue.message}`);
      continue;
    }
    const data = parsed.data as Record<string, unknown>;
    const key = String(data[keyColumn]);
    if (seenKeys.has(key)) errors.push(`${label}: ${keyColumn} "${key}" kommt in der Datei mehrfach vor.`);
    seenKeys.add(key);
    if (kind === 'waves') {
      const no = String(data.sequence_no);
      if (seenNumbers.has(no)) errors.push(`${label}: sequence_no ${no} kommt in der Datei mehrfach vor.`);
      seenNumbers.add(no);
    }
    prepared.push({ line, data });
  }
  return { rows: prepared, errors };
}

export interface ScopeImportRow {
  wave: string;
  object: string;
  site: string;
  source_system: string;
  scope?: 'yes' | 'no' | 'tbd';
  volume?: number;
}

/** Scope-Zeilen pruefen (Pflichtschluessel, Scope-Wert, Menge); das Aufloesen der Schluessel macht der Dienst. */
export function prepareScope(rows: Record<string, string | null | undefined>[]): PreparedRows<ScopeImportRow> {
  const errors: string[] = [];
  const cleaned = cleanRows(rows, IMPORT_COLUMNS.scope);
  if (cleaned.unknown.length > 0) errors.push(`Unbekannte Spalten: ${cleaned.unknown.join(', ')}`);
  const prepared: PreparedRows<ScopeImportRow>['rows'] = [];
  for (const { line, values } of cleaned.rows) {
    const label = `Zeile ${line}`;
    const missing = ['wave', 'object', 'site', 'source_system'].filter((k) => values[k] === undefined);
    if (missing.length > 0) {
      errors.push(`${label}: ${missing.join(', ')} fehlt.`);
      continue;
    }
    const data: ScopeImportRow = { wave: values.wave!, object: values.object!, site: values.site!, source_system: values.source_system! };
    let ok = true;
    if (values.scope !== undefined) {
      const scope = SCOPE_VALUES.get(norm(values.scope));
      if (!scope) {
        errors.push(`${label}: scope "${values.scope}" ist unbekannt (yes, no, tbd bzw. ja, nein, offen).`);
        ok = false;
      } else data.scope = scope as ScopeImportRow['scope'];
    }
    if (values.volume !== undefined) {
      const cleanedNumber = values.volume.replace(/['’\s]/g, '');
      const n = /^\d+(\.0+)?$/.test(cleanedNumber) ? Number(cleanedNumber) : NaN;
      if (!Number.isSafeInteger(n)) {
        errors.push(`${label}: volume "${values.volume}" ist keine ganze Zahl ab 0.`);
        ok = false;
      } else data.volume = n;
    }
    if (ok) prepared.push({ line, data });
  }
  return { rows: prepared, errors };
}

/** Fehlerliste fuer die Antwort: hoechstens 25 Meldungen. */
export function limitErrors(errors: string[], max = 25): string[] {
  if (errors.length <= max) return errors;
  return [...errors.slice(0, max), `… und ${errors.length - max} weitere Fehler.`];
}
