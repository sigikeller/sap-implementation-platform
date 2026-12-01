import { describe, expect, it } from 'vitest';
import { CONFIGURABLE_LISTS, lookupCreateSchema, lookupPatchSchema } from './lookups.schemas';

describe('lookups.schemas', () => {
  it('fuehrt Dokumentarten und alle Mapping-Auswahllisten', () => {
    for (const l of ['document_type', 'transformation_type', 'mapping_rule', 'field_usage', 'data_classification', 'interface_type', 'protocol', 'pattern'])
      expect(CONFIGURABLE_LISTS).toContain(l);
  });

  it('legt Werte nur in bekannten Listen an', () => {
    expect(lookupCreateSchema.parse({ list_key: 'document_type', key: ' FS ', label: ' Spec ' })).toEqual({ list_key: 'document_type', key: 'FS', label: 'Spec' });
    expect(lookupCreateSchema.safeParse({ list_key: 'role', key: 'x', label: 'x' }).success).toBe(false);
    expect(lookupCreateSchema.safeParse({ list_key: 'protocol', key: '', label: 'x' }).success).toBe(false);
    expect(lookupCreateSchema.safeParse({ list_key: 'protocol', key: 'a\tb', label: 'x' }).success).toBe(false);
    expect(lookupCreateSchema.safeParse({ list_key: 'protocol', key: 'x', label: '  ' }).success).toBe(false);
  });

  it('aendert nur Text, Reihenfolge und Aktiv; der Schluessel bleibt fest', () => {
    expect(lookupPatchSchema.safeParse({}).success).toBe(false);
    expect(lookupPatchSchema.safeParse({ key: 'neu' }).success).toBe(false);
    expect(lookupPatchSchema.parse({ is_active: false })).toEqual({ is_active: false });
    expect(lookupPatchSchema.parse({ sort_order: '3' })).toEqual({ sort_order: 3 });
  });
});

describe('lookup-keys', () => {
  it('fuehrt die frueher festen Werte als pflegbare Listen', async () => {
    const { KEY_LISTS, isProtectedKey } = await import('./lookup-keys');
    for (const l of KEY_LISTS) expect(CONFIGURABLE_LISTS).toContain(l);
    expect(isProtectedKey('org_type', 'owner')).toBe(true);
    expect(isProtectedKey('org_type', 'vendor')).toBe(false);
    expect(isProtectedKey('scope_value', 'tbd')).toBe(true);
    expect(isProtectedKey('wave_status', 'planned')).toBe(true);
    expect(isProtectedKey('document_type', 'FS')).toBe(false);
  });
});
