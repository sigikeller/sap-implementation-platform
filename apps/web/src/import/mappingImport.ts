import { normHeader } from './tableImport';

/** Import-Spalten fuer Mapping-Zeilen: Schluessel der API (siehe IMPORT_REFERENCE_COLUMNS im Backend) und welche Texte als Ueberschrift erkannt werden. */
export interface ImportColumn {
  key: string;
  /** Schluessel von Textbausteinen (map.f.*, map.*), deren Uebersetzungen ebenfalls als Ueberschrift gelten */
  labelKeys: string[];
  /** weitere Ueberschriften, die ebenfalls erkannt werden (z. B. Kurzformen oder Schreibweisen aus Vorlagen) */
  aliases?: string[];
}

/** Beschreibung einer importierbaren Liste: Zielspalten und Ueberschriften, die beim Einlesen bewusst uebergangen werden. */
export interface ImportSpec {
  columns: ImportColumn[];
  /** Schluessel von Textbausteinen, deren Uebersetzungen als Ueberschrift ignoriert werden (z. B. Status, abgeleitete Namen) */
  ignoreLabelKeys?: string[];
}

export const IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'target_section', labelKeys: ['map.f.target_section', 'map.section'] },
  { key: 'site', labelKeys: ['map.f.site_ref_id', 'map.site'] },
  { key: 'source_system', labelKeys: ['map.f.source_system_id', 'map.source'] },
  { key: 'source_table', labelKeys: ['map.f.source_table', 'map.sourceTable'] },
  { key: 'source_field', labelKeys: ['map.f.source_field', 'map.sourceField'] },
  { key: 'source_field_name', labelKeys: ['map.f.source_field_name'] },
  { key: 'source_data_type', labelKeys: ['map.f.source_data_type'] },
  { key: 'source_field_length', labelKeys: ['map.f.source_field_length'] },
  { key: 'source_field_decimals', labelKeys: ['map.f.source_field_decimals'] },
  { key: 'extraction_rule', labelKeys: ['map.f.extraction_rule'] },
  { key: 'source_sample', labelKeys: ['map.f.source_sample'] },
  { key: 'transformation_type', labelKeys: ['map.f.transformation_type_id', 'map.transformation'] },
  { key: 'transformation_logic', labelKeys: ['map.f.transformation_logic', 'map.logic'] },
  { key: 'mapping_rule', labelKeys: ['map.f.mapping_rule_id', 'map.rule'] },
  { key: 'validation_rule', labelKeys: ['map.f.validation_rule'] },
  { key: 'target_system', labelKeys: ['map.f.target_system_id', 'map.target'] },
  { key: 'target_table', labelKeys: ['map.f.target_table', 'map.targetTable'] },
  { key: 'target_field', labelKeys: ['map.f.target_field', 'map.targetField'] },
  { key: 'target_field_name', labelKeys: ['map.f.target_field_name'] },
  { key: 'target_data_type', labelKeys: ['map.f.target_data_type'] },
  { key: 'target_field_length', labelKeys: ['map.f.target_field_length'] },
  { key: 'target_field_decimals', labelKeys: ['map.f.target_field_decimals'] },
  { key: 'field_usage', labelKeys: ['map.f.field_usage_id', 'map.usage'] },
  { key: 'business_required', labelKeys: ['map.f.business_required', 'map.required'] },
  { key: 'organization_level', labelKeys: ['map.f.organization_level'] },
  { key: 'data_classification', labelKeys: ['map.f.data_classification_id'] },
  { key: 'sample_value', labelKeys: ['map.f.sample_value'] },
  { key: 'technical_table', labelKeys: ['map.f.technical_table'] },
  { key: 'technical_field', labelKeys: ['map.f.technical_field'] },
  { key: 'assumption', labelKeys: ['map.f.assumption'] },
  { key: 'dependency', labelKeys: ['map.f.dependency'] },
];

export const MAPPING_IMPORT: ImportSpec = { columns: IMPORT_COLUMNS };

/** Spalten, die beim Export mitkommen, aber beim Import bewusst ignoriert werden (Zeilennummer vergibt das System). */
const IGNORED = ['lineno', 'no', 'nr', 'line_no'].map(normHeader);

/**
 * Ueberschriften der Quelle den Import-Spalten zuordnen. Erkannt werden der technische Name (target_field),
 * die Bezeichnungen in allen Sprachen und die Spaltentitel des eigenen Exports. Unbekannt = null (wird ignoriert).
 */
export function matchColumns(headers: string[], dictionaries: Record<string, Record<string, string>>, spec: ImportSpec = MAPPING_IMPORT): (string | null)[] {
  const aliases = new Map<string, string>();
  const ignored = new Set(IGNORED);
  for (const labelKey of spec.ignoreLabelKeys ?? []) for (const dict of Object.values(dictionaries)) if (dict[labelKey]) ignored.add(normHeader(dict[labelKey]!));
  for (const col of spec.columns) {
    aliases.set(normHeader(col.key), col.key);
    for (const labelKey of col.labelKeys) for (const dict of Object.values(dictionaries)) if (dict[labelKey]) aliases.set(normHeader(dict[labelKey]!), col.key);
    for (const alias of col.aliases ?? []) aliases.set(normHeader(alias), col.key);
  }
  // Kurzformen ohne Zusatz, z. B. "Standort"/"Site" fuer die Standortspalte
  if (spec.columns.some((c) => c.key === 'site')) aliases.set(normHeader('standort'), 'site');
  const used = new Set<string>();
  return headers.map((h) => {
    const n = normHeader(h);
    if (n === '') return null;
    const key = aliases.get(n) ?? null; // eine bekannte Zuordnung hat Vorrang vor der Ignorierliste (z. B. "Nr." bei Wellen)
    if (!key && ignored.has(n)) return null;
    if (key && used.has(key)) return null; // gleiche Spalte doppelt: erste gilt
    if (key) used.add(key);
    return key;
  });
}

/** Datenzeilen (ohne Kopfzeile) in Objekte nach der gewaehlten Spaltenzuordnung umwandeln. */
export function buildImportRows(table: string[][], mapping: (string | null)[]): Record<string, string>[] {
  return table.slice(1).map((cells) => {
    const row: Record<string, string> = {};
    mapping.forEach((key, i) => {
      if (key) row[key] = cells[i] ?? '';
    });
    return row;
  });
}
