import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AnalyticalTable } from '@ui5/webcomponents-react/AnalyticalTable';
import type { AnalyticalTableCellInstance, AnalyticalTableColumnDefinition, AnalyticalTableInstance, ReactTableHooks } from '@ui5/webcomponents-react/AnalyticalTable';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Input } from '@ui5/webcomponents-react/Input';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { Cell as XlsxCell, downloadXlsx } from '../../lib/xlsx';
import { CommentsDialog } from '../comments/CommentsDialog';
import { ColumnChooser } from './ColumnChooser';
import type { GridComments } from './DataGrid';
import { columnOrderFor, GridView, toGridView } from './gridLayout';
import { GridLayouts, LayoutState } from './GridLayouts';
import { CellEditor } from './CellEditor';

/** Bearbeitungsart einer Spalte; ohne Angabe ist die Spalte nicht bearbeitbar. */
export type GridEditor = 'text' | 'number' | 'date' | { options: string[] };

/** Spalte der UI5-Tabelle. `field` ist zugleich die Spalten-ID (auch in gespeicherten Ansichten). */
export interface GridColumn<T> {
  field: keyof T & string;
  headerName: string;
  editor?: GridEditor;
  /** Anzeige (Sortieren, Filtern und Export nutzen den Rohwert) */
  format?: (value: unknown, row: T) => string;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  sortable?: boolean;
  filterable?: boolean;
}

interface FioriGridProps<T> {
  rows: T[];
  columns: GridColumn<T>[];
  comments?: GridComments<T>;
  /** Eindeutige ID einer Zeile; haelt Sortierung, Filter und Bearbeitung beim Neuladen stabil. */
  getRowId?: (row: T) => string;
  /** Wert einer Zelle wurde geaendert (nur bei geaendertem Wert; leere Eingabe = '' bzw. null bei Zahlen). */
  onCellEdit?: (row: T, field: keyof T & string, value: unknown) => void;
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
}

/** Was die Zellen brauchen; ueber einen Kontext, damit sich die (memoisierten) Spalten nicht bei jeder Aenderung neu bilden. */
interface GridCtx {
  editing: { rowId: string; colId: string } | null;
  setEditing: (e: { rowId: string; colId: string } | null) => void;
  commit: (row: unknown, field: string, oldValue: unknown, value: unknown) => void;
  readOnly: boolean;
  onRowClicked?: (row: never, colId?: string) => void;
  counts: Record<string, number>;
  openComments: (row: unknown) => void;
  actions: { archive?: (row: never) => void; restore?: (row: never) => void; remove?: (row: never) => void };
}
const Ctx = createContext<GridCtx | null>(null);

type Meta = GridColumn<Record<string, unknown>>;
const META = 'gridMeta';
const idOf = (row: unknown) => (row as { id?: string } | undefined)?.id ?? '';

/** Normale Zelle: Anzeige; Doppelklick oeffnet den Editor (wenn die Spalte bearbeitbar ist). */
const ValueCell = memo(function ValueCell(props: AnalyticalTableCellInstance) {
  const ctx = useContext(Ctx)!;
  const meta = (props.column as unknown as Record<string, Meta>)[META]!;
  const row = props.row.original;
  const rowId = props.row.id;
  const value: unknown = props.value;
  const editable = Boolean(meta.editor) && !ctx.readOnly;
  if (editable && ctx.editing?.rowId === rowId && ctx.editing?.colId === meta.field) {
    return (
      <CellEditor
        editor={meta.editor!}
        value={value}
        onCommit={(v) => ctx.commit(row, meta.field, value, v)}
        onCancel={() => ctx.setEditing(null)}
      />
    );
  }
  const text = meta.format ? meta.format(value, row) : value === null || value === undefined ? '' : String(value);
  const click = ctx.onRowClicked;
  return (
    // fuellt die ganze Zelle, damit auch leere Zellen den Doppelklick bekommen
    <div
      title={text}
      style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', minWidth: 0, cursor: editable ? 'text' : click ? 'pointer' : undefined }}
      onDoubleClick={editable ? () => ctx.setEditing({ rowId, colId: meta.field }) : undefined}
      onClick={click ? () => click(row as never, meta.field) : undefined}
    >
      <span className={props.webComponentsReactProperties.classes.textEllipsis}>{text}</span>
    </div>
  );
});

const CommentCell = memo(function CommentCell(props: AnalyticalTableCellInstance) {
  const ctx = useContext(Ctx)!;
  const { t } = useI18n();
  const n = ctx.counts[idOf(props.row.original)] ?? 0;
  return (
    <Button design="Transparent" tooltip={t('grid.comments')} onClick={() => ctx.openComments(props.row.original)}>
      {n ? `💬 ${n}` : '💬'}
    </Button>
  );
});

const ActionCell = memo(function ActionCell(props: AnalyticalTableCellInstance) {
  const ctx = useContext(Ctx)!;
  const { t } = useI18n();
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
export function FioriGrid<T>({ rows, columns, comments, getRowId, onCellEdit, onRowClicked, onArchive, onRestore, onDelete, trash, onTrashChange, readOnly = false, exportName = 'export', gridKey }: FioriGridProps<T>) {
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

  const commentProject = comments?.projectId;
  const commentType = comments?.entityType;
  const hasComments = Boolean(comments);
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

  useEffect(() => setReady(true), []);

  // Werte, die sich bei jedem Rendern aendern koennen, ueber Refs an die memoisierten Optionen geben
  const getRowIdRef = useRef(getRowId);
  getRowIdRef.current = getRowId;
  const onCellEditRef = useRef(onCellEdit);
  onCellEditRef.current = onCellEdit;
  const setShownRef = useRef(setShown);

  const tableColumns = useMemo<AnalyticalTableColumnDefinition[]>(() => {
    const cols: AnalyticalTableColumnDefinition[] = columns.map((c) => ({
      id: c.field,
      accessor: c.field,
      Header: c.headerName,
      headerTooltip: c.headerName,
      Cell: ValueCell,
      // nur gesetzte Werte uebergeben: undefined wuerde die Standardwerte der Tabelle ueberschreiben (NaN-Breiten)
      ...(widths[c.field] ?? c.width ? { width: widths[c.field] ?? c.width } : {}),
      minWidth: c.minWidth ?? 90,
      ...(c.maxWidth ? { maxWidth: c.maxWidth } : {}),
      disableSortBy: c.sortable === false,
      disableFilters: c.filterable === false,
      [META]: c,
    }));
    if (hasComments) {
      cols.push({ id: 'comments', Header: '💬', headerTooltip: t('grid.comments'), Cell: CommentCell, width: 90, minWidth: 90, maxWidth: 100, disableSortBy: true, disableFilters: true, disableResizing: true, disableDragAndDrop: true });
    }
    if (hasActions) {
      cols.push({ id: 'actions', Header: '', Cell: ActionCell, width: actionWidth, minWidth: actionWidth, disableSortBy: true, disableFilters: true, disableResizing: true, disableDragAndDrop: true });
    }
    return cols;
  }, [columns, widths, hasComments, hasActions, actionWidth, t]);

  const reactTableOptions = useMemo(
    () => ({
      getRowId: (row: T, index: number) => getRowIdRef.current?.(row) ?? String(index),
      autoResetHiddenColumns: false,
      autoResetSortBy: false,
      autoResetFilters: false,
      autoResetGlobalFilter: false,
      autoResetResize: false,
      autoResetGroupBy: false,
    }),
    [],
  );

  // Anzahl der angezeigten Zeilen (nach Suche und Filter) melden
  const tableHooks = useMemo(
    () => [
      (hooks: ReactTableHooks) => {
        hooks.useInstance.push((instance: AnalyticalTableInstance) => {
          const n = instance.rows.length;
          // eslint-disable-next-line react-hooks/rules-of-hooks -- react-table ruft Plugins innerhalb von useTable auf
          useEffect(() => setShownRef.current(n), [n]);
        });
      },
    ],
    [],
  );

  const ctx = useMemo<GridCtx>(
    () => ({
      editing,
      setEditing,
      commit: (row, field, oldValue, value) => {
        setEditing(null);
        if (value !== oldValue && !(value === '' && (oldValue === null || oldValue === undefined))) {
          onCellEditRef.current?.(row as T, field as keyof T & string, value);
        }
      },
      readOnly,
      onRowClicked: onRowClicked as GridCtx['onRowClicked'],
      counts,
      openComments: (row) => setCommentRow(row as T),
      actions: { archive: onArchive as never, restore: onRestore as never, remove: onDelete as never },
    }),
    [editing, readOnly, onRowClicked, counts, onArchive, onRestore, onDelete],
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
    inst.setColumnOrder?.(state ? [...columnOrderFor(view, knownIds), 'comments', 'actions'] : []);
    inst.setHiddenColumns?.(view.columns.filter((c) => c.hidden && known.has(c.id)).map((c) => c.id));
    inst.setSortBy?.(view.sortBy.filter((s) => known.has(s.id)));
    inst.setAllFilters?.(view.filters.filter((f) => known.has(f.id)));
    setQuick(view.quick);
  };

  /** Sichtbare Spalten und Zeilen (gefiltert, sortiert), wie die Tabelle sie zeigt; mit Kommentar-Log als letzter Spalte. */
  const collect = async () => {
    const inst = instance();
    if (!inst) return null;
    const cols = inst.visibleColumns.map((c) => (c as unknown as Record<string, Meta | undefined>)[META]).filter((m): m is Meta => Boolean(m));
    const headers = cols.map((m) => m.headerName);
    const out: XlsxCell[][] = inst.rows.map((r) =>
      cols.map((m) => {
        const v: unknown = r.values[m.field];
        return v === null || v === undefined || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? (v as XlsxCell) : String(v);
      }),
    );
    if (comments) {
      const ids = inst.rows.map((r) => ({ id: idOf(r.original), projectId: comments.projectIdOf ? comments.projectIdOf(r.original as T) : (comments.projectId ?? '') }));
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
          <GridLayouts gridKey={gridKey ?? exportName} ready={ready} capture={captureLayout} apply={applyLayout} />
          {onTrashChange && <CheckBox text={t('common.showTrash')} checked={Boolean(trash)} onChange={(e) => onTrashChange(Boolean((e.target as unknown as { checked?: boolean }).checked))} />}
          <span style={{ marginLeft: 'auto', color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('common.rowsOf', { shown, total: rows.length })}</span>
        </div>
        {info && <span style={{ color: 'var(--sapPositiveColor, #107e3e)' }}>{info}</span>}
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
          columns={columns.map((c) => ({ id: c.field, label: c.headerName, visible: !hiddenIds.has(c.field) }))}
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
        <div style={{ flex: 1, minHeight: 200 }}>
          <AnalyticalTable
            data={rows as Record<string, unknown>[]}
            columns={tableColumns}
            tableInstance={tableRef}
            reactTableOptions={reactTableOptions}
            tableHooks={tableHooks}
            globalFilterValue={quick}
            filterable
            sortable
            groupable={false}
            alternateRowColor
            retainColumnWidth
            visibleRowCountMode="AutoWithEmptyRows"
            style={{ height: '100%' }}
          />
        </div>
      </div>
    </Ctx.Provider>
  );
}
