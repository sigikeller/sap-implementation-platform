/**
 * Gespeicherte Listenansichten (user_grid_layout.state) fuer die UI5-Tabelle (FioriGrid).
 * Ansichten aus der frueheren AG-Grid-Tabelle werden beim Laden umgerechnet, damit nichts verloren geht.
 */

export interface GridViewColumn {
  id: string;
  width?: number;
  hidden?: boolean;
}

export interface GridView {
  version: 2;
  /** Spalten in Anzeigereihenfolge (fehlende Spalten haengen hinten an) */
  columns: GridViewColumn[];
  sortBy: { id: string; desc: boolean }[];
  filters: { id: string; value: string }[];
  quick: string;
  /** Gruppierung (Spalten-IDs, erste = oberste Ebene); fehlt bei Ansichten ohne Gruppierung */
  groupBy?: string[];
}

export const EMPTY_VIEW: GridView = { version: 2, columns: [], sortBy: [], filters: [], quick: '' };

/** Spaltenzustand der AG-Grid-Tabelle (Auszug aus getColumnState()) */
interface AgColumnState {
  colId?: string;
  width?: number;
  hide?: boolean | null;
  sort?: 'asc' | 'desc' | null;
  sortIndex?: number | null;
}

/** Textfilter der AG-Grid-Tabelle; andere Filterarten (Zahl, Datum, Bedingungen) lassen sich nicht abbilden. */
function agFilterValue(model: unknown): string | null {
  if (!model || typeof model !== 'object') return null;
  const m = model as { filterType?: string; type?: string; filter?: unknown };
  if ((m.filterType === undefined || m.filterType === 'text') && (m.type === undefined || m.type === 'contains') && typeof m.filter === 'string' && m.filter !== '') {
    return m.filter;
  }
  if (m.filterType === 'number' && (m.type === undefined || m.type === 'equals') && typeof m.filter === 'number') return String(m.filter);
  return null;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Liest eine gespeicherte Ansicht (neues Format oder AG-Grid-Format); Unbekanntes wird ignoriert. */
export function toGridView(state: unknown): GridView {
  if (!isObject(state)) return EMPTY_VIEW;
  const quick = typeof state.quick === 'string' ? state.quick : '';

  if (state.version === 2) {
    const columns = Array.isArray(state.columns)
      ? state.columns.filter(isObject).flatMap((c) =>
          typeof c.id === 'string'
            ? [{ id: c.id, ...(typeof c.width === 'number' ? { width: c.width } : {}), ...(c.hidden === true ? { hidden: true } : {}) }]
            : [],
        )
      : [];
    const sortBy = Array.isArray(state.sortBy)
      ? state.sortBy.filter(isObject).flatMap((s) => (typeof s.id === 'string' ? [{ id: s.id, desc: s.desc === true }] : []))
      : [];
    const filters = Array.isArray(state.filters)
      ? state.filters.filter(isObject).flatMap((f) => (typeof f.id === 'string' && typeof f.value === 'string' ? [{ id: f.id, value: f.value }] : []))
      : [];
    const groupBy = Array.isArray(state.groupBy) ? state.groupBy.filter((g): g is string => typeof g === 'string') : [];
    return { version: 2, columns, sortBy, filters, quick, ...(groupBy.length ? { groupBy } : {}) };
  }

  // Frueheres Format der AG-Grid-Tabelle: { columns: ColumnState[], filter: FilterModel | null, quick }
  const agColumns = (Array.isArray(state.columns) ? state.columns : []).filter(isObject) as AgColumnState[];
  const columns: GridViewColumn[] = agColumns.flatMap((c) =>
    typeof c.colId === 'string'
      ? [{ id: c.colId, ...(typeof c.width === 'number' ? { width: Math.round(c.width) } : {}), ...(c.hide === true ? { hidden: true } : {}) }]
      : [],
  );
  const sortBy = agColumns
    .filter((c) => typeof c.colId === 'string' && (c.sort === 'asc' || c.sort === 'desc'))
    .sort((a, b) => (a.sortIndex ?? 0) - (b.sortIndex ?? 0))
    .map((c) => ({ id: c.colId as string, desc: c.sort === 'desc' }));
  const filters = isObject(state.filter)
    ? Object.entries(state.filter).flatMap(([id, model]) => {
        const value = agFilterValue(model);
        return value === null ? [] : [{ id, value }];
      })
    : [];
  return { version: 2, columns, sortBy, filters, quick };
}

/** Reihenfolge fuer die Tabelle: gespeicherte Spalten zuerst (nur bekannte), neue Spalten in ihrer Standardposition dahinter. */
export function columnOrderFor(view: GridView, knownIds: string[]): string[] {
  const known = new Set(knownIds);
  const saved = view.columns.map((c) => c.id).filter((id) => known.has(id));
  const rest = knownIds.filter((id) => !saved.includes(id));
  return [...saved, ...rest];
}

/** Gruppenzeilen haben kein original; nur Datenzeilen zaehlen, exportieren und bearbeiten. */
export type RowLike = { isGrouped?: boolean; depth?: number; subRows?: RowLike[]; original?: unknown; values: Record<string, unknown> };
export function leafRows<R extends RowLike>(rows: R[]): R[] {
  return rows.flatMap((r) => (r.isGrouped ? leafRows((r.subRows ?? []) as R[]) : [r]));
}
/** Datenzeilen der Tabelle: instance.rows enthaelt aufgeklappte Unterzeilen zusaetzlich, daher nur ab der obersten Ebene. */
export function tableLeafRows<R extends RowLike>(rows: R[]): R[] {
  return leafRows(rows.filter((r) => !r.depth));
}

/** Anzahl der Gruppierungsebenen, die die Werkzeugleiste anbietet (die Spaltenkoepfe erlauben weitere). */
export const GROUP_LEVELS = 3;

/**
 * Gruppierung auf Ebene `level` (0-basiert) setzen. `id` null entfernt diese und alle tieferen Ebenen.
 * Eine Spalte kommt nur einmal vor: wird sie auf einer Ebene gewaehlt, faellt sie aus den anderen heraus;
 * tiefere Ebenen bleiben sonst erhalten.
 */
export function setGroupLevel(groupBy: string[], level: number, id: string | null): string[] {
  const head = groupBy.slice(0, level);
  if (id === null) return head;
  const tail = groupBy.slice(level + 1);
  return [...head.filter((g) => g !== id), id, ...tail.filter((g) => g !== id)];
}

/** Anzahl der Auswahlfelder: belegte Ebenen plus eine freie, bis GROUP_LEVELS; mehr nur, wenn schon mehr belegt sind. */
export function groupLevelCount(groupBy: string[]): number {
  return Math.max(Math.min(groupBy.length + 1, GROUP_LEVELS), groupBy.length);
}

/**
 * Datenzeile fuer die Anzeige einer Gruppenzeile: Gruppen haben kein original, Formatierer mit Zeilenzugriff
 * (z. B. "Welle = Schluessel + Name") bekommen die erste Datenzeile der Gruppe (alle haben denselben Gruppenwert).
 */
export function groupRowOriginal(row: RowLike): unknown {
  return row.original ?? leafRows(row.subRows ?? [])[0]?.original;
}
