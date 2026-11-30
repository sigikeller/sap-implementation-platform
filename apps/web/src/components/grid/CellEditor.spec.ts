import { describe, expect, it } from 'vitest';
import { parseNumberInput } from './CellEditor';

describe('parseNumberInput', () => {
  it('liest Zahlen, auch mit Komma', () => {
    expect(parseNumberInput('42')).toBe(42);
    expect(parseNumberInput(' 3,5 ')).toBe(3.5);
  });
  it('leer bedeutet leeren (null)', () => {
    expect(parseNumberInput('  ')).toBeNull();
  });
  it('ungueltige Eingabe ergibt undefined (nicht speichern)', () => {
    expect(parseNumberInput('abc')).toBeUndefined();
  });
});
