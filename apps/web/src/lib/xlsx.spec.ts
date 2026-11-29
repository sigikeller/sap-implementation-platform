import { describe, expect, it } from 'vitest';
import { buildXlsx, columnName, crc32, sheetName, xmlEscape } from './xlsx';

describe('xlsx', () => {
  it('berechnet CRC32 wie ueblich', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('benennt Spalten wie Excel', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });
  it('maskiert XML und entfernt Steuerzeichen', () => {
    expect(xmlEscape('a<b>&"c"\u0001')).toBe('a&lt;b&gt;&amp;&quot;c&quot;');
  });
  it('bereinigt Blattnamen', () => {
    expect(sheetName('a/b:c?'.padEnd(40, 'x')).length).toBeLessThanOrEqual(31);
    expect(sheetName('///')).toBe('Sheet1');
  });
  it('erzeugt ein ZIP mit den erwarteten Teilen', () => {
    const bytes = buildXlsx('Test', ['A', 'B'], [['x', 1], [null, true]]);
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('xl/worksheets/sheet1.xml');
    expect(text).toContain('<v>1</v>');
    expect(text).toContain('t="b"');
  });
});
