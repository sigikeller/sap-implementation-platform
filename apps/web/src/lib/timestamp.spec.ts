import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatTimestamp } from './timestamp';

describe('formatTimestamp', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('zeigt Ortszeit mit Abstand zu UTC', () => {
    const s = formatTimestamp('2026-12-04T16:29:59.603Z');
    expect(s).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} [+-]\d{2}:\d{2}$/);
    // zurueckrechnen: Ortszeit minus Abstand = UTC
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) ([+-])(\d{2}):(\d{2})$/.exec(s)!;
    const local = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
    const offset = (m[6] === '+' ? 1 : -1) * (+m[7]! * 60 + +m[8]!) * 60000;
    expect(new Date(local - offset).toISOString()).toBe('2026-12-04T16:29:00.000Z');
  });
  it('leer bleibt leer, Unlesbares unveraendert', () => {
    expect(formatTimestamp(null)).toBe('');
    expect(formatTimestamp('')).toBe('');
    expect(formatTimestamp('kein Datum')).toBe('kein Datum');
  });
});
