import { describe, expect, it } from 'vitest';
import { normalizeClient } from './SystemDetailsTab';

describe('normalizeClient', () => {
  it('fuellt auf drei Stellen auf', () => {
    expect(normalizeClient('60')).toBe('060');
    expect(normalizeClient(' 130 ')).toBe('130');
    expect(normalizeClient('0')).toBe('000');
  });
  it('lehnt ungueltige Werte ab', () => {
    for (const v of ['', '1000', 'abc', '1a']) expect(normalizeClient(v)).toBeNull();
  });
});
