import { describe, expect, it } from 'vitest';
import { objectPatchSchema, scopeCreateSchema, scopeGenerateSchema, scopePatchSchema, sitePatchSchema, siteSchema, waveSchema, DEFAULT_PROCESSES, loadCycleSchema, loadCyclePatchSchema, workstreamSchema, systemDetailSchema, systemDetailPatchSchema, deliverableSchema, deliverablePatchSchema } from './structure.schemas';

const id = '01900000-0000-7000-8000-000000000031';

describe('structure.schemas', () => {
  it('wandelt den Laendercode in Grossbuchstaben um', () => {
    expect(siteSchema.parse({ site_id: 'CH01', site_name: 'Zuerich', country_code: 'ch' }).country_code).toBe('CH');
  });

  it('lehnt einen zu langen fachlichen Schluessel ab', () => {
    expect(siteSchema.safeParse({ site_id: 'ABCDEFGHIJKLMNOPQRSTU', site_name: 'x', country_code: 'CH' }).success).toBe(false);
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

  it('lehnt negative Mengen ab; Scope-Werte prueft der Dienst gegen die Auswahlliste', () => {
    expect(scopePatchSchema.safeParse({ scope: 'maybe' }).success).toBe(true);
    expect(scopePatchSchema.safeParse({ scope: '' }).success).toBe(false);
    expect(scopePatchSchema.safeParse({ volume: -1 }).success).toBe(false);
    expect(scopePatchSchema.safeParse({}).success).toBe(false);
    expect(scopePatchSchema.safeParse({ volume: null }).success).toBe(true);
  });

  it('begrenzt die Zahl der erzeugten Kombinationen', () => {
    const many = Array.from({ length: 30 }, () => id);
    expect(scopeGenerateSchema.safeParse({ wave_id: id, migration_object_ids: many, site_ref_ids: many, source_system_ids: many }).success).toBe(false);
    expect(scopeGenerateSchema.safeParse({ wave_id: id, migration_object_ids: [id], site_ref_ids: [id], source_system_ids: [id] }).success).toBe(true);
  });

  it('Deliverable: ID und Name Pflicht, Auswahlwerte optional, Parent als UUID', () => {
    const v = deliverableSchema.parse({ deliverable_id: 'N/R', name: ' Not Required ', formality: 'informal' });
    expect(v.name).toBe('Not Required');
    expect(deliverableSchema.safeParse({ deliverable_id: 'DMS' }).success).toBe(false);
    expect(deliverableSchema.safeParse({ deliverable_id: 'DMS', name: 'x', parent_ref_id: 'SHL' }).success).toBe(false);
    expect(deliverablePatchSchema.safeParse({}).success).toBe(false);
    expect(deliverablePatchSchema.safeParse({ parent_ref_id: null }).success).toBe(true);
  });

  it('Aenderungen: nur gesendete Felder, mindestens eines', () => {
    expect(objectPatchSchema.safeParse({}).success).toBe(false);
    expect(objectPatchSchema.parse({ object_name: 'Neu' })).toEqual({ object_name: 'Neu' });
    expect(objectPatchSchema.safeParse({ object_description: null }).success).toBe(true);
    expect(sitePatchSchema.parse({ country_code: 'de' })).toEqual({ country_code: 'DE' });
    expect(sitePatchSchema.safeParse({ unit_level: '' }).success).toBe(false);
    expect(objectPatchSchema.parse({ status_key: 'done' })).toEqual({ status_key: 'done' });
  });

  it('fachliche Schluessel hoechstens 20 Zeichen (die Laenge 10 prueft das Standard-Muster im Dienst)', () => {
    expect(waveSchema.safeParse({ wave_id: 'W1234567890123456789', sequence_no: 1, name: 'x' }).success).toBe(true);
    expect(waveSchema.safeParse({ wave_id: 'W12345678901234567890', sequence_no: 1, name: 'x' }).success).toBe(false);
    expect(workstreamSchema.safeParse({ workstream_id: 'FINANCE_RTR', workstream_name: 'x' }).success).toBe(true);
    expect(workstreamSchema.safeParse({ workstream_id: 'FINANCE_RTR_1234567890', workstream_name: 'x' }).success).toBe(false);
  });

  it('Load Cycle: Ende nicht vor Start, Standardprozesse vollstaendig', () => {
    expect(loadCycleSchema.safeParse({ load_cycle_id: 'M1', name: 'x', planned_start: '2027-02-01', planned_end: '2027-01-01' }).success).toBe(false);
    expect(loadCyclePatchSchema.safeParse({ goal: 'Alle Objekte geladen' }).success).toBe(true);
    expect(DEFAULT_PROCESSES.map((p) => p.process_id)).toEqual(['RTR', 'PTP', 'MFE', 'MTR', 'OTC', 'IBP', 'MFP', 'HTR']);
  });
});

describe('Migrationsobjekt: Verweise und Rollen', () => {
  it('nimmt Verweise als UUID und Personen je Rolle als Liste', async () => {
    const { objectRoleSchema, objectPatchSchema } = await import('./structure.schemas');
    const u = '01900000-0000-7000-8000-000000000041';
    expect(objectPatchSchema.parse({ workstream_id: u, process_id: null, complexity: 'H' })).toEqual({ workstream_id: u, process_id: null, complexity: 'H' });
    expect(objectPatchSchema.safeParse({ workstream_id: 'FIN' }).success).toBe(false);
    expect(objectRoleSchema.parse({ user_ids: [u, u] }).user_ids).toHaveLength(2);
    expect(objectRoleSchema.safeParse({ user_ids: ['x'] }).success).toBe(false);
    expect(objectRoleSchema.safeParse({ user_ids: Array.from({ length: 51 }, () => u) }).success).toBe(false);
  });
});

describe('System Details', () => {
  const ref = '01900000-0000-7000-8000-000000000001';
  it('Client: Zahl oder Text, aufgefuellt auf drei Stellen', () => {
    expect(systemDetailSchema.parse({ system_ref_id: ref, sid: 'SX4', client: 60 }).client).toBe('060');
    expect(systemDetailSchema.parse({ system_ref_id: ref, sid: 'SX4', client: ' 130 ' }).client).toBe('130');
  });
  it('Client: ungueltige Werte werden abgelehnt', () => {
    for (const client of ['1300', 'abc', '', '-1']) expect(systemDetailSchema.safeParse({ system_ref_id: ref, sid: 'SX4', client }).success).toBe(false);
  });
  it('Patch braucht mindestens ein Feld', () => {
    expect(systemDetailPatchSchema.safeParse({}).success).toBe(false);
    expect(systemDetailPatchSchema.parse({ tier: 'quality' })).toEqual({ tier: 'quality' });
  });
});
