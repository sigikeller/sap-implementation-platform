import { describe, expect, it } from 'vitest';
import { columnOrderFor, EMPTY_VIEW, groupLevelCount, groupRowOriginal, setGroupLevel, tableLeafRows, toGridView } from './gridLayout';

describe('toGridView', () => {
  it('liefert bei Unbekanntem die leere Ansicht', () => {
    expect(toGridView(null)).toEqual(EMPTY_VIEW);
    expect(toGridView('x')).toEqual(EMPTY_VIEW);
    expect(toGridView([])).toEqual(EMPTY_VIEW);
  });

  it('liest das neue Format und verwirft ungueltige Eintraege', () => {
    const view = toGridView({
      version: 2,
      columns: [{ id: 'name', width: 200 }, { id: 'status', hidden: true }, { width: 50 }, 'x'],
      sortBy: [{ id: 'name', desc: true }, { desc: false }],
      filters: [{ id: 'name', value: 'Welle' }, { id: 'x', value: 3 }],
      quick: 'q',
    });
    expect(view).toEqual({
      version: 2,
      columns: [{ id: 'name', width: 200 }, { id: 'status', hidden: true }],
      sortBy: [{ id: 'name', desc: true }],
      filters: [{ id: 'name', value: 'Welle' }],
      quick: 'q',
    });
  });

  it('rechnet Ansichten der AG-Grid-Tabelle um (Reihenfolge, Breite, ausgeblendet, Sortierung, Textfilter)', () => {
    const view = toGridView({
      columns: [
        { colId: 'name', width: 220.6, hide: false, sort: 'desc', sortIndex: 1 },
        { colId: 'wave_id', width: 160, hide: null, sort: 'asc', sortIndex: 0 },
        { colId: 'status_key', width: 120, hide: true, sort: null },
      ],
      filter: {
        name: { filterType: 'text', type: 'contains', filter: 'Go' },
        sequence_no: { filterType: 'number', type: 'equals', filter: 2 },
        planned_golive: { filterType: 'date', type: 'inRange', dateFrom: '2026-01-01' },
        status_key: { filterType: 'text', operator: 'OR', conditions: [] },
      },
      quick: 'abc',
    });
    expect(view).toEqual({
      version: 2,
      columns: [
        { id: 'name', width: 221 },
        { id: 'wave_id', width: 160 },
        { id: 'status_key', width: 120, hidden: true },
      ],
      sortBy: [
        { id: 'wave_id', desc: false },
        { id: 'name', desc: true },
      ],
      filters: [
        { id: 'name', value: 'Go' },
        { id: 'sequence_no', value: '2' },
      ],
      quick: 'abc',
    });
  });
});

describe('columnOrderFor', () => {
  it('nimmt gespeicherte Spalten zuerst, ignoriert entfernte und haengt neue hinten an', () => {
    const view = { ...EMPTY_VIEW, columns: [{ id: 'c' }, { id: 'weg' }, { id: 'a' }] };
    expect(columnOrderFor(view, ['a', 'b', 'c', 'd'])).toEqual(['c', 'a', 'b', 'd']);
  });
});

describe('toGridView groupBy', () => {
  it('liest die Gruppierung und verwirft ungueltige Eintraege', () => {
    expect(toGridView({ version: 2, columns: [], sortBy: [], filters: [], quick: '', groupBy: ['target_section', 3, 'source_table'] }).groupBy).toEqual([
      'target_section',
      'source_table',
    ]);
  });
  it('laesst groupBy ohne Gruppierung weg', () => {
    expect(toGridView({ version: 2, columns: [], sortBy: [], filters: [], quick: '', groupBy: [] })).not.toHaveProperty('groupBy');
  });
});

describe('tableLeafRows', () => {
  it('zaehlt bei aufgeklappten Gruppen jede Datenzeile genau einmal', () => {
    const a = { depth: 1, values: {} };
    const b = { depth: 1, values: {} };
    const c = { depth: 0, values: {} };
    const group = { depth: 0, isGrouped: true, subRows: [a, b], values: {} };
    // instance.rows: Gruppe, ihre aufgeklappten Zeilen, dann eine ungruppierte Zeile
    expect(tableLeafRows([group, a, b, c])).toEqual([a, b, c]);
  });
});

describe('setGroupLevel', () => {
  it('setzt und ersetzt Ebenen', () => {
    expect(setGroupLevel([], 0, 'a')).toEqual(['a']);
    expect(setGroupLevel(['a'], 1, 'b')).toEqual(['a', 'b']);
    expect(setGroupLevel(['a', 'b'], 2, 'c')).toEqual(['a', 'b', 'c']);
    expect(setGroupLevel(['a', 'b', 'c'], 1, 'd')).toEqual(['a', 'd', 'c']);
  });

  it('entfernt eine Ebene samt tieferen Ebenen', () => {
    expect(setGroupLevel(['a', 'b', 'c'], 1, null)).toEqual(['a']);
    expect(setGroupLevel(['a', 'b', 'c'], 0, null)).toEqual([]);
  });

  it('fuehrt jede Spalte nur einmal', () => {
    expect(setGroupLevel(['a', 'b', 'c'], 0, 'c')).toEqual(['c', 'b']);
    expect(setGroupLevel(['a', 'b', 'c'], 2, 'a')).toEqual(['b', 'a']);
  });
});

describe('groupLevelCount', () => {
  it('bietet eine freie Ebene bis hoechstens drei an', () => {
    expect(groupLevelCount([])).toBe(1);
    expect(groupLevelCount(['a'])).toBe(2);
    expect(groupLevelCount(['a', 'b'])).toBe(3);
    expect(groupLevelCount(['a', 'b', 'c'])).toBe(3);
    expect(groupLevelCount(['a', 'b', 'c', 'd'])).toBe(4);
  });
});

describe('groupRowOriginal', () => {
  it('liefert die erste Datenzeile einer (verschachtelten) Gruppe', () => {
    const a = { depth: 2, original: { id: 'a' }, values: {} };
    const inner = { depth: 1, isGrouped: true, subRows: [a], values: {} };
    const outer = { depth: 0, isGrouped: true, subRows: [inner], values: {} };
    expect(groupRowOriginal(outer)).toEqual({ id: 'a' });
    expect(groupRowOriginal(a)).toEqual({ id: 'a' });
    expect(groupRowOriginal({ isGrouped: true, subRows: [], values: {} })).toBeUndefined();
  });
});
