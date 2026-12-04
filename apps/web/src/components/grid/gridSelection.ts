/**
 * Zellbereich wie in Excel: markieren (Klick, Umschalt+Klick, Umschalt+Pfeil), Ausfuellkaestchen ziehen,
 * Strg+D (nach unten ausfuellen), Kopieren/Einfuegen (TSV, auch Bloecke aus Excel) und Entf (leeren).
 * Hier nur die reinen Hilfen (testbar); die Tabelle (FioriGrid) verbindet sie mit Maus, Tastatur und Zwischenablage.
 */
import { parseDelimited } from '../../import/tableImport';
import type { GridEditor } from './FioriGrid';

export interface CellRef {
  row: string;
  col: string;
}
export interface Selection {
  anchor: CellRef;
  focus: CellRef;
}
/** Rechteck in Anzeigereihenfolge: Zeilen-IDs und Spalten-IDs */
export interface Rect {
  rows: string[];
  cols: string[];
}

export const cellKey = (row: string, col: string) => `${row}\u0001${col}`;

/** Rechteck zwischen Anker und Fokus; null, wenn eine Zelle nicht (mehr) sichtbar ist. */
export function rectOf(sel: Selection, rowOrder: string[], colOrder: string[]): Rect | null {
  const r1 = rowOrder.indexOf(sel.anchor.row);
  const r2 = rowOrder.indexOf(sel.focus.row);
  const c1 = colOrder.indexOf(sel.anchor.col);
  const c2 = colOrder.indexOf(sel.focus.col);
  if (r1 < 0 || r2 < 0 || c1 < 0 || c2 < 0) return null;
  return {
    rows: rowOrder.slice(Math.min(r1, r2), Math.max(r1, r2) + 1),
    cols: colOrder.slice(Math.min(c1, c2), Math.max(c1, c2) + 1),
  };
}

/** Zelle um dr Zeilen und dc Spalten verschieben (am Rand bleibt sie stehen). */
export function moveCell(cell: CellRef, dr: number, dc: number, rowOrder: string[], colOrder: string[]): CellRef {
  const r = rowOrder.indexOf(cell.row);
  const c = colOrder.indexOf(cell.col);
  if (r < 0 || c < 0) return cell;
  const nr = Math.max(0, Math.min(rowOrder.length - 1, r + dr));
  const nc = Math.max(0, Math.min(colOrder.length - 1, c + dc));
  return { row: rowOrder[nr]!, col: colOrder[nc]! };
}

/** Text der Zwischenablage (Tabulator/Zeilen, auch mit Anfuehrungszeichen aus Excel) als Tabelle */
export function parseClipboard(text: string): string[][] {
  if (text === '') return [['']];
  const table = parseDelimited(text.replace(/\r?\n$/, ''), '\t');
  return table.length === 0 ? [['']] : table;
}

/** Tabelle als TSV fuer die Zwischenablage; Zellen mit Tab, Zeilenumbruch oder Anfuehrungszeichen in Anfuehrungszeichen */
export function toTsv(values: string[][]): string {
  const cell = (s: string) => (/[\t\r\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return values.map((r) => r.map(cell).join('\t')).join('\n');
}

const TRUE_WORDS = new Set(['true', '1', 'x', 'yes', 'ja', 'wahr', 'y', 'j', '✓', '✔']);
const FALSE_WORDS = new Set(['false', '0', '', 'no', 'nein', 'falsch', 'n', '-']);

/** Datum aus Text: 2026-12-04, 4.12.2026 oder 04/12/2026 (Tag zuerst); '' = leer; ungueltig = undefined */
export function parseDateText(text: string): string | undefined {
  const s = text.trim();
  if (s === '') return '';
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else {
    m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s);
    if (!m) return undefined;
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return undefined;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Eingefuegten Text in den Wert einer Spalte umwandeln. Auswahllisten nehmen den Schluessel oder die angezeigte
 * Bezeichnung (gross/klein egal), z. B. "Development" -> development. Ungueltig = { ok: false } (Zelle wird uebersprungen).
 */
export function coerceText(editor: GridEditor, text: string, labelOf?: (key: string) => string): { ok: true; value: unknown } | { ok: false } {
  const s = text.trim();
  if (typeof editor === 'object') {
    const opts = editor.options;
    const lower = s.toLowerCase();
    const hit =
      opts.find((o) => o === s) ??
      opts.find((o) => o.toLowerCase() === lower) ??
      (labelOf ? opts.find((o) => o !== '' && labelOf(o).trim().toLowerCase() === lower) : undefined);
    if (hit !== undefined) return { ok: true, value: hit };
    return { ok: false };
  }
  switch (editor) {
    case 'upper':
      return { ok: true, value: s.toUpperCase() };
    case 'number': {
      if (s === '') return { ok: true, value: null };
      const n = Number(s.replace(/\s/g, '').replace(',', '.'));
      return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
    }
    case 'boolean': {
      const l = s.toLowerCase();
      if (TRUE_WORDS.has(l)) return { ok: true, value: true };
      if (FALSE_WORDS.has(l)) return { ok: true, value: false };
      return { ok: false };
    }
    case 'date': {
      const d = parseDateText(s);
      return d === undefined ? { ok: false } : { ok: true, value: d };
    }
    case 'longtext':
      return { ok: true, value: text };
    default:
      return { ok: true, value: s };
  }
}

/** Leerer Wert einer Spalte (Entf); Auswahllisten ohne leeren Eintrag und Kaestchen lassen sich nicht leeren. */
export function emptyValue(editor: GridEditor): { ok: true; value: unknown } | { ok: false } {
  if (typeof editor === 'object') return editor.options.includes('') ? { ok: true, value: '' } : { ok: false };
  if (editor === 'boolean') return { ok: false };
  return { ok: true, value: editor === 'number' ? null : '' };
}

export interface CellWrite {
  row: string;
  col: string;
  /** Text (Einfuegen, wird umgewandelt) oder Rohwert (Ausfuellen, wird uebernommen) */
  text?: string;
  value?: unknown;
}

/**
 * Einfuegen: ein einzelner Wert fuellt das ganze markierte Rechteck; ein Block wird ab der linken oberen Ecke
 * eingesetzt (wie Excel), ueber das Rechteck hinaus, soweit Zeilen und Spalten vorhanden sind.
 * Ist das Rechteck ein Vielfaches des Blocks, wird der Block wiederholt.
 */
export function pasteWrites(clip: string[][], rect: Rect, rowOrder: string[], colOrder: string[]): CellWrite[] {
  const h = clip.length;
  const w = Math.max(...clip.map((r) => r.length));
  const top = rowOrder.indexOf(rect.rows[0]!);
  const left = colOrder.indexOf(rect.cols[0]!);
  const repeat = rect.rows.length % h === 0 && rect.cols.length % w === 0;
  const rows = repeat ? rect.rows.length : h;
  const cols = repeat ? rect.cols.length : w;
  const out: CellWrite[] = [];
  for (let i = 0; i < rows; i++) {
    const row = rowOrder[top + i];
    if (row === undefined) break;
    for (let j = 0; j < cols; j++) {
      const col = colOrder[left + j];
      if (col === undefined) break;
      out.push({ row, col, text: clip[i % h]![j % w] ?? '' });
    }
  }
  return out;
}

/**
 * Ausfuellen (Ausfuellkaestchen bis zur Zeile `to`): die Werte des Rechtecks werden je Spalte nach unten
 * (bzw. nach oben) wiederholt. `valueAt` liefert den Rohwert einer Zelle.
 */
export function fillWrites(rect: Rect, to: string, rowOrder: string[], valueAt: (row: string, col: string) => unknown): { writes: CellWrite[]; rows: string[] } {
  const top = rowOrder.indexOf(rect.rows[0]!);
  const bottom = rowOrder.indexOf(rect.rows[rect.rows.length - 1]!);
  const target = rowOrder.indexOf(to);
  const n = rect.rows.length;
  const writes: CellWrite[] = [];
  if (target > bottom) {
    for (let i = bottom + 1; i <= target; i++) {
      const src = rect.rows[(i - top) % n]!;
      for (const col of rect.cols) writes.push({ row: rowOrder[i]!, col, value: valueAt(src, col) });
    }
    return { writes, rows: rowOrder.slice(top, target + 1) };
  }
  if (target >= 0 && target < top) {
    for (let i = top - 1; i >= target; i--) {
      const src = rect.rows[(((i - bottom) % n) + n) % n]!;
      for (const col of rect.cols) writes.push({ row: rowOrder[i]!, col, value: valueAt(src, col) });
    }
    return { writes, rows: rowOrder.slice(target, bottom + 1) };
  }
  return { writes, rows: rect.rows };
}

/** Strg+D: erste Zeile des Rechtecks nach unten; bei nur einer Zeile den Wert der Zeile darueber uebernehmen (wie Excel). */
export function fillDownWrites(rect: Rect, rowOrder: string[], valueAt: (row: string, col: string) => unknown): CellWrite[] {
  if (rect.rows.length > 1) {
    const src = rect.rows[0]!;
    return rect.rows.slice(1).flatMap((row) => rect.cols.map((col) => ({ row, col, value: valueAt(src, col) })));
  }
  const above = rowOrder[rowOrder.indexOf(rect.rows[0]!) - 1];
  if (above === undefined) return [];
  return rect.cols.map((col) => ({ row: rect.rows[0]!, col, value: valueAt(above, col) }));
}
