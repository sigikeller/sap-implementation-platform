import { describe, expect, it } from 'vitest';
import { parentRefFor } from './DeliverablesTab';
import { matchColumns } from '../../import/mappingImport';
import { STRUCTURE_IMPORT } from '../../import/importSpecs';
import { DICTIONARIES } from '../../lib/i18n';

describe('parentRefFor', () => {
  const rows = [
    { id: 'a', deliverable_id: 'SHL' },
    { id: 'b', deliverable_id: 'DMOC' },
  ];
  it('loest die Deliverable-ID auf, leer = kein Parent, unbekannt = undefined', () => {
    expect(parentRefFor(rows, 'SHL')).toBe('a');
    expect(parentRefFor(rows, '')).toBeNull();
    expect(parentRefFor(rows, null)).toBeNull();
    expect(parentRefFor(rows, 'XYZ')).toBeUndefined();
  });
});

describe('Import der Deliverables: Spaltenueberschriften der Vorlage', () => {
  it('erkennt alle Spalten, auch "Fromality"', () => {
    const headers = ['Area', 'Deliverable ID', 'Deliverable Name', 'Deliverable Description', 'Document Type', 'Store Location', 'Parent ID', 'Template', 'Fromality', 'Note'];
    expect(matchColumns(headers, DICTIONARIES, STRUCTURE_IMPORT.deliverables)).toEqual([
      'area',
      'deliverable_id',
      'name',
      'description',
      'document_type',
      'store_location',
      'parent',
      'template',
      'formality',
      'note',
    ]);
  });
});
