import { describe, expect, it } from 'vitest';
import { layoutFlow } from './ProcessFlow';
import { statusState, isClosed } from '../../features/flows/FlowRuns';
import { classificationState } from '../../features/flows/FlowDesigner';

const lanes = [
  { id: 'A', label: 'A', icon: '1' },
  { id: 'B', label: 'B', icon: '2' },
];
const node = (id: string, laneId: string, children: string[] = []) => ({ id, laneId, title: id, texts: [], state: 'Planned' as const, stateText: '', children });

describe('Layout des Process Flow', () => {
  it('Nachfolger in der naechsten Spalte auf gleicher Hoehe, in derselben Spalte darunter', () => {
    const placed = layoutFlow(lanes, [node('1', 'A', ['2', '3']), node('2', 'A'), node('3', 'B')]);
    const at = Object.fromEntries(placed.map((p) => [p.node.id, [p.lane, p.row]]));
    expect(at).toEqual({ '1': [0, 0], '2': [0, 1], '3': [1, 0] });
  });
  it('parallele Tasks in einer Spalte belegen verschiedene Zeilen; unbekannte Spalten werden ausgelassen', () => {
    const placed = layoutFlow(lanes, [node('1', 'A', ['2', '3']), node('2', 'B'), node('3', 'B'), node('x', 'Z')]);
    expect(placed.map((p) => [p.node.id, p.row])).toEqual([
      ['1', 0],
      ['2', 0],
      ['3', 1],
    ]);
  });
});

describe('Farben', () => {
  it('Status und Klassifizierung', () => {
    expect(['done', 'in_progress', 'blocked', 'skipped', 'planned', 'eigener'].map(statusState)).toEqual(['Positive', 'Critical', 'Negative', 'Neutral', 'Planned', 'Planned']);
    expect([isClosed('done'), isClosed('skipped'), isClosed('in_progress')]).toEqual([true, true, false]);
    expect(['M', 'O', 'C', null].map(classificationState)).toEqual(['Neutral', 'Planned', 'Critical', 'Neutral']);
  });
});
