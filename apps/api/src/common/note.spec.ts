import { describe, expect, it } from 'vitest';
import { documentCreateSchema, documentPatchSchema } from '../documents/documents.schemas';
import { linePatchSchema, sheetPatchSchema } from '../mapping/mapping.schemas';
import { memberPatchSchema } from '../members/members.schemas';
import { objectPatchSchema, scopePatchSchema, sitePatchSchema } from '../structure/structure.schemas';
import { MAX_NOTE_LENGTH, noteField } from './note';

describe('Notizfeld note', () => {
  it('trimmt, leer = null, nicht gesendet = undefined, Hoechstlaenge', () => {
    expect(noteField.parse('  Text\nzweite Zeile ')).toBe('Text\nzweite Zeile');
    expect(noteField.parse('   ')).toBeNull();
    expect(noteField.parse(undefined)).toBeUndefined();
    expect(noteField.safeParse('x'.repeat(MAX_NOTE_LENGTH + 1)).success).toBe(false);
  });
  it('an Objekt, Standort, Scope, Mitglied, Mapping-Kopf und -Zeile sowie Dokument-Link', () => {
    expect(objectPatchSchema.parse({ note: 'a' })).toEqual({ note: 'a' });
    expect(sitePatchSchema.parse({ note: 'a' })).toEqual({ note: 'a' });
    expect(scopePatchSchema.parse({ note: '' })).toEqual({ note: null });
    expect(memberPatchSchema.parse({ note: 'a' }).note).toBe('a');
    expect(sheetPatchSchema.parse({ note: 'a' }).note).toBe('a');
    expect(linePatchSchema.parse({ note: 'a' }).note).toBe('a');
    expect(documentPatchSchema.parse({ note: 'a' }).note).toBe('a');
    const doc = documentCreateSchema.parse({ entity_type: 'site', entity_id: '01900000-0000-7000-8000-000000000001', title: 'T', url: 'https://x.ch', note: 'n' });
    expect(doc.note).toBe('n');
  });
});
