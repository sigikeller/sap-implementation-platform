import { describe, expect, it } from 'vitest';
import { LINE_COLUMNS, LOOKUP_FIELDS, SHEET_COLUMNS, lineCreateSchema, linePatchSchema, sheetCreateSchema, sheetPatchSchema } from './mapping.schemas';

const id = '0198f2c0-0000-7000-8000-000000000001';

describe('mapping schemas', () => {
  it('leere Texte leeren das Feld (null), nicht gesendete bleiben undefined', () => {
    const r = linePatchSchema.parse({ source_table: '  ', target_field: ' SAKNR ' });
    expect(r.source_table).toBeNull();
    expect(r.target_field).toBe('SAKNR');
    expect(r.source_field).toBeUndefined();
  });
  it('verlangt beim Aendern mindestens ein Feld', () => {
    expect(linePatchSchema.safeParse({}).success).toBe(false);
    expect(sheetPatchSchema.safeParse({}).success).toBe(false);
  });
  it('prueft Laengen, Zahlen und Verweise', () => {
    expect(lineCreateSchema.safeParse({ target_table: 'x'.repeat(101) }).success).toBe(false);
    expect(lineCreateSchema.safeParse({ source_field_length: -1 }).success).toBe(false);
    expect(lineCreateSchema.parse({ source_field_length: '12' }).source_field_length).toBe(12);
    expect(lineCreateSchema.safeParse({ site_ref_id: 'kein-uuid' }).success).toBe(false);
    expect(lineCreateSchema.safeParse({ site_ref_id: null }).success).toBe(true);
    expect(lineCreateSchema.safeParse({ business_required: 'ja' }).success).toBe(false);
  });
  it('Kopf braucht ein Migrationsobjekt', () => {
    expect(sheetCreateSchema.safeParse({ title: 'x' }).success).toBe(false);
    expect(sheetCreateSchema.safeParse({ migration_object_id: id, title: 'x' }).success).toBe(true);
  });
  it('Spaltenlisten enthalten keine Systemspalten', () => {
    for (const bad of ['id', 'tenant_id', 'project_id', 'line_no', 'mapping_sheet_id', 'archived_at']) {
      expect(LINE_COLUMNS).not.toContain(bad);
    }
    expect(SHEET_COLUMNS).not.toContain('migration_object_id');
    for (const f of Object.keys(LOOKUP_FIELDS)) expect([...LINE_COLUMNS, ...SHEET_COLUMNS]).toContain(f);
  });
});
