import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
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
import { formatTimestamp } from '../../lib/timestamp';
import { ROW_HEIGHTS, RowDensity, setRowDensity, useRowDensity } from '../../lib/gridDensity';
import { optionValue } from '../../lib/ui5';
import { Cell as XlsxCell, downloadXlsx } from '../../lib/xlsx';
import { CommentsDialog } from '../comments/CommentsDialog';
import { DocumentsDialog } from '../documents/DocumentsDialog';
import { ColumnChooser } from './ColumnChooser';
import { columnOrderFor, GridView, groupRowOriginal, leafRows, RowLike, tableLeafRows, toGridView } from './gridLayout';
import { GridLayouts, LayoutState } from './GridLayouts';
import { CellEditor } from './CellEditor';
import { cellKey, coerceText, emptyValue, fillDownWrites, fillWrites, moveCell, parseClipboard, pasteWrites, rectOf, toTsv, type CellWrite, type Rect, type Selection } from './gridSelection';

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
  /** Markierter Zellbereich (Schluessel cellKey), aktive Zelle, Zelle mit Ausfuellkaestchen, Vorschau beim Ziehen */
  selKeys: Set<string>;
  activeKey: string | null;
  handleKey: string | null;
  previewKeys: Set<string>;
  startFill: (e: ReactPointerEvent<HTMLElement>) => void;
}
const Ctx = createContext<GridCtx | null>(null);

type Meta = GridColumn<Record<string, unknown>>;
const META = 'gridMeta';
const idOf = (row: unknown) => (row as { id?: string } | undefined)?.id ?? '';
const NoAggregate = () => null;
const LINK_STYLE: CSSProperties = { color: 'var(--sapLinkColor, #0070f2)', fontWeight: 600 };
const SEL_SHADE = 'inset 0 0 0 9999px rgba(0, 100, 217, 0.12)';
const ACTIVE_RING = 'inset 0 0 0 2px var(--sapSelectedColor, #0064d9)';
const PREVIEW_RING = 'inset 0 0 0 1px var(--sapSelectedColor, #0064d9)';

/**
 * Rahmen einer Zelle fuer Markierung und Ausfuellkaestchen: fuellt die ganze Zelle (gleicht deren Innenabstand aus).
 * Das Kaestchen unten rechts hat eine groessere, unsichtbare Trefferflaeche (Finger auf dem iPad).
 */
function SelectableCell({ rowId, colId, editable, children, style, ...rest }: { rowId: string; colId: string; editable: boolean; children: ReactNode; style?: CSSProperties } & Omit<React.HTMLAttributes<HTMLDivElement>, 'style'>) {
  const ctx = useContext(Ctx)!;
  const key = cellKey(rowId, colId);
  const shadows = [ctx.selKeys.has(key) && ctx.selKeys.size > 1 ? SEL_SHADE : '', ctx.activeKey === key ? ACTIVE_RING : '', ctx.previewKeys.has(key) ? PREVIEW_RING : ''].filter(Boolean);
  return (
    <div
      {...rest}
      data-fg-row={rowId}
      data-fg-col={colId}
      data-fg-edit={editable ? '1' : undefined}
      style={{
        position: 'relative',
        width: 'calc(100% + 1rem)',
        height: '100%',
        margin: '0 -0.5rem',
        padding: '0 0.5rem',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        minWidth: 0,
        ...(shadows.length ? { boxShadow: shadows.join(', ') } : {}),
        ...style,
      }}
    >
      {children}
      {ctx.handleKey === key && (
        <span
          role="presentation"
          title="Fill"
          onPointerDown={ctx.startFill}
          style={{ position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end', cursor: 'crosshair', touchAction: 'none', zIndex: 2 }}
        >
          <span style={{ width: 8, height: 8, background: 'var(--sapSelectedColor, #0064d9)', border: '1px solid #fff', boxSizing: 'content-box' }} />
        </span>
      )}
    </div>
  );
}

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
      <SelectableCell rowId={rowId} colId={meta.field} editable={editable}>
        <CheckBox
          checked={Boolean(value)}
          disabled={!editable}
          accessibleName={meta.headerName}
          onChange={(e) => ctx.commit(rowId, row, meta, value, Boolean((e.target as unknown as { checked?: boolean }).checked))}
        />
      </SelectableCell>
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
    <SelectableCell
      rowId={rowId}
      colId={meta.field}
      editable={editable}
      title={raw}
      style={{
        justifyContent: meta.align === 'end' ? 'flex-end' : undefined,
        cursor: editable ? 'cell' : click ? 'pointer' : undefined,
        ...(meta.link ? LINK_STYLE : {}),
      }}
      onDoubleClick={editable ? () => ctx.setEditing({ rowId, colId: meta.field }) : undefined}
      onClick={click ? () => click(row as never, meta.field) : undefined}
    >
      {extra ? (
        // farbiger Hintergrund wie bisher ueber die ganze Zelle (abzueglich Innenabstand)
        <span style={{ alignSelf: 'stretch', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: meta.align === 'end' ? 'flex-end' : undefined, padding: '0 0.5rem', borderRadius: 4, ...extra }}>
          <span className={props.webComponentsReactProperties.classes.textEllipsis}>{text}</span>
        </span>
      ) : (
        <span className={props.webComponentsReactProperties.classes.textEllipsis}>{text}</span>
      )}
    </SelectableCell>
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
export function FioriGrid<T>({ rows, columns: baseColumns, comments, getRowId, onCellEdit, onRowClicked, onArchive, onRestore, onDelete, trash, onTrashChange, readOnly = false, exportName = 'export', gridKey, defaultGroupBy }: FioriGridProps<T>) {
  const { t } = useI18n();
  // Letzte Aenderung (von wem, wann mit Zeitzone): automatisch am Ende jeder Liste, deren Zeilen updated_at liefern
  const hasAudit = rows.some((r) => r && typeof r === 'object' && 'updated_at' in (r as object)) && !baseColumns.some((c) => c.field === 'updated_at');
  const columns = useMemo<GridColumn<T>[]>(
    () =>
      hasAudit
        ? [
            ...baseColumns,
            { field: 'updated_by_name', headerName: t('grid.updatedBy'), minWidth: 140, maxWidth: 220 },
            { field: 'updated_at', headerName: t('grid.updatedAt'), format: (v) => formatTimestamp(v), minWidth: 190, maxWidth: 220 },
          ]
        : baseColumns,
    [baseColumns, hasAudit, t],
  );
  const tableRef = useRef<AnalyticalTableInstance>(null);
  const [ready, setReady] = useState(false);
  const [quick, setQuick] = useState('');
  const [shown, setShown] = useState(rows.length);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [chooserOpen, setChooserOpen] = useState(false);
  const [, setTick] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const [infoWarn, setInfoWarn] = useState(false);
  const [editing, setEditing] = useState<{ rowId: string; colId: string } | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [commentRow, setCommentRow] = useState<T | null>(null);
  const [docCounts, setDocCounts] = useState<Record<string, number>>({});
  const [documentRow, setDocumentRow] = useState<T | null>(null);
  // Zellbereich wie in Excel (siehe gridSelection.ts)
  const [sel, setSel] = useState<Selection | null>(null);
  const [fillTo, setFillTo] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const shiftRef = useRef(false);
  const startFillRef = useRef<(e: ReactPointerEvent<HTMLElement>) => void>(() => undefined);
  const pasteWaitRef = useRef<number | null>(null);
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

  // ---------------------------------------------------------------------------------------------
  // Zellbereich: Reihenfolge wie angezeigt (sortiert, gefiltert, gruppiert und aufgeklappt)
  // ---------------------------------------------------------------------------------------------
  type TableRow = RowLike & { id: string };
  const visibleDataRows = (): TableRow[] => ((tableRef.current?.rows ?? []) as unknown as TableRow[]).filter((r) => !r.isGrouped);
  const rowOrder = () => visibleDataRows().map((r) => r.id);
  const metaOf = (col: string) => columns.find((c) => c.field === col) as Meta | undefined;
  const colOrder = () =>
    (tableRef.current?.visibleColumns ?? [])
      .map((c) => (c as unknown as Record<string, Meta | undefined>)[META])
      .filter((m): m is Meta => Boolean(m) && !m!.render)
      .map((m) => m.field);
  const originals = () => new Map(visibleDataRows().map((r) => [r.id, r.original as Record<string, unknown>]));
  const read = (meta: Meta, row: Record<string, unknown>) => (meta.valueGetter ? meta.valueGetter(row) : row[meta.field]);
  const currentRect = (): Rect | null => (sel ? rectOf(sel, rowOrder(), colOrder()) : null);

  const rect = currentRect();
  const selKeys = new Set<string>();
  const previewKeys = new Set<string>();
  let handleKey: string | null = null;
  if (rect) {
    for (const r of rect.rows) for (const c of rect.cols) selKeys.add(cellKey(r, c));
    const last = rect.rows[rect.rows.length - 1]!;
    const lastCol = rect.cols[rect.cols.length - 1]!;
    if (!readOnly && rect.cols.every((c) => metaOf(c)?.editor)) handleKey = cellKey(last, lastCol);
    if (fillTo) {
      const order = rowOrder();
      const [a, b] = [order.indexOf(rect.rows[0]!), order.indexOf(last)];
      const t2 = order.indexOf(fillTo);
      const range = t2 > b ? order.slice(b + 1, t2 + 1) : t2 >= 0 && t2 < a ? order.slice(t2, a) : [];
      for (const r of range) for (const c of rect.cols) previewKeys.add(cellKey(r, c));
    }
  }
  const selSig = [...selKeys].join('|');
  const previewSig = [...previewKeys].join('|');
  const activeKey = sel ? cellKey(sel.anchor.row, sel.anchor.col) : null;

  /** Werte schreiben (Einfuegen, Ausfuellen, Leeren): je Zelle umwandeln, geaenderte Zeilen sofort zeigen, dann melden. */
  const applyWrites = (writes: CellWrite[]) => {
    if (readOnly || writes.length === 0) return;
    const rowsById = originals();
    const updated = new Map<string, Record<string, unknown>>();
    const edits: [string, string, unknown][] = [];
    let skipped = 0;
    for (const w of writes) {
      const meta = metaOf(w.col);
      const base = updated.get(w.row) ?? rowsById.get(w.row);
      if (!meta?.editor || !base) {
        skipped++;
        continue;
      }
      let value: unknown;
      if (w.text !== undefined) {
        const r = coerceText(meta.editor, w.text, meta.format ? (k) => meta.format!(k, base) : undefined);
        if (!r.ok) {
          skipped++;
          continue;
        }
        value = r.value;
      } else {
        value = w.value;
        if (value === null || value === undefined) {
          const e = emptyValue(meta.editor);
          if (!e.ok) {
            skipped++;
            continue;
          }
          value = e.value;
        }
        if (typeof meta.editor === 'object' && !meta.editor.options.includes(String(value))) {
          skipped++;
          continue;
        }
      }
      const old = read(meta, base);
      if (value === old || (value === '' && (old === null || old === undefined))) continue;
      updated.set(w.row, meta.valueSetter ? meta.valueSetter(base, value) : { ...base, [meta.field]: value });
      edits.push([w.row, meta.field, value]);
    }
    if (updated.size > 0) setOverrides((m) => new Map([...m, ...(updated as unknown as Map<string, T>)]));
    for (const [rowId, field, value] of edits) onCellEditRef.current?.(updated.get(rowId) as T, field, value);
    setInfoWarn(skipped > 0);
    setInfo(skipped > 0 ? `${t('grid.cellsUpdated', { n: edits.length })} ${t('grid.cellsSkipped', { n: skipped })}` : t('grid.cellsUpdated', { n: edits.length }));
  };

  const valueAt = (rowsById: Map<string, Record<string, unknown>>) => (row: string, col: string) => {
    const meta = metaOf(col);
    const r = rowsById.get(row);
    return meta && r ? read(meta, r) : undefined;
  };

  /** Markierung als TSV (angezeigte Texte, wie Excel) */
  const selectionText = (): string | null => {
    const r = currentRect();
    if (!r) return null;
    const rowsById = originals();
    return toTsv(
      r.rows.map((row) =>
        r.cols.map((col) => {
          const meta = metaOf(col)!;
          const orig = rowsById.get(row);
          if (!orig) return '';
          const v = read(meta, orig);
          const shown = meta.format ? meta.format(v, orig) : v === null || v === undefined ? '' : String(v);
          return shown;
        }),
      ),
    );
  };

  const pasteText = (text: string) => {
    const r = currentRect();
    if (!r) return;
    applyWrites(pasteWrites(parseClipboard(text), r, rowOrder(), colOrder()));
  };

  /** Klick oder Fokus auf eine Zelle: markieren; mit Umschalt den Bereich erweitern */
  const selectCellFrom = (target: EventTarget | null, extend: boolean) => {
    const el = (target as HTMLElement | null)?.closest?.('[role="gridcell"]')?.querySelector<HTMLElement>('[data-fg-row]') ?? (target as HTMLElement | null)?.closest?.<HTMLElement>('[data-fg-row]');
    if (!el?.dataset.fgRow || !el.dataset.fgCol) return;
    const cell = { row: el.dataset.fgRow, col: el.dataset.fgCol };
    setSel((cur) => (extend && cur ? { anchor: cur.anchor, focus: cell } : { anchor: cell, focus: cell }));
  };

  const onGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    shiftRef.current = e.shiftKey;
    if (editing || !sel) return;
    const target = e.target as HTMLElement;
    // nur auf Zellen der Tabelle, nicht in Eingabefeldern, Knoepfen oder Fenstern
    if (target.getAttribute('role') !== 'gridcell') return;
    const mod = e.ctrlKey || e.metaKey;
    const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (e.shiftKey && !mod && arrows[e.key]) {
      const [dr, dc] = arrows[e.key]!;
      setSel({ anchor: sel.anchor, focus: moveCell(sel.focus, dr, dc, rowOrder(), colOrder()) });
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const k = e.key.toLowerCase();
    if (mod && k === 'c') {
      const text = selectionText();
      if (text === null) return;
      e.preventDefault();
      navigator.clipboard?.writeText(text).then(
        () => {
          setInfoWarn(false);
          setInfo(t('grid.cellsCopied'));
        },
        () => undefined,
      );
      return;
    }
    if (mod && k === 'v') {
      // Normalfall: das paste-Ereignis folgt (onPaste); sonst die Zwischenablage selbst lesen (z. B. Safari)
      if (pasteWaitRef.current) window.clearTimeout(pasteWaitRef.current);
      pasteWaitRef.current = window.setTimeout(() => {
        pasteWaitRef.current = null;
        navigator.clipboard?.readText().then(pasteText, () => undefined);
      }, 150);
      return;
    }
    if (mod && k === 'd') {
      const r = currentRect();
      if (r) applyWrites(fillDownWrites(r, rowOrder(), valueAt(originals())));
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !mod) {
      const r = currentRect();
      if (!r) return;
      applyWrites(r.rows.flatMap((row) => r.cols.map((col) => ({ row, col, value: null }))));
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape') setSel(null);
  };

  const onGridPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing || !sel || (e.target as HTMLElement).getAttribute('role') !== 'gridcell') return;
    if (pasteWaitRef.current) {
      window.clearTimeout(pasteWaitRef.current);
      pasteWaitRef.current = null;
    }
    e.preventDefault();
    pasteText(e.clipboardData.getData('text/plain'));
  };

  /** Ausfuellkaestchen ziehen (Maus oder Finger); am Rand der Tabelle wird weitergescrollt */
  startFillRef.current = (e) => {
    const r = currentRect();
    const container = containerRef.current;
    if (!r || !container) return;
    e.preventDefault();
    e.stopPropagation();
    const scroller = Array.from(container.querySelectorAll<HTMLElement>('div')).find((d) => d.scrollHeight > d.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(d).overflowY));
    let y = e.clientY;
    let x = e.clientX;
    let target: string | null = null;
    let frame = 0;
    const locate = () => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-fg-row]');
      if (el && container.contains(el) && el.dataset.fgRow) {
        target = el.dataset.fgRow;
        setFillTo(target);
      }
    };
    const tick = () => {
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        if (y > box.bottom - 24) scroller.scrollTop += 12;
        else if (y < box.top + 24) scroller.scrollTop -= 12;
      }
      locate();
      frame = window.requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => {
      x = ev.clientX;
      y = ev.clientY;
    };
    const up = () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setFillTo(null);
      if (!target) return;
      const order = rowOrder();
      const { writes, rows: covered } = fillWrites(r, target, order, valueAt(originals()));
      if (writes.length === 0) return;
      applyWrites(writes);
      setSel({ anchor: { row: covered[0]!, col: r.cols[0]! }, focus: { row: covered[covered.length - 1]!, col: r.cols[r.cols.length - 1]! } });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    frame = window.requestAnimationFrame(tick);
  };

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
      selKeys,
      activeKey,
      handleKey,
      previewKeys,
      startFill: (e) => startFillRef.current(e),
    }),
    // selKeys/previewKeys ueber ihre Signatur, damit nicht jede Darstellung alle Zellen neu zeichnet
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editing, readOnly, onRowClicked, counts, docCounts, onArchive, onRestore, onDelete, selSig, previewSig, activeKey, handleKey],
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
      setInfoWarn(false);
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
        {info && <span style={{ color: infoWarn ? 'var(--sapCriticalTextColor, #b44f00)' : 'var(--sapPositiveColor, #107e3e)' }}>{info}</span>}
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
          ref={containerRef}
          className={density === 'large' ? undefined : 'ui5-content-density-compact'}
          style={{ flex: 1, minHeight: 200 }}
          onPointerDownCapture={(e) => {
            shiftRef.current = e.shiftKey;
          }}
          onMouseDownCapture={(e) => {
            // Umschalt+Klick erweitert die Zellmarkierung, nicht die Textauswahl des Browsers
            if (e.shiftKey && (e.target as HTMLElement).closest?.('[data-fg-row]')) e.preventDefault();
          }}
          onKeyDownCapture={onGridKeyDown}
          onFocus={(e) => selectCellFrom(e.target, shiftRef.current)}
          onClick={(e) => selectCellFrom(e.target, e.shiftKey)}
          onPaste={onGridPaste}
          onKeyDown={(e) => {
            // Enter oder F2 auf einer markierten, bearbeitbaren Zelle oeffnet den Editor (wie Doppelklick)
            if (editing || (e.key !== 'Enter' && e.key !== 'F2')) return;
            const cell = (e.target as HTMLElement).closest('[role="gridcell"]');
            const inner = cell?.querySelector<HTMLElement>('[data-fg-edit]');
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
