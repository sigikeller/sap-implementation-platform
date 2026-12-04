import { describe, expect, it } from 'vitest';
import { displayField, LINE_FIELDS, LINE_SECTIONS, refId, refKeys, SECTION_COLORS, sectionOf, SHEET_FIELDS, toApiValue } from './mappingFields';

describe('mappingFields', () => {
  it('wandelt Formularwerte in API-Werte um', () => {
    expect(toApiValue('text', '')).toBeNull();
    expect(toApiValue('text', 'SKA1')).toBe('SKA1');
    expect(toApiValue('int', '12')).toBe(12);
    expect(toApiValue('int', '')).toBeNull();
    expect(toApiValue('bool', 'true')).toBe(true);
    expect(toApiValue('bool', 'false')).toBe(false);
    expect(toApiValue('lookup', '')).toBeNull();
  });
  it('hat keine doppelten Felder und nennt fuer jede Auswahl eine Liste', () => {
    const all = LINE_SECTIONS.flatMap((s) => s.fields);
    const names = all.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
    for (const f of [...all, ...SHEET_FIELDS].filter((f) => f.kind === 'lookup')) expect(f.list).toBeTruthy();
  });
  it('fuehrt alle Felder der Tabelle mapping_line als Spalten', () => {
    expect(LINE_FIELDS.map((f) => f.name)).toContain('transformation_logic');
    expect(LINE_FIELDS).toHaveLength(LINE_SECTIONS.reduce((n, s) => n + s.fields.length, 0));
  });
  it('zeigt Verweise ueber ihren Schluessel und wandelt ihn beim Bearbeiten in die ID', () => {
    const f = (name: string) => LINE_FIELDS.find((x) => x.name === name)!;
    expect(displayField(f('site_ref_id'))).toBe('site_key');
    expect(displayField(f('source_system_id'))).toBe('source_system_key');
    expect(displayField(f('transformation_type_id'))).toBe('transformation_type_key');
    expect(displayField(f('source_table'))).toBe('source_table');
    const o = { sites: [{ id: 's1', site_id: 'CH01' }], systems: [{ id: 'y1', system_id: 'ECC' }], lookups: { transformation_type: [{ id: 'l1', key: 'MOVE' }] } };
    expect(refId(f('site_ref_id'), 'CH01', o)).toBe('s1');
    expect(refId(f('source_system_id'), 'ECC', o)).toBe('y1');
    expect(refId(f('transformation_type_id'), 'MOVE', o)).toBe('l1');
    expect(refId(f('transformation_type_id'), '', o)).toBeNull();
    expect(refId(f('transformation_type_id'), 'XX', o)).toBeUndefined();
    expect(refKeys(f('transformation_type_id'), o)).toEqual(['', 'MOVE']);
  });
});

describe('sectionOf / SECTION_COLORS', () => {
  it('ordnet Felder ihrem Abschnitt zu', () => {
    expect(sectionOf('source_table')).toBe('source');
    expect(sectionOf('transformation_type_id')).toBe('transformation');
    expect(sectionOf('target_section')).toBe('general');
    expect(sectionOf('line_no')).toBeUndefined();
  });
  it('Farben fuer Source, Transformation, Target und Other; Allgemein ohne Gruppe', () => {
    expect(Object.keys(SECTION_COLORS).sort()).toEqual(['other', 'source', 'target', 'transformation']);
    expect(SECTION_COLORS.general).toBeUndefined();
  });
});
