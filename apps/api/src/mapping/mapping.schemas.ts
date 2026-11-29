import { z } from 'zod';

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
};
export const SHEET_COLUMNS = Object.keys(sheetFields);

export const sheetCreateSchema = z.object({ migration_object_id: z.string().uuid(), ...sheetFields });
export const sheetPatchSchema = z.object(sheetFields).refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Mindestens ein Feld angeben.' });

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
};
export const LINE_COLUMNS = Object.keys(lineFields);

export const lineCreateSchema = z.object(lineFields);
export const linePatchSchema = z.object(lineFields).refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Mindestens ein Feld angeben.' });

export type SheetCreate = z.infer<typeof sheetCreateSchema>;
export type SheetPatch = z.infer<typeof sheetPatchSchema>;
export type LineInput = z.infer<typeof lineCreateSchema>;
