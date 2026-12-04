import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AnalyticalTable } from '@ui5/webcomponents-react/AnalyticalTable';
import type { AnalyticalTableCellInstance, AnalyticalTableColumnDefinition, AnalyticalTableInstance, ReactTableHooks } from '@ui5/webcomponents-react/AnalyticalTable';
import { useStickyColumns } from '@ui5/webcomponents-react/AnalyticalTableHooks';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Input } from '@ui5/webcomponents-react/Input';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { ROW_HEIGHTS, RowDensity, setRowDensity, useRowDensity } from '../../lib/gridDensity';
import { optionValue } from '../../lib/ui5';
import { Cell as XlsxCell, downloadXlsx } from '../../lib/xlsx';
import { CommentsDialog } from '../comments/CommentsDialog';
import { DocumentsDialog } from '../documents/DocumentsDialog';
import { ColumnChooser } from './ColumnChooser';
import { columnOrderFor, GridView, groupRowOriginal, leafRows, RowLike, tableLeafRows, toGridView } from './gridLayout';
import { GridLayouts, LayoutState } from './GridLayouts';
import { CellEditor } from './CellEditor';

/**
 * Bearbeitungsart einer Spalte; ohne Angabe ist die Spalte nicht bearbeitbar. 'boolean' zeigt ein Kaestchen (Klick aendert),
 * 'upper' ist Text in Grossbuchstaben (fachliche Schluessel), 'longtext' oeffnet ein Fenster mit mehrzeiligem Text (Notiz).
 */
export type GridEditor = 'text' | 'upper' | 'longtext' | 'number' | 'date' | 'boolean' | { options: string[] };

/** Spalte der UI5-Tabelle. `field` ist zugleich die Spalten-ID (auch in gespeicherten Ansichten). */
/** Gruppe von Spalten im Tabellenkopf: Titel, Hintergrund und Akzentfarbe (Linie oben, Titelfarbe) */
export interface GridHeaderGroup {
  key: string;
  label: string;
  background: string;
  accent: string;
}

/** Spaltenkopf mit Gruppentitel (klein, in Akzentfarbe) ueber dem Spaltennamen */
function GroupedHeader({ group, text }: { group: GridHeaderGroup; text: string }) {
  return (
    <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15, minWidth: 0 }}>
      <span style={{ fontSize: '0.6875rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.03em', color: group.accent, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {group.label}
      </span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</span>
    </span>
  );
}

export interface GridColumn<T> {
  field: string;
  headerName: string;
  editor?: GridEditor;
  /** Wert aus der Zeile berechnen (Standard: row[field]); gilt fuer Anzeige, Sortieren, Filtern und Export */
  valueGetter?: (row: T) => unknown;
  /** Geaenderte Zeile nach dem Bearbeiten (Standard: { ...row, [field]: value }) */
  valueSetter?: (row: T, value: unknown) => T;
  /** Anzeige (Sortieren, Filtern und Export nutzen den Rohwert) */
  format?: (value: unknown, row: T) => string;
  /** Eigener Zellinhalt (z. B. Knopf); die Spalte ist dann nicht sortier- und filterbar */
  render?: (row: T) => ReactNode;
  /** Zusaetzliche Gestaltung des Zellinhalts, z. B. Hintergrundfarbe nach Wert */
  cellStyle?: (value: unknown, row: T) => CSSProperties | undefined;
  /** Als Link darstellen (fuer Spalten, deren Klick etwas oeffnet) */
  link?: boolean;
  align?: 'start' | 'end';
  /** Spalte beim waagrechten Scrollen festhalten */
  pinned?: boolean;
  /** Spaltengruppe: farbiger Kopf mit kleinem Gruppentitel ueber dem Spaltennamen (z. B. Source / Target im Mapping) */
  headerGroup?: GridHeaderGroup;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  sortable?: boolean;
  filterable?: boolean;
}

/** Kommentar-Log je Zeile: Spalte mit Anzahl, Klick oeffnet das Log. Zeilen brauchen eine Eigenschaft `id` (Datensatz-ID). */
export interface GridComments<T = unknown> {
  /** Datensatzart = Tabellenname, z. B. 'wave', 'migration_scope' */
  entityType: string;
  /** Projekt der Zeilen; ohne Angabe pro Zeile ueber projectIdOf (dann ohne Anzahl) */
  projectId?: string;
  projectIdOf?: (row: T) => string;
  /** Recht comments.write */
  canWrite: boolean;
  /** Titel im Fenster */
  titleOf?: (row: T) => string;
  /** Dokument-Links je Zeile anzeigen (Spalte 📎); Wert = Recht documents.write. Ohne Angabe keine Spalte. */
  canWriteDocuments?: boolean;
}

interface FioriGridProps<T> {
  rows: T[];
  columns: GridColumn<T>[];
  comments?: GridComments<T>;
  /** Eindeutige ID einer Zeile; haelt Sortierung, Filter und Bearbeitung beim Neuladen stabil. */
  getRowId?: (row: T) => string;
  /**
   * Wert einer Zelle wurde geaendert (nur bei geaendertem Wert). `row` ist die bereits geaenderte Zeile, die die Tabelle
   * bis zum naechsten Laden anzeigt; `value` der neue Wert (leere Eingabe = '' bzw. null bei Zahlen).
   */
  onCellEdit?: (row: T, field: string, value: unknown) => void;
  /** Klick in eine Zelle; colId nennt die Spalte (Doppelklick bleibt fuer das Bearbeiten frei). */
  onRowClicked?: (row: T, colId?: string) => void;
  onArchive?: (row: T) => void;
  onRestore?: (row: T) => void;
  onDelete?: (row: T) => void;
  trash?: boolean;
  onTrashChange?: (value: boolean) => void;
  readOnly?: boolean;
  exportName?: string;
  gridKey?: string;
  /** Gruppierung der Standardansicht (Spalten-IDs), z. B. ['target_section'] */
  defaultGroupBy?: string[];
}

/** Was die Zellen brauchen; ueber einen Kontext, damit sich die (memoisierten) Spalten nicht bei jeder Aenderung neu bilden. */
interface GridCtx {
  editing: { rowId: string; colId: string } | null;
  setEditing: (e: { rowId: string; colId: string } | null) => void;
  commit: (rowId: string, row: unknown, meta: Meta, oldValue: unknown, value: unknown) => void;
  readOnly: boolean;
  onRowClicked?: (row: never, colId?: string) => void;
  counts: Record<string, number>;
  openComments: (row: unknown) => void;
  docCounts: Record<string, number>;
  openDocuments: (row: unknown) => void;
  actions: { archive?: (row: never) => void; restore?: (row: never) => void; remove?: (row: never) => void };
}
const Ctx = createContext<GridCtx | null>(null);

type Meta = GridColumn<Record<string, unknown>>;
const META = 'gridMeta';
const idOf = (row: unknown) => (row as { id?: string } | undefined)?.id ?? '';
const NoAggregate = () => null;
const LINK_STYLE: CSSProperties = { color: 'var(--sapLinkColor, #0070f2)', fontWeight: 600 };

/** Normale Zelle: Anzeige; Doppelklick oeffnet den Editor (wenn die Spalte bearbeitbar ist). */
const ValueCell = memo(function ValueCell(props: AnalyticalTableCellInstance) {
  const ctx = useContext(Ctx)!;
  const meta = (props.column as unknown as Record<string, Meta>)[META]!;
  const row = props.row.original;
  const rowId = props.row.id;
  const value: unknown = props.value;
  const editable = Boolean(meta.editor) && !ctx.readOnly;
  const click = ctx.onRowClicked;

  // Gruppenzeile: Wert der Gruppe mit Anzahl der Zeilen, nicht bearbeitbar
  if (props.cell.isGrouped) {
    // Gruppen haben kein original: Formatierer mit Zeilenzugriff bekommen die erste Datenzeile der Gruppe
    const text = meta.format ? meta.format(value, groupRowOriginal(props.row as unknown as RowLike) as Record<string, unknown>) : value === null || value === undefined || value === '' ? '–' : String(value);
    const n = leafRows((props.row.subRows ?? []) as unknown as RowLike[]).length;
    return <span className={props.webComponentsReactProperties.classes.textEllipsis} style={{ fontWeight: 600 }} title={text}>{`${text} (${n})`}</span>;
  }
  if (props.row.isGrouped) return null;

  if (meta.render) return <>{meta.render(row)}</>;

  if (meta.editor === 'boolean') {
    return (
      <CheckBox
        checked={Boolean(value)}
        disabled={!editable}
        accessibleName={meta.headerName}
        onChange={(e) => ctx.commit(rowId, row, meta, value, Boolean((e.target as unknown as { checked?: boolean }).checked))}
      />
    );
  }

  if (editable && ctx.editing?.rowId === rowId && ctx.editing?.colId === meta.field) {
    return <CellEditor editor={meta.editor!} value={value} onCommit={(v) => ctx.commit(rowId, row, meta, value, v)} onCancel={() => ctx.setEditing(null)} />;
  }

  const raw = meta.format ? meta.format(value, row) : value === null || value === undefined ? '' : String(value);
  // Mehrzeiliger Text: in der Zelle einzeilig, vollstaendig im Tooltip
  const text = meta.editor === 'longtext' ? raw.replace(/\s*\n\s*/g, ' ⏎ ') : raw;
  const extra = meta.cellStyle?.(value, row);
  return (
    // fuellt die ganze Zelle, damit auch leere Zellen den Doppelklick bekommen
    <div
      title={raw}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: meta.align === 'end' ? 'flex-end' : undefined,
        minWidth: 0,
        boxSizing: 'border-box',
        cursor: editable ? 'text' : click ? 'pointer' : undefined,
        ...(meta.link ? LINK_STYLE : {}),
        ...(extra ? { padding: '0 0.5rem', borderRadius: 4, ...extra } : {}),
      }}
      onDoubleClick={editable ? () => ctx.setEditing({ rowId, colId: meta.field }) : undefined}
      data-fg-row={editable ? rowId : undefined}
      data-fg-col={editable ? meta.field : undefined}
      onClick={click ? () => click(row as never, meta.field) : undefined}
    >
      <span className={props.webComponentsReactProperties.classes.textEllipsis}>{text}</span>
    </div>
  );
});

const CommentCell = memo(function CommentCell(props: AnalyticalTableCellInstance) {
  const ctx = useContext(Ctx)!;
  const { t } = useI18n();
  if (props.row.isGrouped) return null;
  const n = ctx.counts[idOf(props.row.original)] ?? 0;
  return (
    <Button design="Transparent" tooltip={t('grid.comments')} onClick={() => ctx.openComments(props.row.original)}>
      {n ? `💬 ${n}` : '💬'}
    </Button>
  );
});

const DocumentCell = memo(function DocumentCell(props: AnalyticalTableCellInstance) {
  const ctx = useContext(Ctx)!;
  const { t } = useI18n();
  if (props.row.isGrouped) return null;
  const n = ctx.docCounts[idOf(props.row.original)] ?? 0;
  return (
    <Button design="Transparent" tooltip={t('docs.title')} onClick={() => ctx.openDocuments(props.row.original)}>
      {n ? `📎 ${n}` : '📎'}
    </Button>
  );
});

const ActionCell = memo(function ActionCell(props: AnalyticalTableCellInstance) {
  const ctx = useContext(Ctx)!;
  const { t } = useI18n();
  if (props.row.isGrouped) return null;
  const row = props.row.original as never;
  const { archive, restore, remove } = ctx.actions;
  return (
    <div style={{ display: 'flex' }}>
      {archive && (
        <Button design="Transparent" onClick={() => archive(row)}>
          {t('common.archive')}
        </Button>
      )}
      {restore && (
        <Button design="Transparent" onClick={() => restore(row)}>
          {t('common.restore')}
        </Button>
      )}
      {remove && (
        <Button
          design="Transparent"
          onClick={() => {
            if (window.confirm(t('common.confirmDelete'))) remove(row);
          }}
        >
          {t('common.deleteForever')}
        </Button>
      )}
    </div>
  );
});

/**
 * Liste als SAP-UI5-Grid-Table (AnalyticalTable): Sortieren, Filtern und Spalten verschieben ueber das Menue
 * der Spaltenueberschrift, Spaltenbreite per Maus, Suche ueber alle Spalten, Bearbeiten per Doppelklick,
 * Spaltenauswahl, persoenliche Ansichten, Export CSV/XLSX und Kopieren.
 * Fuellt die verfuegbare Hoehe des umgebenden Containers (Flex-Container in Spaltenrichtung).
 */
export function FioriGrid<T>({ rows, columns, comments, getRowId, onCellEdit, onRowClicked, onArchive, onRestore, onDelete, trash, onTrashChange, readOnly = false, exportName = 'export', gridKey, defaultGroupBy }: FioriGridProps<T>) {
  const { t } = useI18n();
  const tableRef = useRef<AnalyticalTableInstance>(null);
  const [ready, setReady] = useState(false);
  const [quick, setQuick] = useState('');
  const [shown, setShown] = useState(rows.length);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [chooserOpen, setChooserOpen] = useState(false);
  const [, setTick] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ rowId: string; colId: string } | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [commentRow, setCommentRow] = useState<T | null>(null);
  const [docCounts, setDocCounts] = useState<Record<string, number>>({});
  const [documentRow, setDocumentRow] = useState<T | null>(null);
  // Werte, die sich bei jedem Rendern aendern koennen, ueber Refs an die memoisierten Optionen geben
  const getRowIdRef = useRef(getRowId);
  getRowIdRef.current = getRowId;
  const onCellEditRef = useRef(onCellEdit);
  onCellEditRef.current = onCellEdit;
  const setShownRef = useRef(setShown);

  // bearbeitete Zeilen bis zum naechsten Laden (neue rows vom Aufrufer ersetzen sie)
  const [overrides, setOverrides] = useState<Map<string, T>>(() => new Map());
  useEffect(() => setOverrides(new Map()), [rows]);
  const data = useMemo(() => {
    if (overrides.size === 0) return rows;
    return rows.map((r, i) => overrides.get(getRowIdRef.current?.(r) ?? String(i)) ?? r);
  }, [rows, overrides]);

  const commentProject = comments?.projectId;
  const commentType = comments?.entityType;
  const hasComments = Boolean(comments);
  const hasDocuments = comments?.canWriteDocuments !== undefined;
  const hasActions = Boolean(onArchive || onRestore || onDelete);
  const actionWidth = onRestore && onDelete ? 290 : 140;

  const loadCounts = useCallback(async () => {
    if (!commentProject || !commentType) return;
    try {
      setCounts(await api.commentCounts(commentProject, commentType));
    } catch {
      setCounts({});
    }
  }, [commentProject, commentType]);
  useEffect(() => {
    void loadCounts();
  }, [loadCounts, rows]);

  const loadDocCounts = useCallback(async () => {
    if (!hasDocuments || !commentProject || !commentType) return;
    try {
      setDocCounts(await api.documentCounts(commentProject, commentType));
    } catch {
      setDocCounts({});
    }
  }, [hasDocuments, commentProject, commentType]);
  useEffect(() => {
    void loadDocCounts();
  }, [loadDocCounts, rows]);

  useEffect(() => setReady(true), []);
  // nur Startwert; danach steuern das Spaltenkopf-Menue und die Ansichten die Gruppierung
  const [initialGroupBy] = useState(defaultGroupBy);
  const density = useRowDensity();
  const rowHeight = ROW_HEIGHTS[density];

  const tableColumns = useMemo<AnalyticalTableColumnDefinition[]>(() => {
    const cols: AnalyticalTableColumnDefinition[] = columns.map((c) => {
      const getter = c.valueGetter;
      const plain = Boolean(c.render);
      return {
        id: c.field,
        accessor: getter ? (row: Record<string, unknown>) => getter(row as T) : (row: Record<string, unknown>) => row[c.field],
        Header: c.headerGroup ? () => <GroupedHeader group={c.headerGroup!} text={c.headerName} /> : c.headerName,
        headerTooltip: c.headerName ? (c.headerGroup ? `${c.headerGroup.label}: ${c.headerName}` : c.headerName) : undefined,
        Cell: ValueCell,
        Aggregated: NoAggregate,
        // Datenzeilen unter einer Gruppe zeigen auch in der gruppierten Spalte ihren Wert (bearbeitbar)
        RepeatedValue: ValueCell,
        // nur gesetzte Werte uebergeben: undefined wuerde die Standardwerte der Tabelle ueberschreiben (NaN-Breiten)
        ...(widths[c.field] ?? c.width ? { width: widths[c.field] ?? c.width } : {}),
        minWidth: c.minWidth ?? 90,
        ...(c.maxWidth ? { maxWidth: c.maxWidth } : {}),
        ...(c.align === 'end' ? { hAlign: 'End' } : {}),
        ...(c.pinned ? { sticky: 'start' } : {}),
        disableSortBy: plain || c.sortable === false,
        disableFilters: plain || c.filterable === false,
        disableGroupBy: plain,
        [META]: c,
      } as AnalyticalTableColumnDefinition;
    });
    if (hasComments) {
      cols.push({ id: 'comments', Header: '💬', headerTooltip: t('grid.comments'), Cell: CommentCell, width: 90, minWidth: 90, maxWidth: 100, disableSortBy: true, disableFilters: true, disableResizing: true, disableDragAndDrop: true, disableGroupBy: true });
    }
    if (hasDocuments) {
      cols.push({ id: 'documents', Header: '📎', headerTooltip: t('docs.title'), Cell: DocumentCell, width: 90, minWidth: 90, maxWidth: 100, disableSortBy: true, disableFilters: true, disableResizing: true, disableDragAndDrop: true, disableGroupBy: true });
    }
    if (hasActions) {
      cols.push({ id: 'actions', Header: '', Cell: ActionCell, width: actionWidth, minWidth: actionWidth, disableSortBy: true, disableFilters: true, disableResizing: true, disableDragAndDrop: true, disableGroupBy: true });
    }
    return cols;
  }, [columns, widths, hasComments, hasDocuments, hasActions, actionWidth, t]);

  const reactTableOptions = useMemo(
    () => ({
      getRowId: (row: T, index: number) => getRowIdRef.current?.(row) ?? String(index),
      autoResetHiddenColumns: false,
      autoResetSortBy: false,
      autoResetFilters: false,
      autoResetGlobalFilter: false,
      autoResetResize: false,
      autoResetGroupBy: false,
      autoResetExpanded: false,
    }),
    [],
  );

  // Anzahl der angezeigten Zeilen (nach Suche und Filter) melden
  const hasPinned = columns.some((c) => c.pinned);
  const hasHeaderGroups = columns.some((c) => c.headerGroup);
  const tableHooks = useMemo(
    () => [
      (hooks: ReactTableHooks) => {
        // Spaltengruppen: Hintergrund und Akzentlinie oben im Spaltenkopf
        hooks.getHeaderProps.push((props: Record<string, unknown>, { column }: { column: Record<string, unknown> }) => {
          const group = (column[META] as Meta | undefined)?.headerGroup;
          if (!group) return props;
          // react-table fuehrt die Styles zusammen (mergeProps)
          return [props, { style: { background: group.background, boxShadow: `inset 0 3px 0 ${group.accent}` } }];
        });
        hooks.useInstance.push((instance: AnalyticalTableInstance) => {
          const n = tableLeafRows(instance.rows as unknown as RowLike[]).length;
          // eslint-disable-next-line react-hooks/rules-of-hooks -- react-table ruft Plugins innerhalb von useTable auf
          useEffect(() => setShownRef.current(n), [n]);
          // nach dem Gruppieren (und bei neuen Gruppen) alle Gruppen aller Ebenen aufgeklappt zeigen
          const groupBy = instance.state.groupBy ?? [];
          // alle Ebenen zaehlen, damit auch neue Untergruppen aufgeklappt werden
          const grouped = ((instance as unknown as { groupedFlatRows?: RowLike[] }).groupedFlatRows ?? instance.rows).filter((r) => r.isGrouped).length;
          const groupKey = groupBy.length ? `${groupBy.join('|')}#${instance.data.length}#${grouped}` : '';
          // eslint-disable-next-line react-hooks/rules-of-hooks -- wie oben
          useEffect(() => {
            if (groupKey) instance.toggleAllRowsExpanded?.(true);
          }, [groupKey]); // eslint-disable-line react-hooks/exhaustive-deps -- nur bei geaenderter Gruppierung
        });
      },
      // feste Spalten (experimentell in UI5) nur, wo eine Spalte es verlangt
      ...(hasPinned ? [useStickyColumns()] : []),
    ],
    [hasPinned],
  );

  const ctx = useMemo<GridCtx>(
    () => ({
      editing,
      setEditing,
      commit: (rowId, row, meta, oldValue, value) => {
        setEditing(null);
        if (value === oldValue || (value === '' && (oldValue === null || oldValue === undefined))) return;
        // wie bisher (AG Grid): die Zeile zeigt den neuen Wert sofort, bis die Liste neu geladen wird
        const updated = (meta.valueSetter ? meta.valueSetter(row as Record<string, unknown>, value) : { ...(row as object), [meta.field]: value }) as T;
        setOverrides((m) => new Map(m).set(rowId, updated));
        onCellEditRef.current?.(updated, meta.field, value);
      },
      readOnly,
      onRowClicked: onRowClicked as GridCtx['onRowClicked'],
      counts,
      openComments: (row) => setCommentRow(row as T),
      docCounts,
      openDocuments: (row) => setDocumentRow(row as T),
      actions: { archive: onArchive as never, restore: onRestore as never, remove: onDelete as never },
    }),
    [editing, readOnly, onRowClicked, counts, docCounts, onArchive, onRestore, onDelete],
  );

  const instance = () => tableRef.current;
  const knownIds = columns.map((c) => c.field as string);

  /** Aktueller Zustand fuer eine gespeicherte Ansicht */
  const captureLayout = (): LayoutState => {
    const inst = instance();
    const state = inst?.state;
    const order = columnOrderFor({ version: 2, columns: (state?.columnOrder ?? []).map((id) => ({ id })), sortBy: [], filters: [], quick: '' }, knownIds);
    const resized = (state?.columnResizing?.columnWidths ?? {}) as Record<string, number>;
    const hidden = new Set(state?.hiddenColumns ?? []);
    const view: GridView = {
      version: 2,
      columns: order.map((id) => {
        const w = resized[id] ?? widths[id];
        return { id, ...(w ? { width: Math.round(w) } : {}), ...(hidden.has(id) ? { hidden: true } : {}) };
      }),
      sortBy: (state?.sortBy ?? []).map((s) => ({ id: s.id, desc: Boolean(s.desc) })),
      filters: (state?.filters ?? []).filter((f) => typeof f.value === 'string' && f.value !== '').map((f) => ({ id: String(f.id), value: f.value as string })),
      quick,
      ...(state?.groupBy?.length ? { groupBy: [...state.groupBy] } : {}),
    };
    return view as unknown as LayoutState;
  };

  /** Ansicht anwenden; null = Standardansicht. Aeltere Ansichten (AG Grid) werden umgerechnet. */
  const applyLayout = (state: LayoutState | null) => {
    const inst = instance();
    if (!inst) return;
    const view = toGridView(state);
    const known = new Set(knownIds);
    setWidths(Object.fromEntries(view.columns.filter((c) => c.width && known.has(c.id)).map((c) => [c.id, c.width!])));
    inst.dispatch({ type: 'resetResize' });
    inst.setColumnOrder?.(state ? [...columnOrderFor(view, knownIds), 'comments', 'documents', 'actions'] : []);
    inst.setHiddenColumns?.(view.columns.filter((c) => c.hidden && known.has(c.id)).map((c) => c.id));
    inst.setSortBy?.(view.sortBy.filter((s) => known.has(s.id)));
    inst.setAllFilters?.(view.filters.filter((f) => known.has(f.id)));
    inst.setGroupBy?.(state ? (view.groupBy ?? []).filter((id) => known.has(id)) : (defaultGroupBy ?? []));
    setQuick(view.quick);
    setTick((n) => n + 1);
  };

  /** Sichtbare Spalten und Zeilen (gefiltert, sortiert), wie die Tabelle sie zeigt; mit Kommentar-Log als letzter Spalte. */
  const collect = async () => {
    const inst = instance();
    if (!inst) return null;
    const cols = inst.visibleColumns.map((c) => (c as unknown as Record<string, Meta | undefined>)[META]).filter((m): m is Meta => Boolean(m) && !m!.render); // Knopf-Spalten nicht exportieren
    const headers = cols.map((m) => m.headerName);
    const leaves = tableLeafRows(inst.rows as unknown as RowLike[]);
    const out: XlsxCell[][] = leaves.map((r) =>
      cols.map((m) => {
        const v: unknown = r.values[m.field];
        return v === null || v === undefined || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? (v as XlsxCell) : String(v);
      }),
    );
    if (comments) {
      const ids = leaves.map((r) => ({ id: idOf(r.original), projectId: comments.projectIdOf ? comments.projectIdOf(r.original as T) : (comments.projectId ?? '') }));
      const logs: Record<string, string> = {};
      for (const projectId of new Set(ids.map((r) => r.projectId))) {
        if (!projectId) continue;
        try {
          Object.assign(logs, await api.commentLogs(projectId, comments.entityType));
        } catch {
          /* kein Leserecht o. ae. */
        }
      }
      headers.push(t('grid.commentLog'));
      out.forEach((r, i) => r.push(logs[ids[i]!.id] ?? ''));
    }
    return { headers, rows: out };
  };

  const exportXlsx = async () => {
    const data = await collect();
    if (data) downloadXlsx(exportName, exportName, data.headers, data.rows);
  };

  const exportCsv = async () => {
    const data = await collect();
    if (!data) return;
    const cell = (v: XlsxCell) => {
      const text = v === null || v === undefined ? '' : String(v);
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const csv = [data.headers, ...data.rows].map((r) => r.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyTable = async () => {
    const data = await collect();
    if (!data) return;
    const cell = (v: XlsxCell) => (v === null || v === undefined ? '' : String(v).replace(/[\t\r\n]+/g, ' '));
    const text = [data.headers, ...data.rows].map((r) => r.map(cell).join('\t')).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setInfo(t('grid.copied', { n: data.rows.length }));
    } catch {
      setInfo(null);
    }
  };

  const hiddenIds = new Set(instance()?.state.hiddenColumns ?? []);

  return (
    <Ctx.Provider value={ctx}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <Input type="Search" placeholder={t('grid.search')} value={quick} onInput={(e) => setQuick((e.target as unknown as { value: string }).value)} style={{ minWidth: 260 }} />
          <Button
            design="Transparent"
            onClick={() => {
              setQuick('');
              instance()?.setAllFilters?.([]);
            }}
          >
            {t('grid.resetFilters')}
          </Button>
          <Button
            design="Transparent"
            onClick={() => {
              setWidths({});
              const inst = instance();
              inst?.dispatch({ type: 'resetResize' });
              inst?.setColumnOrder?.([]);
              inst?.setHiddenColumns?.([]);
              inst?.setSortBy?.([]);
              inst?.setGroupBy?.(defaultGroupBy ?? []);
              setTick((n) => n + 1);
            }}
          >
            {t('grid.resetColumns')}
          </Button>
          <Button design="Transparent" onClick={() => void exportCsv()}>
            {t('grid.exportCsv')}
          </Button>
          <Button design="Transparent" onClick={() => void exportXlsx()}>
            {t('grid.exportXlsx')}
          </Button>
          <Button design="Transparent" onClick={() => void copyTable()}>
            {t('grid.copy')}
          </Button>
          <Button design="Transparent" onClick={() => setChooserOpen(true)}>
            {t('grid.columns')}
          </Button>
          <Select
            style={{ width: '9rem' }}
            accessibleName={t('grid.rowHeight')}
            tooltip={t('grid.rowHeight')}
            onChange={(e) => setRowDensity(optionValue(e) as RowDensity)}
          >
            {(Object.keys(ROW_HEIGHTS) as RowDensity[]).map((d) => (
              <Option key={d} value={d} selected={density === d}>
                {t(`grid.rowHeight.${d}`)}
              </Option>
            ))}
          </Select>
          <GridLayouts gridKey={gridKey ?? exportName} ready={ready} capture={captureLayout} apply={applyLayout} />
          {onTrashChange && <CheckBox text={t('common.showTrash')} checked={Boolean(trash)} onChange={(e) => onTrashChange(Boolean((e.target as unknown as { checked?: boolean }).checked))} />}
          <span style={{ marginLeft: 'auto', color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('common.rowsOf', { shown, total: rows.length })}</span>
        </div>
        {info && <span style={{ color: 'var(--sapPositiveColor, #107e3e)' }}>{info}</span>}
        {comments && hasDocuments && documentRow && (
          <DocumentsDialog
            open
            title={comments.titleOf ? comments.titleOf(documentRow) : ''}
            projectId={comments.projectIdOf ? comments.projectIdOf(documentRow) : (comments.projectId ?? '')}
            entityType={comments.entityType}
            entityId={idOf(documentRow)}
            canWrite={Boolean(comments.canWriteDocuments)}
            onClose={() => setDocumentRow(null)}
            onChanged={() => void loadDocCounts()}
          />
        )}
        {comments && commentRow && (
          <CommentsDialog
            open
            title={comments.titleOf ? comments.titleOf(commentRow) : ''}
            projectId={comments.projectIdOf ? comments.projectIdOf(commentRow) : (comments.projectId ?? '')}
            entityType={comments.entityType}
            entityId={idOf(commentRow)}
            canWrite={comments.canWrite}
            onClose={() => setCommentRow(null)}
            onChanged={() => void loadCounts()}
          />
        )}
        <ColumnChooser
          columns={columns.filter((c) => !c.render).map((c) => ({ id: c.field, label: c.headerName, visible: !hiddenIds.has(c.field) }))}
          open={chooserOpen}
          onToggle={(id, visible) => {
            instance()?.toggleHideColumn?.(id, !visible);
            setTick((n) => n + 1);
          }}
          onShowAll={() => {
            instance()?.setHiddenColumns?.([]);
            setTick((n) => n + 1);
          }}
          onClose={() => setChooserOpen(false)}
        />
        <div
          className={density === 'large' ? undefined : 'ui5-content-density-compact'}
          style={{ flex: 1, minHeight: 200 }}
          onKeyDown={(e) => {
            // Enter oder F2 auf einer markierten, bearbeitbaren Zelle oeffnet den Editor (wie Doppelklick)
            if (editing || (e.key !== 'Enter' && e.key !== 'F2')) return;
            const cell = (e.target as HTMLElement).closest('[role="gridcell"]');
            const inner = cell?.querySelector<HTMLElement>('[data-fg-row]');
            if (!inner?.dataset.fgRow || !inner.dataset.fgCol) return;
            e.preventDefault();
            setEditing({ rowId: inner.dataset.fgRow, colId: inner.dataset.fgCol });
          }}
        >
          <AnalyticalTable
            data={data as Record<string, unknown>[]}
            columns={tableColumns}
            tableInstance={tableRef}
            reactTableOptions={reactTableOptions}
            tableHooks={tableHooks}
            globalFilterValue={quick}
            filterable
            sortable
            groupable
            groupBy={initialGroupBy}
            onGroup={() => setTick((n) => n + 1)}
            alternateRowColor
            rowHeight={rowHeight}
            headerRowHeight={hasHeaderGroups ? rowHeight + 18 : rowHeight + 4}
            retainColumnWidth
            visibleRowCountMode="AutoWithEmptyRows"
            style={{ height: '100%' }}
          />
        </div>
      </div>
    </Ctx.Provider>
  );
}
