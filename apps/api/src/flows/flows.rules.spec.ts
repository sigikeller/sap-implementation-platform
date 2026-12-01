import { describe, expect, it } from 'vitest';
import { flowImportSchema, prepareFlowImport, roleResolver } from './flows.rules';
import { executionSchema, flowCreateSchema, stepCreateSchema, taskPatchSchema } from './flows.schemas';

describe('Import der Tasks eines Process Flow', () => {
  it('liest die Spalten der Vorlage; Kurzformen wie "Prep." werden zu Schluesseln', () => {
    const r = prepareFlowImport([
      { step: 'Prep.', step_name: 'Preparation', task_no: '1', task: 'Build complete', team: 'ETL Team', classification: 'O - Optional' },
      { step: 'extr.', task_no: '4', task: 'Execute Extract Job', team: 'IT', predecessors: '1; 1, 2' },
    ]);
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => [x.step, x.task_no, x.predecessors])).toEqual([
      ['PREP', 1, undefined],
      ['EXTR', 4, [1, 2]],
    ]);
  });
  it('meldet fehlende Pflichtfelder, falsche Nummern, Doppelte und Selbstbezug', () => {
    const r = prepareFlowImport([
      { step: 'LOAD', task: 'ohne Nummer' },
      { step: 'LOAD', task_no: 'x', task: 'A' },
      { step: 'LOAD', task_no: '5', task: 'B' },
      { step: 'LOAD', task_no: '5', task: 'C' },
      { step: 'LOAD', task_no: '6', task: 'D', predecessors: '6' },
      { step: 'LOAD', task_no: '7', task: 'E', predecessors: 'drei' },
      { step: 'L#', task_no: '8', task: 'F' },
      { foo: '1' },
    ]);
    expect(r.errors).toEqual([
      'Unknown columns: foo',
      'Row 1: task_no missing.',
      'Row 2: task_no "x" is not a whole number from 1 to 9999.',
      'Row 4: task_no 5 occurs more than once in the file.',
      'Row 5: a task cannot be its own predecessor.',
      'Row 6: predecessors "drei" must be task numbers, e.g. "3, 4".',
      'Row 7: step "L#": Step key: max. 20 characters capital A-Z 0-9 _ -',
    ]);
  });
  it('findet Rollen ueber Schluessel oder Namen', () => {
    const find = roleResolver([
      { id: '1', key: 'ETL_TEAM', name: 'ETL Team' },
      { id: '2', key: 'FDO', name: 'Functional Data Owner' },
    ]);
    expect([find('ETL Team'), find('etl_team'), find('fdo'), find('Functional Data Owner'), find('BDO')]).toEqual(['1', '1', '2', '2', undefined]);
  });
  it('Anfrage: mindestens eine Zeile, Obergrenze', () => {
    expect(flowImportSchema.safeParse({ rows: [] }).success).toBe(false);
    expect(flowImportSchema.parse({ rows: [{ a: 'b' }] }).dry_run).toBe(false);
  });
});

describe('Process Flow Schemas', () => {
  it('Schritt-Schluessel in Grossbuchstaben, hoechstens 20 Zeichen', () => {
    expect(stepCreateSchema.parse({ step_key: 'extr', name: 'Extraction' }).step_key).toBe('EXTR');
    expect(stepCreateSchema.safeParse({ step_key: 'A'.repeat(21), name: 'x' }).success).toBe(false);
  });
  it('Ablauf im Projekt standardmaessig aus der Vorlage', () => {
    expect(flowCreateSchema.parse({ approach: 'FILE' }).from_template).toBe(true);
  });
  it('Task-Aenderung braucht ein Feld; Vorgaenger als UUIDs', () => {
    expect(taskPatchSchema.safeParse({}).success).toBe(false);
    expect(taskPatchSchema.safeParse({ predecessor_ids: ['kein-uuid'] }).success).toBe(false);
    expect(taskPatchSchema.parse({ is_active: false })).toEqual({ is_active: false });
  });
  it('Ausfuehrung: Verweise als UUID, mindestens Status, Datum oder Notiz', () => {
    const ids = { load_cycle_id: '01900000-0000-7000-8000-000000000001', migration_object_id: '01900000-0000-7000-8000-000000000002', flow_task_id: '01900000-0000-7000-8000-000000000003' };
    expect(executionSchema.safeParse(ids).success).toBe(false);
    expect(executionSchema.parse({ ...ids, status_key: 'done', actual_date: '2026-12-01' }).status_key).toBe('done');
    expect(executionSchema.safeParse({ ...ids, actual_date: '01.12.2026' }).success).toBe(false);
  });
});
