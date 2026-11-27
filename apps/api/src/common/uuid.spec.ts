import { describe, expect, it } from 'vitest';
import { isUuid, uuidv7 } from './uuid';

describe('uuidv7', () => {
  it('hat Version 7 und Variante 10xx', () => {
    const id = uuidv7();
    expect(isUuid(id)).toBe(true);
    expect(id[14]).toBe('7');
    expect('89ab').toContain(id[19]);
  });

  it('enthaelt den Zeitstempel in den ersten 48 Bit', () => {
    const ts = Date.UTC(2026, 10, 27, 12, 0, 0);
    const id = uuidv7(ts + 1_000_000); // sicher groesser als lastMs aus anderen Tests
    const ms = parseInt(id.replace(/-/g, '').slice(0, 12), 16);
    expect(ms).toBeGreaterThanOrEqual(ts);
  });

  it('ist streng monoton, auch bei vielen IDs in derselben Millisekunde', () => {
    const base = Date.now() + 10_000_000;
    const ids = Array.from({ length: 5000 }, () => uuidv7(base));
    const sorted = [...ids].sort();
    expect(ids).toEqual(sorted);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
