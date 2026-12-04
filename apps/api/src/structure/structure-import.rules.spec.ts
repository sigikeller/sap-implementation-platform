import { describe, expect, it } from 'vitest';
import { cleanRows, importBodySchema, limitErrors, normalizeDate, prepareScope, prepareSimple, prepareSystemDetails, prepareDeliverables } from './structure-import.rules';

describe('normalizeDate', () => {
  it('nimmt ISO, TT.MM.JJJJ und Excel-Seriennummern', () => {
    expect(normalizeDate('2026-03-01')).toBe('2026-03-01');
    expect(normalizeDate('1.3.2026')).toBe('2026-03-01');
    expect(normalizeDate('31.12.2026')).toBe('2026-12-31');
    expect(normalizeDate('46082')).toBe('2026-03-01');
    expect(normalizeDate('46082.5')).toBe('2026-03-01');
  });
  it('lehnt anderes ab', () => {
    expect(normalizeDate('morgen')).toBeUndefined();
    expect(normalizeDate('12')).toBeUndefined();
    expect(normalizeDate('2026/03/01')).toBeUndefined();
  });
});

describe('cleanRows', () => {
  it('normalisiert Schluessel, trimmt, laesst leere Zellen und Zeilen weg und meldet unbekannte Spalten', () => {
    const r = cleanRows([{ ' Site_ID ': ' CH01 ', foo: 'x', site_name: '' }, { site_id: '', site_name: null }], ['site_id', 'site_name']);
    expect(r.rows).toEqual([{ line: 1, values: { site_id: 'CH01' } }]);
    expect(r.unknown).toEqual(['foo']);
  });
});

describe('prepareSimple: Wellen', () => {
  it('prueft Datum, Nummer und Pflichtfelder', () => {
    const r = prepareSimple('waves', [
      { wave_id: 'W1', sequence_no: '1', name: 'Pilot', planned_golive: '01.03.2026' },
      { wave_id: 'W2', sequence_no: 'x', name: 'Kaputt', planned_golive: 'bald' },
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.data.planned_golive).toBe('2026-03-01');
    expect(r.errors.some((e) => e.startsWith('Row 2: planned_golive'))).toBe(true);
  });
  it('meldet doppelte Schluessel und Nummern in der Datei', () => {
    const r = prepareSimple('waves', [
      { wave_id: 'W1', sequence_no: '1', name: 'A' },
      { wave_id: 'W1', sequence_no: '2', name: 'B' },
      { wave_id: 'W3', sequence_no: '2', name: 'C' },
    ]);
    expect(r.errors).toEqual(['Row 2: wave_id "W1" occurs more than once in the file.', 'Row 3: sequence_no 2 occurs more than once in the file.']);
  });
  it('erkennt ungueltige Kalendertage', () => {
    expect(prepareSimple('waves', [{ wave_id: 'W1', sequence_no: '1', name: 'A', planned_golive: '2026-02-30' }]).errors).toHaveLength(1);
  });
});

describe('prepareSimple: Standorte und Systeme', () => {
  it('versteht Auswahlwerte auf Deutsch und Englisch', () => {
    const sites = prepareSimple('sites', [
      { site_id: 'CH01', site_name: 'Zuerich', country_code: 'ch', unit_level: 'Land' },
      { site_id: 'CH02', site_name: 'Bern', country_code: 'CH' },
    ]);
    expect(sites.errors).toEqual([]);
    expect(sites.rows.map((r) => [r.data.country_code, r.data.unit_level])).toEqual([['CH', 'country'], ['CH', 'site']]);
    const systems = prepareSimple('systems', [
      { system_id: 'ECC', system_name: 'ECC', system_type: 'Quelle' },
      { system_id: 'S4', system_name: 'S/4', system_type: 'target' },
    ]);
    expect(systems.rows.map((r) => r.data.system_type)).toEqual(['source', 'target']);
  });
  it('meldet unbekannte Werte und Spalten', () => {
    const r = prepareSimple('systems', [{ system_id: 'X', system_name: 'X', system_type: 'foo', extra: '1' }]);
    expect(r.errors[0]).toBe('Unknown columns: extra');
    // unbekannte Auswahlwerte prueft der Dienst gegen die Auswahlliste; die Regel gibt sie unveraendert weiter
    expect(r.errors).toHaveLength(1);
    expect(r.rows[0]!.data.system_type).toBe('foo');
  });
  it('Objekte: Pflichtfeld Name', () => {
    expect(prepareSimple('objects', [{ object_id: 'GLA' }]).errors[0]).toContain('object_name');
  });
});

describe('prepareScope', () => {
  it('liest Scope und Menge in verschiedenen Schreibweisen', () => {
    const r = prepareScope([
      { wave: 'W1', object: 'GLA', site: 'CH01', source_system: 'ECC', scope: 'Ja', volume: "1'250" },
      { wave: 'W1', object: 'GLA', site: 'CH02', source_system: 'ECC', scope: 'nein', volume: '30.0' },
      { wave: 'W1', object: 'GLA', site: 'CH03', source_system: 'ECC' },
    ]);
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => [x.data.scope, x.data.volume])).toEqual([['yes', 1250], ['no', 30], [undefined, undefined]]);
  });
  it('meldet fehlende Schluessel und falsche Menge; unbekannte Scope-Werte prueft der Dienst', () => {
    const r = prepareScope([
      { wave: 'W1', object: 'GLA', site: 'CH01' },
      { wave: 'W1', object: 'GLA', site: 'CH01', source_system: 'ECC', scope: 'vielleicht' },
      { wave: 'W1', object: 'GLA', site: 'CH01', source_system: 'ECC', volume: '-3' },
    ]);
    expect(r.errors).toEqual([
      'Row 1: source_system missing.',
      'Row 3: volume "-3" is not a whole number >= 0.',
    ]);
  });
});

describe('Hilfen', () => {
  it('kuerzt lange Fehlerlisten', () => {
    const many = Array.from({ length: 30 }, (_, i) => `Zeile ${i + 1}: x`);
    const out = limitErrors(many);
    expect(out).toHaveLength(26);
    expect(out[25]).toBe('… and 5 more errors.');
  });
  it('Anfrage: mindestens eine Zeile, Obergrenze, dry_run Standard false', () => {
    expect(importBodySchema.safeParse({ rows: [] }).success).toBe(false);
    expect(importBodySchema.parse({ rows: [{ a: 'b' }] }).dry_run).toBe(false);
    expect(importBodySchema.safeParse({ rows: Array.from({ length: 5001 }, () => ({ a: 'b' })) }).success).toBe(false);
  });
});

describe('Import Workstreams, Prozesse, Load Cycles', () => {
  it('Workstreams: Owner bleibt als Text fuer den Dienst', () => {
    const r = prepareSimple('workstreams', [{ workstream_id: 'FIN', workstream_name: 'Finance', owner: 'a@x.ch' }]);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]!.data).toEqual({ workstream_id: 'FIN', workstream_name: 'Finance', owner: 'a@x.ch' });
  });
  it('Prozesse: ID hoechstens 20 Zeichen, doppelte IDs', () => {
    const r = prepareSimple('processes', [
      { process_id: 'RTR', process_name: 'Record To Report' },
      { process_id: 'RTR', process_name: 'nochmal' },
      { process_id: 'VIEL_ZU_LANG_FUER_20_ZEICHEN', process_name: 'x' },
    ]);
    expect(r.errors.some((e) => e.includes('more than once'))).toBe(true);
    expect(r.errors.some((e) => e.startsWith('Row 3: process_id'))).toBe(true);
  });
  it('Load Cycles: Datum in deutscher Schreibweise, Reihenfolge als Zahl, Ende nicht vor Start', () => {
    const ok = prepareSimple('load_cycles', [{ load_cycle_id: 'MOCK1', name: 'Mock 1', sort_order: '1', planned_start: '01.02.2027', planned_end: '2027-02-15', cycle_type: 'Mock 1' }]);
    expect(ok.errors).toEqual([]);
    expect(ok.rows[0]!.data).toMatchObject({ sort_order: 1, planned_start: '2027-02-01', planned_end: '2027-02-15', cycle_type: 'Mock 1' });
    const bad = prepareSimple('load_cycles', [{ load_cycle_id: 'MOCK2', name: 'Mock 2', planned_start: '2027-03-01', planned_end: '2027-02-01' }]);
    expect(bad.errors[0]).toContain('planned_end');
  });
});

describe('Import Migrationsobjekte mit Verweisen', () => {
  it('reicht Workstream, Prozess und Systeme als Schluessel an den Dienst weiter', () => {
    const r = prepareSimple('objects', [{ object_id: 'GLA', object_name: 'G/L', approach: 'FILE', complexity: 'High', workstream: 'FIN', process: 'RTR', source_system: 'ECC', target_system: 'S4' }]);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]!.data).toMatchObject({ approach: 'FILE', complexity: 'High', workstream: 'FIN', process: 'RTR', source_system: 'ECC', target_system: 'S4' });
  });
});

describe('Notizfeld note im Import', () => {
  it('Objekte, Standorte und Scope nehmen note an', () => {
    expect(prepareSimple('objects', [{ object_id: 'GLA', object_name: 'GL Accounts', note: 'Langer Text' }]).rows[0]!.data.note).toBe('Langer Text');
    expect(prepareSimple('sites', [{ site_id: 'CH01', site_name: 'Zuerich', country_code: 'CH', note: 'x' }]).rows[0]!.data.note).toBe('x');
    expect(prepareScope([{ wave: 'W1', object: 'GLA', site: 'CH01', source_system: 'ECC', note: 'pruefen' }]).rows[0]!.data.note).toBe('pruefen');
  });
});

describe('prepareSystemDetails', () => {
  it('fuellt den Client auf drei Stellen auf und uebernimmt Tier und Beschreibung', () => {
    const r = prepareSystemDetails([
      { system: 'S4H', sid: 'SX4', client: '60', tier: 'Sandbox' },
      { system: 'S4H', sid: 'SD4', client: '130', tier: 'development', description: 'Dev' },
      { system: 'S4H', sid: 'SD4', client: '150' },
    ]);
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => x.data)).toEqual([
      { system: 'S4H', sid: 'SX4', client: '060', tier: 'Sandbox' },
      { system: 'S4H', sid: 'SD4', client: '130', tier: 'development', description: 'Dev' },
      { system: 'S4H', sid: 'SD4', client: '150' },
    ]);
  });

  it('meldet fehlende Pflichtfelder, ungueltige Clients und Doppelte', () => {
    const r = prepareSystemDetails([
      { system: 'S4H', sid: 'SD4' },
      { system: 'S4H', sid: 'SD4', client: '1300' },
      { system: 'S4H', sid: 'SD4', client: 'abc' },
      { system: 'S4H', sid: 'SD4', client: '130' },
      { system: 'S4H', sid: 'SD4', client: '130' },
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.errors).toHaveLength(4);
    expect(r.errors[0]).toMatch(/client missing/);
    expect(r.errors[3]).toMatch(/more than once/);
  });

  it('lehnt unbekannte Spalten ab', () => {
    expect(prepareSystemDetails([{ system: 'S4H', sid: 'SD4', client: '130', foo: 'x' }]).errors[0]).toMatch(/Unknown columns: foo/);
  });
});

describe('prepareDeliverables', () => {
  it('uebernimmt ID, Name, Auswahlwerte (roh) und Parent', () => {
    const r = prepareDeliverables([
      { area: 'Data Migration', deliverable_id: 'SHL', name: 'Stakeholder List', document_type: 'Excel', store_location: 'SharePoint', parent: 'SHL', formality: 'Informal' },
      { area: 'General', deliverable_id: 'N/R', name: 'Not Required', formality: 'Informal' },
    ]);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]!.data).toEqual({
      deliverable_id: 'SHL',
      name: 'Stakeholder List',
      area: 'Data Migration',
      document_type: 'Excel',
      store_location: 'SharePoint',
      formality: 'Informal',
      parent: 'SHL',
    });
    expect(r.rows[1]!.data.parent).toBeUndefined();
  });
  it('meldet fehlende Pflichtfelder, doppelte IDs und unbekannte Spalten', () => {
    const r = prepareDeliverables([
      { deliverable_id: 'DMS', name: 'Strategy' },
      { deliverable_id: 'DMS', name: 'Nochmal' },
      { name: 'Ohne ID' },
      { deliverable_id: 'X', name: 'x', owner: 'jemand' },
    ]);
    expect(r.errors).toEqual([
      'Unknown columns: owner',
      'Row 2: deliverable_id "DMS" occurs more than once in the file.',
      'Row 3: deliverable_id missing.',
    ]);
    expect(r.rows.map((x) => x.data.deliverable_id)).toEqual(['DMS', 'X']);
  });
});
