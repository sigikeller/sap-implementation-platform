import { z } from 'zod';
import { MAX_NOTE_LENGTH } from '../common/note';
import { deliverableSchema, loadCycleSchema, objectSchema, processSchema, siteSchema, systemDetailSchema, systemSchema, waveSchema, workstreamSchema } from './structure.schemas';

/** Listen, die per CSV/XLSX/Zwischenablage importiert werden koennen. */
export const IMPORT_KINDS = ['waves', 'objects', 'sites', 'systems', 'system_details', 'scope', 'workstreams', 'processes', 'load_cycles', 'deliverables'] as const;
/** Listen mit einem einzelnen fachlichen Schluessel (allgemeiner Importweg) */
export type SimpleImportKind = Exclude<ImportKind, 'scope' | 'system_details' | 'deliverables'>;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const MAX_IMPORT_ROWS = 5000;

/** Verweise des Migrationsobjekts im Import (fachlicher Schluessel -> Spalte mit UUID) */
export const OBJECT_REFS = ['workstream', 'process', 'source_system', 'target_system'] as const;

export const importBodySchema = z.object({
  rows: z.array(z.record(z.string(), z.string().nullish())).min(1, 'No data to import found.').max(MAX_IMPORT_ROWS, `At most ${MAX_IMPORT_ROWS} rows at a time.`),
  dry_run: z.boolean().default(false),
});

export const IMPORT_PERMISSION = {
  waves: 'waves.write',
  objects: 'objects.write',
  sites: 'sites.write',
  systems: 'systems.write',
  system_details: 'systems.write',
  scope: 'scope.write',
  workstreams: 'workstreams.write',
  processes: 'processes.write',
  load_cycles: 'load_cycles.write',
  deliverables: 'deliverables.write',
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

/**
 * Synonyme fuer die Standardwerte der Auswahllisten (deutsch/englisch). Unbekannte Werte werden unveraendert weitergegeben;
 * der Dienst prueft sie gegen die aktiven Werte der Auswahlliste (Schluessel oder Bezeichnung), damit auch neu angelegte Werte gehen.
 */
const UNIT_LEVELS = aliases({ site: ['standort'], country: ['land'] });
const SYSTEM_TYPES = aliases({ source: ['quelle', 'quellsystem'], target: ['ziel', 'zielsystem'], staging: [], other: ['sonstige', 'sonstiges'] });
const SCOPE_VALUES = aliases({ yes: ['ja', 'j', 'y', 'true', '1'], no: ['nein', 'n', 'false', '0'], tbd: ['offen', 'unklar', 'tbc'] });
const synonym = (map: Map<string, string>, raw: string) => map.get(norm(raw)) ?? raw.trim();

/** Spalten je Liste (technische Namen der API); alles andere wird als unbekannte Spalte gemeldet. */
export const IMPORT_COLUMNS: Record<ImportKind, readonly string[]> = {
  waves: ['wave_id', 'sequence_no', 'name', 'scope_description', 'planned_golive', 'actual_golive'],
  /** workstream, process, source_system, target_system: fachliche Schluessel (werden im Dienst aufgeloest) */
  objects: ['object_id', 'object_name', 'object_description', 'approach', 'complexity', 'workstream', 'process', 'source_system', 'target_system', 'note'],
  sites: ['site_id', 'site_name', 'country_code', 'unit_level', 'note'],
  systems: ['system_id', 'system_name', 'system_type'],
  /** system: Schluessel des Systems (Kopf), z. B. S4H; sid + client je Projekt eindeutig */
  system_details: ['system', 'sid', 'client', 'tier', 'description', 'note'],
  scope: ['wave', 'object', 'site', 'source_system', 'scope', 'volume', 'note'],
  /** owner: E-Mail oder Name eines Projektmitglieds */
  workstreams: ['workstream_id', 'workstream_name', 'owner'],
  processes: ['process_id', 'process_name'],
  load_cycles: ['load_cycle_id', 'name', 'description', 'sort_order', 'goal', 'cycle_type', 'planned_start', 'planned_end'],
  /** parent: Deliverable-ID des Parents (in der Datei oder im Projekt; auch die eigene) */
  deliverables: ['area', 'deliverable_id', 'name', 'description', 'document_type', 'store_location', 'parent', 'template', 'formality', 'note'],
};

/** Fachlicher Schluessel je Liste (muss je Projekt eindeutig sein) und die Tabelle dazu. */
export const IMPORT_KEY = {
  waves: { column: 'wave_id', table: 'wave', pattern: 'wave_id' },
  objects: { column: 'object_id', table: 'migration_object', pattern: 'object_id' },
  sites: { column: 'site_id', table: 'site', pattern: 'site_id' },
  systems: { column: 'system_id', table: 'system', pattern: 'system_id' },
  workstreams: { column: 'workstream_id', table: 'workstream', pattern: 'workstream_id' },
  processes: { column: 'process_id', table: 'process', pattern: 'process_id' },
  load_cycles: { column: 'load_cycle_id', table: 'load_cycle', pattern: 'load_cycle_id' },
} as const;

const SCHEMAS = {
  waves: waveSchema,
  objects: objectSchema,
  sites: siteSchema,
  systems: systemSchema,
  workstreams: workstreamSchema.omit({ owner_user_id: true }),
  processes: processSchema,
  load_cycles: loadCycleSchema,
} as const;
const DATE_COLUMNS: Partial<Record<ImportKind, string[]>> = { waves: ['planned_golive', 'actual_golive'], load_cycles: ['planned_start', 'planned_end'] };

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
export function prepareSimple(kind: SimpleImportKind, rows: Record<string, string | null | undefined>[]): PreparedRows<Record<string, unknown>> {
  const errors: string[] = [];
  const cleaned = cleanRows(rows, IMPORT_COLUMNS[kind]);
  if (cleaned.unknown.length > 0) errors.push(`Unknown columns: ${cleaned.unknown.join(', ')}`);
  const keyColumn = IMPORT_KEY[kind].column;
  const seenKeys = new Set<string>();
  const seenNumbers = new Set<string>();
  const prepared: PreparedRows<Record<string, unknown>>['rows'] = [];

  for (const { line, values } of cleaned.rows) {
    const label = `Row ${line}`;
    const input: Record<string, unknown> = { ...values };
    let ok = true;
    for (const col of DATE_COLUMNS[kind] ?? []) {
      if (values[col] === undefined) continue;
      const iso = normalizeDate(values[col]!);
      if (!iso) {
        errors.push(`${label}: ${col} "${values[col]}" is not a date (YYYY-MM-DD or DD.MM.YYYY).`);
        ok = false;
      } else input[col] = iso;
    }
    if (kind === 'sites' && values.unit_level !== undefined) input.unit_level = synonym(UNIT_LEVELS, values.unit_level);
    if (kind === 'systems' && values.system_type !== undefined) input.system_type = synonym(SYSTEM_TYPES, values.system_type);
    if (!ok) continue;
    const parsed = SCHEMAS[kind].safeParse(input);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errors.push(`${label}: ${issue.path.join('.') || 'input'}: ${issue.message}`);
      continue;
    }
    const data = parsed.data as Record<string, unknown>;
    // Owner wird vom Dienst ueber die Projektmitglieder aufgeloest
    if (kind === 'workstreams' && values.owner !== undefined) data.owner = values.owner;
    if (kind === 'objects') for (const ref of OBJECT_REFS) if (values[ref] !== undefined) data[ref] = values[ref];
    const key = String(data[keyColumn]);
    if (seenKeys.has(key)) errors.push(`${label}: ${keyColumn} "${key}" occurs more than once in the file.`);
    seenKeys.add(key);
    if (kind === 'waves') {
      const no = String(data.sequence_no);
      if (seenNumbers.has(no)) errors.push(`${label}: sequence_no ${no} occurs more than once in the file.`);
      seenNumbers.add(no);
    }
    prepared.push({ line, data });
  }
  return { rows: prepared, errors };
}

export interface SystemDetailImportRow {
  /** Schluessel des Systems (Kopf); der Dienst loest ihn auf */
  system: string;
  sid: string;
  client: string;
  /** Schluessel oder Bezeichnung der Auswahlliste system_tier (Pruefung im Dienst) */
  tier?: string;
  description?: string;
  note?: string;
}

const systemDetailRowSchema = systemDetailSchema.omit({ system_ref_id: true });

/** System Details pruefen: System, SID und Client Pflicht, Client dreistellig, SID + Client nur einmal in der Datei. */
export function prepareSystemDetails(rows: Record<string, string | null | undefined>[]): PreparedRows<SystemDetailImportRow> {
  const errors: string[] = [];
  const cleaned = cleanRows(rows, IMPORT_COLUMNS.system_details);
  if (cleaned.unknown.length > 0) errors.push(`Unknown columns: ${cleaned.unknown.join(', ')}`);
  const seen = new Set<string>();
  const prepared: PreparedRows<SystemDetailImportRow>['rows'] = [];
  for (const { line, values } of cleaned.rows) {
    const label = `Row ${line}`;
    const missing = ['system', 'sid', 'client'].filter((k) => values[k] === undefined);
    if (missing.length > 0) {
      errors.push(`${label}: ${missing.join(', ')} missing.`);
      continue;
    }
    const parsed = systemDetailRowSchema.safeParse({ sid: values.sid, client: values.client, description: values.description, note: values.note });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errors.push(`${label}: ${issue.path.join('.') || 'input'}: ${issue.message}`);
      continue;
    }
    const combo = `${parsed.data.sid}|${parsed.data.client}`;
    if (seen.has(combo)) {
      errors.push(`${label}: SID ${parsed.data.sid} with client ${parsed.data.client} occurs more than once in the file.`);
      continue;
    }
    seen.add(combo);
    const data: SystemDetailImportRow = { system: values.system!, sid: parsed.data.sid, client: parsed.data.client };
    if (values.tier !== undefined) data.tier = values.tier;
    if (parsed.data.description) data.description = parsed.data.description;
    if (parsed.data.note) data.note = parsed.data.note;
    prepared.push({ line, data });
  }
  return { rows: prepared, errors };
}

export interface DeliverableImportRow {
  deliverable_id: string;
  name: string;
  description?: string;
  /** Schluessel oder Bezeichnung der Auswahllisten (Pruefung im Dienst) */
  area?: string;
  document_type?: string;
  store_location?: string;
  formality?: string;
  /** Deliverable-ID des Parents (Aufloesung im Dienst) */
  parent?: string;
  template?: string;
  note?: string;
}

/** Auswahlfelder der Deliverables (Spalte = Feld) */
export const DELIVERABLE_LOOKUP_FIELDS = ['area', 'document_type', 'store_location', 'formality'] as const;

const deliverableRowSchema = deliverableSchema.omit({ parent_ref_id: true, area: true, document_type: true, store_location: true, formality: true });

/** Deliverables pruefen: ID und Name Pflicht, Laengen, ID nur einmal in der Datei; Auswahlwerte und Parent prueft der Dienst. */
export function prepareDeliverables(rows: Record<string, string | null | undefined>[]): PreparedRows<DeliverableImportRow> {
  const errors: string[] = [];
  const cleaned = cleanRows(rows, IMPORT_COLUMNS.deliverables);
  if (cleaned.unknown.length > 0) errors.push(`Unknown columns: ${cleaned.unknown.join(', ')}`);
  const seen = new Set<string>();
  const prepared: PreparedRows<DeliverableImportRow>['rows'] = [];
  for (const { line, values } of cleaned.rows) {
    const label = `Row ${line}`;
    const missing = ['deliverable_id', 'name'].filter((k) => values[k] === undefined);
    if (missing.length > 0) {
      errors.push(`${label}: ${missing.join(', ')} missing.`);
      continue;
    }
    const parsed = deliverableRowSchema.safeParse({
      deliverable_id: values.deliverable_id,
      name: values.name,
      description: values.description,
      template: values.template,
      note: values.note,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errors.push(`${label}: ${issue.path.join('.') || 'input'}: ${issue.message}`);
      continue;
    }
    const key = parsed.data.deliverable_id;
    if (seen.has(key)) {
      errors.push(`${label}: deliverable_id "${key}" occurs more than once in the file.`);
      continue;
    }
    seen.add(key);
    const data: DeliverableImportRow = { deliverable_id: key, name: parsed.data.name };
    if (parsed.data.description) data.description = parsed.data.description;
    if (parsed.data.template) data.template = parsed.data.template;
    if (parsed.data.note) data.note = parsed.data.note;
    for (const f of DELIVERABLE_LOOKUP_FIELDS) if (values[f] !== undefined) data[f] = values[f];
    if (values.parent !== undefined) data.parent = values.parent;
    prepared.push({ line, data });
  }
  return { rows: prepared, errors };
}

export interface ScopeImportRow {
  wave: string;
  object: string;
  site: string;
  source_system: string;
  /** Schluessel der Auswahlliste scope_value (Synonyme aufgeloest; Pruefung im Dienst) */
  scope?: string;
  volume?: number;
  note?: string;
}

/** Scope-Zeilen pruefen (Pflichtschluessel, Scope-Wert, Menge); das Aufloesen der Schluessel macht der Dienst. */
export function prepareScope(rows: Record<string, string | null | undefined>[]): PreparedRows<ScopeImportRow> {
  const errors: string[] = [];
  const cleaned = cleanRows(rows, IMPORT_COLUMNS.scope);
  if (cleaned.unknown.length > 0) errors.push(`Unknown columns: ${cleaned.unknown.join(', ')}`);
  const prepared: PreparedRows<ScopeImportRow>['rows'] = [];
  for (const { line, values } of cleaned.rows) {
    const label = `Row ${line}`;
    const missing = ['wave', 'object', 'site', 'source_system'].filter((k) => values[k] === undefined);
    if (missing.length > 0) {
      errors.push(`${label}: ${missing.join(', ')} missing.`);
      continue;
    }
    const data: ScopeImportRow = { wave: values.wave!, object: values.object!, site: values.site!, source_system: values.source_system! };
    let ok = true;
    if (values.scope !== undefined) data.scope = synonym(SCOPE_VALUES, values.scope);
    if (values.note !== undefined) {
      if (values.note.length > MAX_NOTE_LENGTH) {
        errors.push(`${label}: note is longer than ${MAX_NOTE_LENGTH} characters.`);
        ok = false;
      } else data.note = values.note;
    }
    if (values.volume !== undefined) {
      const cleanedNumber = values.volume.replace(/['’\s]/g, '');
      const n = /^\d+(\.0+)?$/.test(cleanedNumber) ? Number(cleanedNumber) : NaN;
      if (!Number.isSafeInteger(n)) {
        errors.push(`${label}: volume "${values.volume}" is not a whole number >= 0.`);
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
  return [...errors.slice(0, max), `… and ${errors.length - max} more errors.`];
}
