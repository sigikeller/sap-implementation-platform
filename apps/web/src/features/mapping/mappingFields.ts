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
      { name: 'note', kind: 'area' },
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
  { name: 'note', kind: 'area' },
];

/** Roh-Werte aus dem Formular (alles Text) in die Werte fuer die API umwandeln; leer = null (Feld leeren). */
export function toApiValue(kind: FieldKind, raw: string): string | number | boolean | null {
  if (raw === '') return null;
  if (kind === 'int') return Number(raw);
  if (kind === 'bool') return raw === 'true';
  return raw;
}

/** Alle Felder einer Mapping-Zeile in Anzeigereihenfolge (Spalten der Liste = Felder der Tabelle mapping_line). */
export const LINE_FIELDS: FieldDef[] = LINE_SECTIONS.flatMap((s) => s.fields);

/**
 * Farben der Abschnitte im Tabellenkopf der Mapping-Zeilen (SAP-Theme-Variablen mit Standardwerten):
 * Source blau, Transformation orange, Target gruen, Other grau; Allgemein ohne Gruppe.
 */
export const SECTION_COLORS: Partial<Record<Section['key'], { background: string; accent: string }>> = {
  source: { background: 'var(--sapInformationBackground, #e8f3ff)', accent: 'var(--sapInformativeElementColor, #0070f2)' },
  transformation: { background: 'var(--sapWarningBackground, #fff8d6)', accent: 'var(--sapCriticalElementColor, #e76500)' },
  target: { background: 'var(--sapSuccessBackground, #f5fae5)', accent: 'var(--sapPositiveElementColor, #256f3a)' },
  other: { background: 'var(--sapNeutralBackground, #eff1f2)', accent: 'var(--sapNeutralElementColor, #788fa6)' },
};

/** Abschnitt eines Feldes der Mapping-Zeile (z. B. source_table -> source) */
export function sectionOf(name: string): Section['key'] | undefined {
  return LINE_SECTIONS.find((s) => s.fields.some((f) => f.name === name))?.key;
}

/**
 * Feld der API-Antwort, das zu einem Verweis den fachlichen Schluessel liefert (Anzeige in der Liste),
 * z. B. transformation_type_id -> transformation_type_key, site_ref_id -> site_key; sonst das Feld selbst.
 */
export function displayField(f: FieldDef): string {
  if (f.kind === 'site') return 'site_key';
  if (f.kind === 'system' || f.kind === 'lookup') return f.name.replace(/_id$/, '_key');
  return f.name;
}

export interface RefOptions {
  sites: { id: string; site_id: string }[];
  systems: { id: string; system_id: string }[];
  lookups: Record<string, { id: string; key: string }[]>;
}

/** Schluessel aus der Liste (z. B. 'CH01', 'MOVE') in die ID fuer die API umwandeln; leer = null, unbekannt = undefined. */
export function refId(f: FieldDef, key: string, o: RefOptions): string | null | undefined {
  if (key === '') return null;
  if (f.kind === 'site') return o.sites.find((x) => x.site_id === key)?.id;
  if (f.kind === 'system') return o.systems.find((x) => x.system_id === key)?.id;
  if (f.kind === 'lookup') return (o.lookups[f.list ?? ''] ?? []).find((x) => x.key === key)?.id;
  return key;
}

/** Auswahlwerte (Schluessel) eines Verweisfeldes fuer die Bearbeitung in der Zelle; '' = leeren. */
export function refKeys(f: FieldDef, o: RefOptions): string[] {
  if (f.kind === 'site') return ['', ...o.sites.map((x) => x.site_id)];
  if (f.kind === 'system') return ['', ...o.systems.map((x) => x.system_id)];
  if (f.kind === 'lookup') return ['', ...(o.lookups[f.list ?? ''] ?? []).map((x) => x.key)];
  return [];
}
