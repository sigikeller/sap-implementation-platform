import { describe, expect, it } from 'vitest';
import { documentCountsSchema, documentCreateSchema, documentListSchema, documentPatchSchema, MAX_URL_LENGTH } from './documents.schemas';

const id = '01900000-0000-7000-8000-000000000041';
const base = { entity_type: 'migration_object', entity_id: id, title: ' Spezifikation ', url: 'https://example.sharepoint.com/sites/p/spec.docx' };

describe('documents.schemas', () => {
  it('legt einen Link an: Titel getrimmt, Sichtbarkeit intern, Version optional', () => {
    const v = documentCreateSchema.parse(base);
    expect(v.title).toBe('Spezifikation');
    expect(v.visibility).toBe('internal');
    expect(v.version).toBeUndefined();
    expect(documentCreateSchema.parse({ ...base, version: ' 1.2 ' }).version).toBe('1.2');
    expect(documentCreateSchema.parse({ ...base, version: '  ' }).version).toBeNull();
  });

  it('akzeptiert nur http(s)-Adressen', () => {
    expect(documentCreateSchema.safeParse({ ...base, url: 'http://intranet/doc' }).success).toBe(true);
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'ftp://host/x', 'file:///c:/x', 'kein link', ''])
      expect(documentCreateSchema.safeParse({ ...base, url }).success).toBe(false);
    expect(documentCreateSchema.safeParse({ ...base, url: `https://x.ch/${'a'.repeat(MAX_URL_LENGTH)}` }).success).toBe(false);
  });

  it('lehnt leere Titel, unbekannte Datensatzarten und Sichtbarkeiten ab', () => {
    expect(documentCreateSchema.safeParse({ ...base, title: '  ' }).success).toBe(false);
    expect(documentCreateSchema.safeParse({ ...base, entity_type: 'app_user' }).success).toBe(false);
    expect(documentCreateSchema.safeParse({ ...base, visibility: 'public' }).success).toBe(false);
    expect(documentCreateSchema.safeParse({ ...base, document_type_id: 'x' }).success).toBe(false);
    expect(documentListSchema.safeParse({ entity_type: 'mapping_line', entity_id: id }).success).toBe(true);
    expect(documentCountsSchema.safeParse({ entity_type: 'wave' }).success).toBe(true);
  });

  it('Aendern: mindestens ein Feld, keine unbekannten Felder, Version leeren mit leerem Text', () => {
    expect(documentPatchSchema.safeParse({}).success).toBe(false);
    expect(documentPatchSchema.safeParse({ storage_key: 'x' }).success).toBe(false);
    expect(documentPatchSchema.parse({ version: '' }).version).toBeNull();
    expect(documentPatchSchema.parse({ document_type_id: null }).document_type_id).toBeNull();
    expect(documentPatchSchema.safeParse({ url: 'javascript:x' }).success).toBe(false);
  });
});
