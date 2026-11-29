/**
 * Tabellen einlesen ohne zusaetzliche Abhaengigkeit: CSV/TSV (auch aus der Zwischenablage, z. B. aus Excel kopiert)
 * und XLSX (erstes Blatt). Ergebnis ist immer eine Liste von Zeilen mit Text-Zellen, die erste Zeile ist die Kopfzeile.
 * Hinweis XLSX: Datumszellen liefert Excel als Zahl; fuer Datumswerte im Import Textformat verwenden.
 */
export type Table = string[][];

/** Trennzeichen aus der ersten Zeile erraten: Tabulator (Excel-Kopie), Semikolon (Excel Deutsch) oder Komma. */
export function detectDelimiter(text: string): string {
  const first = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? '';
  let best = ',';
  let bestCount = 0;
  for (const d of ['\t', ';', ',']) {
    // Zeichen in Anfuehrungszeichen nicht mitzaehlen
    let inQuotes = false;
    let count = 0;
    for (const ch of first) {
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === d && !inQuotes) count++;
    }
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

/** CSV/TSV lesen: Anfuehrungszeichen, doppelte Anfuehrungszeichen als Maskierung, Zeilenumbrueche in Zellen, CRLF/LF. */
export function parseDelimited(text: string, delimiter?: string): Table {
  const src = text.replace(/^﻿/, '');
  const d = delimiter ?? detectDelimiter(src);
  const rows: Table = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === d) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return dropEmptyRows(rows);
}

function dropEmptyRows(rows: Table): Table {
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// ---------------------------------------------------------------------------------------------
// XLSX
// ---------------------------------------------------------------------------------------------

const decoder = new TextDecoder('utf-8');

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, e: string) => {
    if (e === 'amp') return '&';
    if (e === 'lt') return '<';
    if (e === 'gt') return '>';
    if (e === 'quot') return '"';
    if (e === 'apos') return "'";
    const code = e.startsWith('#x') ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  });
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Alle Eintraege einer ZIP-Datei lesen (gespeichert oder deflate), Namen -> Bytes. */
export async function readZip(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('Keine gültige XLSX-Datei (ZIP nicht erkannt).');
  const count = view.getUint16(end + 10, true);
  let pos = view.getUint32(end + 16, true);
  const files = new Map<string, Uint8Array>();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(pos, true) !== 0x02014b50) throw new Error('Beschädigte XLSX-Datei.');
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const raw = bytes.subarray(start, start + compSize);
    if (method === 0) files.set(name, raw);
    else if (method === 8) files.set(name, await inflateRaw(raw));
    else throw new Error('Nicht unterstützte Kompression in der XLSX-Datei.');
  }
  return files;
}

const attr = (tag: string, name: string): string | undefined => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];

/** Spaltenbuchstaben in Index: A -> 0, AA -> 26. */
export function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function textOf(xml: string): string {
  const cleaned = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let out = '';
  for (const m of cleaned.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) out += m[1];
  return decodeEntities(out);
}

/** Erstes Blatt einer XLSX-Datei als Tabelle (Text-Zellen). */
export async function readXlsx(buffer: ArrayBuffer): Promise<Table> {
  const files = await readZip(buffer);
  const read = (name: string) => {
    const f = files.get(name);
    return f ? decoder.decode(f) : undefined;
  };

  // erstes Blatt ueber Arbeitsmappe + Beziehungen finden, sonst sheet1.xml
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const workbook = read('xl/workbook.xml');
  const rels = read('xl/_rels/workbook.xml.rels');
  if (workbook && rels) {
    const firstSheet = /<sheet\b[^>]*>/.exec(workbook)?.[0];
    const rid = firstSheet ? (attr(firstSheet, 'r:id') ?? attr(firstSheet, 'id')) : undefined;
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      if (rid && attr(m[0], 'Id') === rid) {
        const target = attr(m[0], 'Target');
        if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
      }
    }
  }
  const sheet = read(sheetPath);
  if (!sheet) throw new Error('Kein Tabellenblatt in der XLSX-Datei gefunden.');

  const shared: string[] = [];
  const sst = read('xl/sharedStrings.xml');
  if (sst) for (const m of sst.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]!));

  const rows: Table = [];
  for (const rowMatch of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const c of rowMatch[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1]!, 'r') ?? '';
      const type = attr(c[1]!, 't');
      const body = c[2] ?? '';
      const col = columnIndex(/^[A-Za-z]+/.exec(ref)?.[0] ?? 'A');
      let value = '';
      if (type === 'inlineStr') value = textOf(body);
      else {
        const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1];
        if (v !== undefined) {
          if (type === 's') value = shared[Number(v)] ?? '';
          else if (type === 'b') value = v === '1' ? 'true' : 'false';
          else value = decodeEntities(v);
        }
      }
      while (cells.length < col) cells.push('');
      cells[col] = value;
    }
    rows.push(cells);
  }
  return dropEmptyRows(rows);
}

/** Datei nach Endung einlesen: .xlsx oder Text (csv, tsv, txt). */
export async function readTableFile(file: File): Promise<Table> {
  if (/\.xlsx$/i.test(file.name)) return readXlsx(await file.arrayBuffer());
  if (/\.xls$/i.test(file.name)) throw new Error('Das alte Format .xls wird nicht unterstützt. Bitte als .xlsx oder CSV speichern.');
  return parseDelimited(await file.text());
}

/** Vergleichsform fuer Spaltenueberschriften: Kleinbuchstaben, ohne Akzente, nur Buchstaben und Ziffern. */
export function normHeader(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}
