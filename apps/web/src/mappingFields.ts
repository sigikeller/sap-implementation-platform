/** Felder einer Mapping-Zeile bzw. eines Mapping-Kopfes fuer das Detail-Fenster (Reihenfolge und Abschnitte). */
export type FieldKind = 'text' | 'area' | 'int' | 'site' | 'system' | 'lookup' | 'bool';
export interface FieldDef {
  name: string;
  kind: FieldKind;
  /** lookup_value.list_key bei kind = 'lookup' */
  list?: string;
}
export interface Section {
  key: 'general' | 'source' | 'transformation' | 'target' | 'other';
  fields: FieldDef[];
}

export const LINE_SECTIONS: Section[] = [
  {
    key: 'general',
    fields: [
      { name: 'target_section', kind: 'text' },
      { name: 'site_ref_id', kind: 'site' },
    ],
  },
  {
    key: 'source',
    fields: [
      { name: 'source_system_id', kind: 'system' },
      { name: 'source_table', kind: 'text' },
      { name: 'source_field', kind: 'text' },
      { name: 'source_field_name', kind: 'text' },
      { name: 'source_data_type', kind: 'text' },
      { name: 'source_field_length', kind: 'int' },
      { name: 'source_field_decimals', kind: 'int' },
      { name: 'source_sample', kind: 'text' },
      { name: 'extraction_rule', kind: 'area' },
    ],
  },
  {
    key: 'transformation',
    fields: [
      { name: 'transformation_type_id', kind: 'lookup', list: 'transformation_type' },
      { name: 'mapping_rule_id', kind: 'lookup', list: 'mapping_rule' },
      { name: 'transformation_logic', kind: 'area' },
      { name: 'validation_rule', kind: 'area' },
    ],
  },
  {
    key: 'target',
    fields: [
      { name: 'target_system_id', kind: 'system' },
      { name: 'target_table', kind: 'text' },
      { name: 'target_field', kind: 'text' },
      { name: 'target_field_name', kind: 'text' },
      { name: 'target_data_type', kind: 'text' },
      { name: 'target_field_length', kind: 'int' },
      { name: 'target_field_decimals', kind: 'int' },
      { name: 'field_usage_id', kind: 'lookup', list: 'field_usage' },
      { name: 'business_required', kind: 'bool' },
      { name: 'organization_level', kind: 'text' },
      { name: 'data_classification_id', kind: 'lookup', list: 'data_classification' },
      { name: 'sample_value', kind: 'text' },
      { name: 'technical_table', kind: 'text' },
      { name: 'technical_field', kind: 'text' },
    ],
  },
  {
    key: 'other',
    fields: [
      { name: 'assumption', kind: 'area' },
      { name: 'dependency', kind: 'area' },
    ],
  },
];

export const SHEET_FIELDS: FieldDef[] = [
  { name: 'title', kind: 'text' },
  { name: 'ricefw_id', kind: 'text' },
  { name: 'tcode', kind: 'text' },
  { name: 'fiori_app', kind: 'text' },
  { name: 'interface_type_id', kind: 'lookup', list: 'interface_type' },
  { name: 'protocol_id', kind: 'lookup', list: 'protocol' },
  { name: 'pattern_id', kind: 'lookup', list: 'pattern' },
  { name: 'service_name', kind: 'text' },
  { name: 'url', kind: 'text' },
  { name: 'idoc_name', kind: 'text' },
  { name: 'message_type', kind: 'text' },
];

/** Roh-Werte aus dem Formular (alles Text) in die Werte fuer die API umwandeln; leer = null (Feld leeren). */
export function toApiValue(kind: FieldKind, raw: string): string | number | boolean | null {
  if (raw === '') return null;
  if (kind === 'int') return Number(raw);
  if (kind === 'bool') return raw === 'true';
  return raw;
}
