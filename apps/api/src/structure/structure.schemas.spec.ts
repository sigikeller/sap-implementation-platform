import { describe, expect, it } from 'vitest';
import { objectPatchSchema, scopeCreateSchema, scopeGenerateSchema, scopePatchSchema, sitePatchSchema, siteSchema, waveSchema } from './structure.schemas';

const id = '01900000-0000-7000-8000-000000000031';

describe('structure.schemas', () => {
  it('wandelt den Laendercode in Grossbuchstaben um', () => {
    expect(siteSchema.parse({ site_id: 'CH01', site_name: 'Zuerich', country_code: 'ch' }).country_code).toBe('CH');
  });

  it('lehnt einen zu langen fachlichen Schluessel ab', () => {
    expect(siteSchema.safeParse({ site_id: 'ABCDEFGHIJK', site_name: 'x', country_code: 'CH' }).success).toBe(false);
  });

  it('nimmt Wellennummer als Zahl oder Text', () => {
    expect(waveSchema.parse({ wave_id: 'W2', sequence_no: '2', name: 'Welle 2' }).sequence_no).toBe(2);
    expect(waveSchema.safeParse({ wave_id: 'W2', sequence_no: 0, name: 'x' }).success).toBe(false);
    expect(waveSchema.safeParse({ sequence_no: 1, name: 'ohne ID' }).success).toBe(false);
  });

  it('setzt Scope standardmaessig auf tbd', () => {
    const v = scopeCreateSchema.parse({ wave_id: id, migration_object_id: id, site_ref_id: id, source_system_id: id });
    expect(v.scope).toBe('tbd');
  });

  it('lehnt unbekannte Scope-Werte und negative Mengen ab', () => {
    expect(scopePatchSchema.safeParse({ scope: 'maybe' }).success).toBe(false);
    expect(scopePatchSchema.safeParse({ volume: -1 }).success).toBe(false);
    expect(scopePatchSchema.safeParse({}).success).toBe(false);
    expect(scopePatchSchema.safeParse({ volume: null }).success).toBe(true);
  });

  it('begrenzt die Zahl der erzeugten Kombinationen', () => {
    const many = Array.from({ length: 30 }, () => id);
    expect(scopeGenerateSchema.safeParse({ wave_id: id, migration_object_ids: many, site_ref_ids: many, source_system_ids: many }).success).toBe(false);
    expect(scopeGenerateSchema.safeParse({ wave_id: id, migration_object_ids: [id], site_ref_ids: [id], source_system_ids: [id] }).success).toBe(true);
  });

  it('Aenderungen: nur gesendete Felder, mindestens eines', () => {
    expect(objectPatchSchema.safeParse({}).success).toBe(false);
    expect(objectPatchSchema.parse({ object_name: 'Neu' })).toEqual({ object_name: 'Neu' });
    expect(objectPatchSchema.safeParse({ object_description: null }).success).toBe(true);
    expect(sitePatchSchema.parse({ country_code: 'de' })).toEqual({ country_code: 'DE' });
    expect(sitePatchSchema.safeParse({ unit_level: 'planet' }).success).toBe(false);
  });
});
