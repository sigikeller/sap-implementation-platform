import { describe, expect, it } from 'vitest';
import { hasSystemRole, systemsWithRole } from './systemRoles';

describe('hasSystemRole', () => {
  it('Quellsystem: Typ enthaelt "source" (wie LIKE)', () => {
    expect(hasSystemRole('source', 'source')).toBe(true);
    expect(hasSystemRole('source', 'SOURCE_TARGET')).toBe(true);
    expect(hasSystemRole('source', 'target')).toBe(false);
    expect(hasSystemRole('source', 'other')).toBe(false);
    expect(hasSystemRole('source', null)).toBe(false);
  });
  it('Zielsystem: Typ enthaelt "target"', () => {
    expect(hasSystemRole('target', 'target')).toBe(true);
    expect(hasSystemRole('target', 'source_target')).toBe(true);
    expect(hasSystemRole('target', 'source')).toBe(false);
  });
  it('beruecksichtigt auch die Bezeichnung (Schluessel ohne Rollenwort)', () => {
    expect(hasSystemRole('source', 'both', 'Source and Target')).toBe(true);
    expect(hasSystemRole('target', 'both', 'Source and Target')).toBe(true);
  });
});

describe('systemsWithRole', () => {
  const systems = [
    { system_id: 'ECC', system_type: 'source' },
    { system_id: 'S4', system_type: 'target' },
    { system_id: 'BW', system_type: 'source_target' },
    { system_id: 'SLT', system_type: 'other' },
  ];
  it('filtert Quell- und Zielsysteme', () => {
    expect(systemsWithRole(systems, 'source').map((s) => s.system_id)).toEqual(['ECC', 'BW']);
    expect(systemsWithRole(systems, 'target').map((s) => s.system_id)).toEqual(['S4', 'BW']);
  });
});
