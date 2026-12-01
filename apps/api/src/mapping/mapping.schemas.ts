import { z } from 'zod';
import { noteField } from '../common/note';

/** Optionaler Text: wird getrimmt, leer = null (leert das Feld), nicht gesendet = unveraendert. */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullish();
const uuid = z.string().uuid().nullish();
const int = z.coerce.number().int().min(0).max(100000).nullish();

/** Auswahllisten (lookup_value.list_key) je Feld, das auf lookup_value zeigt. */
export const LOOKUP_FIELDS = {
  interface_type_id: 'interface_type',
  protocol_id: 'protocol',
  pattern_id: 'pattern',
  transformation_type_id: 'transformation_type',
  mapping_rule_id: 'mapping_rule',
  field_usage_id: 'field_usage',
  data_classification_id: 'data_classification',
} as const;
export const LOOKUP_LISTS = Object.values(LOOKUP_FIELDS);

const sheetFields = {
  interface_type_id: uuid,
  protocol_id: uuid,
  pattern_id: uuid,
  ricefw_id: text(20),
  title: text(200),
  tcode: text(20),
  fiori_app: text(20),
  service_name: text(200),
  url: text(500),
  idoc_name: text(100),
  message_type: text(100),
  note: noteField,
};
export const SHEET_COLUMNS = Object.keys(sheetFields);

export const sheetCreateSchema = z.object({ migration_object_id: z.string().uuid(), ...sheetFields });
export const sheetPatchSchema = z.object(sheetFields).refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Specify at least one field.' });

const lineFields = {
  site_ref_id: uuid,
  target_section: text(100),
  source_system_id: uuid,
  source_table: text(100),
  source_field: text(100),
  source_field_name: text(200),
  source_data_type: text(50),
  source_field_length: int,
  source_field_decimals: int,
  extraction_rule: text(2000),
  source_sample: text(500),
  transformation_type_id: uuid,
  transformation_logic: text(4000),
  mapping_rule_id: uuid,
  validation_rule: text(2000),
  target_system_id: uuid,
  target_table: text(100),
  target_field: text(100),
  target_field_name: text(200),
  target_data_type: text(50),
  target_field_length: int,
  target_field_decimals: int,
  field_usage_id: uuid,
  business_required: z.boolean().nullish(),
  organization_level: text(100),
  data_classification_id: uuid,
  sample_value: text(500),
  technical_table: text(100),
  technical_field: text(100),
  assumption: text(2000),
  dependency: text(2000),
  note: noteField,
};
export const LINE_COLUMNS = Object.keys(lineFields);

export const lineCreateSchema = z.object(lineFields);
export const linePatchSchema = z.object(lineFields).refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Specify at least one field.' });

/** Massenimport (CSV/XLSX/Einfuegen): je Zeile Spaltenname -> Text. Aufloesung von Schluesseln erfolgt im Service. */
export const MAX_IMPORT_ROWS = 2000;
export const lineImportSchema = z.object({
  rows: z.array(z.record(z.string().max(64), z.string().max(4000).nullish())).min(1, 'No rows to import.').max(MAX_IMPORT_ROWS, `At most ${MAX_IMPORT_ROWS} rows at a time.`),
  dry_run: z.boolean().default(false),
});

/** Import-Spalten, die einen Schluessel statt einer ID tragen: Spalte -> (Zielfeld, Art). */
export const IMPORT_REFERENCE_COLUMNS: Record<string, { field: string; kind: 'site' | 'system' | 'lookup'; list?: string }> = {
  site: { field: 'site_ref_id', kind: 'site' },
  source_system: { field: 'source_system_id', kind: 'system' },
  target_system: { field: 'target_system_id', kind: 'system' },
  transformation_type: { field: 'transformation_type_id', kind: 'lookup', list: 'transformation_type' },
  mapping_rule: { field: 'mapping_rule_id', kind: 'lookup', list: 'mapping_rule' },
  field_usage: { field: 'field_usage_id', kind: 'lookup', list: 'field_usage' },
  data_classification: { field: 'data_classification_id', kind: 'lookup', list: 'data_classification' },
};

/** Wahrheitswert aus Text (ja/nein, yes/no, true/false, 1/0, x); leer = nicht gesetzt, sonst undefined bei Fehler. */
export function parseBool(raw: string): boolean | null | undefined {
  const v = raw.trim().toLowerCase();
  if (v === '') return null;
  if (['ja', 'j', 'yes', 'y', 'true', 'wahr', '1', 'x'].includes(v)) return true;
  if (['nein', 'n', 'no', 'false', 'falsch', '0'].includes(v)) return false;
  return undefined;
}

export type SheetCreate = z.infer<typeof sheetCreateSchema>;
export type SheetPatch = z.infer<typeof sheetPatchSchema>;
export type LineInput = z.infer<typeof lineCreateSchema>;
