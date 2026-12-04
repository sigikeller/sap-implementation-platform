import { describe, expect, it } from 'vitest';
import { coerceText, emptyValue, fillDownWrites, fillWrites, moveCell, parseClipboard, parseDateText, pasteWrites, rectOf, toTsv } from './gridSelection';

const rows = ['r1', 'r2', 'r3', 'r4', 'r5'];
const cols = ['a', 'b', 'c'];
const data: Record<string, Record<string, unknown>> = {
  r1: { a: 'sandbox', b: 1 },
  r2: { a: 'development', b: 2 },
  r3: { a: null, b: 3 },
  r4: { a: null, b: 4 },
  r5: { a: null, b: 5 },
};
const valueAt = (r: string, c: string) => data[r]?.[c];

describe('Zellbereich', () => {
  it('Rechteck unabhaengig von der Richtung', () => {
    expect(rectOf({ anchor: { row: 'r3', col: 'b' }, focus: { row: 'r1', col: 'a' } }, rows, cols)).toEqual({ rows: ['r1', 'r2', 'r3'], cols: ['a', 'b'] });
    expect(rectOf({ anchor: { row: 'x', col: 'a' }, focus: { row: 'r1', col: 'a' } }, rows, cols)).toBeNull();
  });
  it('Zelle verschieben bleibt am Rand stehen', () => {
    expect(moveCell({ row: 'r1', col: 'a' }, -1, -1, rows, cols)).toEqual({ row: 'r1', col: 'a' });
    expect(moveCell({ row: 'r1', col: 'a' }, 2, 1, rows, cols)).toEqual({ row: 'r3', col: 'b' });
  });
});

describe('Zwischenablage', () => {
  it('liest Excel-Bloecke (mit Anfuehrungszeichen und abschliessendem Zeilenumbruch)', () => {
    expect(parseClipboard('A\tB\r\nC\t"D\nE"\r\n')).toEqual([
      ['A', 'B'],
      ['C', 'D\nE'],
    ]);
    expect(parseClipboard('')).toEqual([['']]);
  });
  it('schreibt TSV und schuetzt Sonderzeichen', () => {
    expect(toTsv([['a', 'b\tc'], ['"x"', '']])).toBe('a\t"b\tc"\n"""x"""\t');
  });
});

describe('Werte umwandeln', () => {
  const editor = { options: ['', 'sandbox', 'development'] };
  const label = (k: string) => ({ sandbox: 'Sandbox', development: 'Development' })[k] ?? k;
  it('Auswahlliste: Schluessel oder Bezeichnung, sonst ungueltig', () => {
    expect(coerceText(editor, 'Development', label)).toEqual({ ok: true, value: 'development' });
    expect(coerceText(editor, ' SANDBOX ', label)).toEqual({ ok: true, value: 'sandbox' });
    expect(coerceText(editor, '', label)).toEqual({ ok: true, value: '' });
    expect(coerceText(editor, 'Quality', label)).toEqual({ ok: false });
  });
  it('Zahl, Kaestchen, Grossbuchstaben, Datum', () => {
    expect(coerceText('number', '1 234,5')).toEqual({ ok: true, value: 1234.5 });
    expect(coerceText('number', 'abc')).toEqual({ ok: false });
    expect(coerceText('boolean', 'Ja')).toEqual({ ok: true, value: true });
    expect(coerceText('boolean', 'FALSE')).toEqual({ ok: true, value: false });
    expect(coerceText('upper', ' sd4 ')).toEqual({ ok: true, value: 'SD4' });
    expect(coerceText('date', '4.12.2026')).toEqual({ ok: true, value: '2026-12-04' });
    expect(parseDateText('2026-02-30')).toBeUndefined();
  });
  it('Leeren nur, wo erlaubt', () => {
    expect(emptyValue({ options: ['a'] })).toEqual({ ok: false });
    expect(emptyValue('number')).toEqual({ ok: true, value: null });
    expect(emptyValue('boolean')).toEqual({ ok: false });
  });
});

describe('Einfuegen und Ausfuellen', () => {
  it('ein Wert fuellt die ganze Markierung', () => {
    const w = pasteWrites([['x']], { rows: ['r2', 'r3', 'r4'], cols: ['a'] }, rows, cols);
    expect(w.map((x) => `${x.row}:${x.text}`)).toEqual(['r2:x', 'r3:x', 'r4:x']);
  });
  it('ein Block wird ab der Ecke eingesetzt und am Ende abgeschnitten', () => {
    const w = pasteWrites([['1', '2'], ['3', '4'], ['5', '6']], { rows: ['r4'], cols: ['b'] }, rows, cols);
    expect(w.map((x) => `${x.row}${x.col}=${x.text}`)).toEqual(['r4b=1', 'r4c=2', 'r5b=3', 'r5c=4']);
  });
  it('Ausfuellkaestchen nach unten wiederholt das Muster', () => {
    const { writes, rows: covered } = fillWrites({ rows: ['r1', 'r2'], cols: ['a'] }, 'r5', rows, valueAt);
    expect(writes.map((x) => `${x.row}=${String(x.value)}`)).toEqual(['r3=sandbox', 'r4=development', 'r5=sandbox']);
    expect(covered).toEqual(rows);
  });
  it('Ausfuellkaestchen nach oben', () => {
    const { writes } = fillWrites({ rows: ['r4'], cols: ['b'] }, 'r2', rows, valueAt);
    expect(writes.map((x) => `${x.row}=${String(x.value)}`)).toEqual(['r3=4', 'r2=4']);
  });
  it('Strg+D: erste Zeile nach unten, bei einer Zeile von oben', () => {
    expect(fillDownWrites({ rows: ['r1', 'r2', 'r3'], cols: ['a'] }, rows, valueAt).map((x) => `${x.row}=${String(x.value)}`)).toEqual(['r2=sandbox', 'r3=sandbox']);
    expect(fillDownWrites({ rows: ['r3'], cols: ['b'] }, rows, valueAt).map((x) => `${x.row}=${String(x.value)}`)).toEqual(['r3=2']);
    expect(fillDownWrites({ rows: ['r1'], cols: ['b'] }, rows, valueAt)).toEqual([]);
  });
});
