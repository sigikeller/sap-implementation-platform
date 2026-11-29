import { describe, expect, it } from 'vitest';
import { LINE_SECTIONS, SHEET_FIELDS, toApiValue } from './mappingFields';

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
});
