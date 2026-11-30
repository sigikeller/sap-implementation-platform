import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AllCommunityModule,
  CellValueChangedEvent,
  ColDef,
  GridApi,
  GridReadyEvent,
  ModuleRegistry,
  themeQuartz,
} from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Input } from '@ui5/webcomponents-react/Input';
import { useI18n } from '../../lib/i18n';
import { Cell, downloadXlsx } from '../../lib/xlsx';
import { ColumnChooser } from './ColumnChooser';
import { GridLayouts, LayoutState } from './GridLayouts';
import { api } from '../../lib/api';
import { CommentsDialog } from '../comments/CommentsDialog';

// Alle Community-Funktionen (Sortieren, Filtern, Spaltenbreite, Bearbeiten, CSV-Export) bereitstellen.
ModuleRegistry.registerModules([AllCommunityModule]);

export type { ColDef };

/** Spaltenbaustein fuer Datumsfelder (JJJJ-MM-TT): Doppelklick oeffnet den Kalender-Editor des Browsers. */
export const dateColumn = { cellEditor: 'agDateStringCellEditor', filter: 'agTextColumnFilter' } as const;

/** Tabellenfarben und Schrift passend zum SAP-Fiori-Design (Horizon). */
const fioriTheme = themeQuartz.withParams({
  accentColor: '#0070f2',
  backgroundColor: '#ffffff',
  foregroundColor: '#1d2d3e',
  borderColor: '#d9d9d9',
  headerBackgroundColor: '#f5f6f7',
  headerTextColor: '#1d2d3e',
  headerFontWeight: 700,
  oddRowBackgroundColor: '#fafafa',
  fontFamily: '"72", "72full", Arial, Helvetica, sans-serif',
  fontSize: 14,
  wrapperBorderRadius: 8,
});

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
}

interface DataGridProps<T> {
  comments?: GridComments<T>;
  rows: T[];
  columns: ColDef<T>[];
  /** Eindeutige ID einer Zeile; haelt Auswahl und Bearbeitung beim Neuladen stabil. */
  getRowId?: (row: T) => string;
  onCellValueChanged?: (event: CellValueChangedEvent<T>) => void;
  /** Zeilenklick; colId nennt die angeklickte Spalte (so bleibt Doppelklick-Bearbeiten in anderen Spalten moeglich). */
  onRowClicked?: (row: T, colId?: string) => void;
  /** Zeilenaktionen (je Angabe ein Knopf am Zeilenende): in den Papierkorb, wiederherstellen, endgueltig loeschen (mit Rueckfrage). */
  onArchive?: (row: T) => void;
  onRestore?: (row: T) => void;
  onDelete?: (row: T) => void;
  /** Schalter "Papierkorb anzeigen" in der Werkzeugleiste (nur wenn beide Angaben gesetzt sind). */
  trash?: boolean;
  onTrashChange?: (value: boolean) => void;
  /** Ohne Schreibrecht: alle Spalten nicht bearbeitbar. */
  readOnly?: boolean;
  /** Dateiname fuer den CSV-Export (ohne Endung). */
  exportName?: string;
  /** Name der Liste fuer gespeicherte persoenliche Ansichten (Standard: exportName). */
  gridKey?: string;
}

/**
 * Tabelle im Excel-Stil: Klick auf die Kopfzeile sortiert, Filterfeld unter jeder Ueberschrift,
 * Spaltenbreite per Maus, Spalten verschieben, Schnellsuche ueber alle Spalten, Export als CSV.
 * Fuellt die verfuegbare Hoehe des umgebenden Containers (muss ein Flex-Container in Spaltenrichtung sein).
 */
export function DataGrid<T>({ rows, columns, getRowId, onCellValueChanged, onRowClicked, onArchive, onRestore, onDelete, trash, onTrashChange, readOnly = false, exportName = 'export', gridKey, comments }: DataGridProps<T>) {
  const { t } = useI18n();
  const apiRef = useRef<GridApi<T> | null>(null);
  const [quick, setQuick] = useState('');
  const [shown, setShown] = useState(rows.length);
  const [ready, setReady] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [, setChooserTick] = useState(0); // neu zeichnen, nachdem die Spaltenauswahl etwas geaendert hat
  const [info, setInfo] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [commentRow, setCommentRow] = useState<T | null>(null);
  const commentProject = comments?.projectId;
  const commentType = comments?.entityType;
  const hasComments = Boolean(comments); // nur der Wahrheitswert zaehlt, sonst wuerden die Spalten bei jedem Rendern neu gebaut

  const loadCounts = useCallback(async () => {
    if (!commentProject || !commentType) return;
    try {
      setCounts(await api.commentCounts(commentProject, commentType));
    } catch {
      setCounts({}); // ohne Leserecht o. ae.: Spalte bleibt ohne Anzahl
    }
  }, [commentProject, commentType]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts, rows]);

  const visibleColumns = useMemo<ColDef<T>[]>(() => {
    const plain = readOnly ? columns.map((c) => ({ ...c, editable: false })) : columns;
    const idOf = (row?: T) => (row as unknown as { id?: string } | undefined)?.id ?? '';
    const commentColumn: ColDef<T> = {
      colId: 'comments',
      headerName: '💬',
      headerTooltip: t('grid.comments'),
      filter: 'agNumberColumnFilter',
      floatingFilter: false,
      editable: false,
      resizable: false,
      flex: 0,
      minWidth: 90,
      maxWidth: 100,
      valueGetter: (p) => counts[idOf(p.data)] ?? 0,
      cellRenderer: (p: { data?: T; value?: number }) => (
        <Button design="Transparent" tooltip={t('grid.comments')} onClick={() => p.data && setCommentRow(p.data)}>
          {p.value ? `💬 ${p.value}` : '💬'}
        </Button>
      ),
    };
    const base = hasComments ? [...plain, commentColumn] : plain;
    if (!onArchive && !onRestore && !onDelete) return base;
    const deleteColumn: ColDef<T> = {
      colId: 'actions',
      headerName: '',
      sortable: false,
      filter: false,
      floatingFilter: false,
      resizable: false,
      editable: false,
      minWidth: onRestore && onDelete ? 270 : 130,
      maxWidth: onRestore && onDelete ? 300 : 150,
      flex: 0,
      cellRenderer: (p: { data?: T }) => (
        <>
          {onArchive && (
            <Button design="Transparent" onClick={() => p.data && onArchive(p.data)}>
              {t('common.archive')}
            </Button>
          )}
          {onRestore && (
            <Button design="Transparent" onClick={() => p.data && onRestore(p.data)}>
              {t('common.restore')}
            </Button>
          )}
          {onDelete && (
            <Button
              design="Transparent"
              onClick={() => {
                if (p.data && window.confirm(t('common.confirmDelete'))) onDelete(p.data);
              }}
            >
              {t('common.deleteForever')}
            </Button>
          )}
        </>
      ),
    };
    return [...base, deleteColumn];
  }, [columns, readOnly, onArchive, onRestore, onDelete, t, hasComments, counts]);

  const defaultColDef = useMemo<ColDef<T>>(
    () => ({ sortable: true, filter: true, floatingFilter: true, resizable: true, minWidth: 90, flex: 1 }),
    [],
  );

  const onGridReady = (e: GridReadyEvent<T>) => {
    apiRef.current = e.api;
    setReady(true);
  };

  /** Aktueller Listenzustand fuer eine gespeicherte Ansicht: Spalten (Reihenfolge, Breite, Sortierung, Sichtbarkeit), Filter, Suchtext. */
  const captureLayout = (): LayoutState => ({
    columns: apiRef.current?.getColumnState() ?? [],
    filter: apiRef.current?.getFilterModel() ?? null,
    quick,
  });

  /** Ansicht anwenden; null = Standardansicht (alles zuruecksetzen). */
  const applyLayout = (state: LayoutState | null) => {
    const api = apiRef.current;
    if (!api) return;
    if (!state) {
      api.resetColumnState();
      api.setFilterModel(null);
      setQuick('');
      return;
    }
    api.applyColumnState({ state: (state.columns as never[]) ?? [], applyOrder: true });
    api.setFilterModel((state.filter as never) ?? null);
    setQuick(typeof state.quick === 'string' ? state.quick : '');
  };

  /** Kommentar-Log je Zeile (nur sichtbare Kommentare, vom Server) fuer den Export; bei Fehlern bleibt die Spalte leer. */
  const fetchLogs = async (ids: { id: string; projectId: string }[]): Promise<Record<string, string>> => {
    if (!comments) return {};
    const out: Record<string, string> = {};
    for (const projectId of new Set(ids.map((r) => r.projectId))) {
      if (!projectId) continue;
      try {
        Object.assign(out, await api.commentLogs(projectId, comments.entityType));
      } catch {
        /* kein Leserecht o. ae. */
      }
    }
    return out;
  };

  /** Sichtbare Spalten, gefilterte und sortierte Zeilen: genau das, was die Tabelle zeigt; mit Kommentar-Log als letzter Spalte. */
  const collect = async () => {
    const api = apiRef.current;
    if (!api) return null;
    const cols = api.getAllDisplayedColumns().filter((c) => c.getColDef().field);
    const headers = cols.map((c) => c.getColDef().headerName ?? c.getColDef().field ?? '');
    const out: Cell[][] = [];
    const ids: { id: string; projectId: string }[] = [];
    api.forEachNodeAfterFilterAndSort((node) => {
      out.push(
        cols.map((c) => {
          const v = api.getCellValue({ rowNode: node, colKey: c }) as unknown;
          return v === null || v === undefined || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? (v as Cell) : String(v);
        }),
      );
      const row = node.data;
      ids.push({ id: (row as unknown as { id?: string } | undefined)?.id ?? '', projectId: row && comments ? (comments.projectIdOf ? comments.projectIdOf(row) : (comments.projectId ?? '')) : '' });
    });
    if (comments) {
      const logs = await fetchLogs(ids);
      headers.push(t('grid.commentLog'));
      out.forEach((r, i) => r.push(logs[ids[i]!.id] ?? ''));
    }
    return { headers, rows: out };
  };

  const exportXlsx = async () => {
    const data = await collect();
    if (data) downloadXlsx(exportName, exportName, data.headers, data.rows);
  };

  /** CSV (Komma, Anfuehrungszeichen, UTF-8 mit BOM fuer Excel). */
  const exportCsv = async () => {
    const data = await collect();
    if (!data) return;
    const cell = (v: Cell) => {
      const text = v === null || v === undefined ? '' : String(v);
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const csv = [data.headers, ...data.rows].map((r) => r.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** Als Text mit Tabulatoren in die Zwischenablage (laesst sich direkt in Excel einfuegen). */
  const copyTable = async () => {
    const data = await collect();
    if (!data) return;
    const cell = (v: Cell) => (v === null || v === undefined ? '' : String(v).replace(/[\t\r\n]+/g, ' '));
    const text = [data.headers, ...data.rows].map((r) => r.map(cell).join('\t')).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setInfo(t('grid.copied', { n: data.rows.length }));
    } catch {
      setInfo(null);
    }
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <Input
          type="Search"
          placeholder={t('grid.search')}
          value={quick}
          onInput={(e) => setQuick((e.target as unknown as { value: string }).value)}
          style={{ minWidth: 260 }}
        />
        <Button
          design="Transparent"
          onClick={() => {
            setQuick('');
            apiRef.current?.setFilterModel(null);
          }}
        >
          {t('grid.resetFilters')}
        </Button>
        <Button design="Transparent" onClick={() => apiRef.current?.resetColumnState()}>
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
        {onTrashChange && (
          <CheckBox text={t('common.showTrash')} checked={Boolean(trash)} onChange={(e) => onTrashChange(Boolean((e.target as unknown as { checked?: boolean }).checked))} />
        )}
        <span style={{ marginLeft: 'auto', color: 'var(--sapContent_LabelColor, #556b82)' }}>
          {t('common.rowsOf', { shown, total: rows.length })}
        </span>
      </div>
      {info && <span style={{ color: 'var(--sapPositiveColor, #107e3e)' }}>{info}</span>}
      {comments && commentRow && (
        <CommentsDialog
          open
          title={comments.titleOf ? comments.titleOf(commentRow) : ''}
          projectId={comments.projectIdOf ? comments.projectIdOf(commentRow) : (comments.projectId ?? '')}
          entityType={comments.entityType}
          entityId={(commentRow as unknown as { id: string }).id}
          canWrite={comments.canWrite}
          onClose={() => setCommentRow(null)}
          onChanged={() => void loadCounts()}
        />
      )}
      <ColumnChooser
        columns={(apiRef.current?.getColumns() ?? [])
          .filter((c) => c.getColId() !== 'actions')
          .map((c) => ({ id: c.getColId(), label: c.getColDef().headerName || c.getColDef().field || c.getColId(), visible: c.isVisible() }))}
        open={chooserOpen}
        onToggle={(id, visible) => {
          apiRef.current?.setColumnsVisible([id], visible);
          setChooserTick((n) => n + 1);
        }}
        onShowAll={() => {
          const api = apiRef.current;
          api?.setColumnsVisible((api.getColumns() ?? []).map((c) => c.getColId()), true);
          setChooserTick((n) => n + 1);
        }}
        onClose={() => setChooserOpen(false)}
      />
      <div style={{ flex: 1, minHeight: 200 }}>
        <AgGridReact<T>
          theme={fioriTheme}
          rowData={rows}
          columnDefs={visibleColumns}
          defaultColDef={defaultColDef}
          quickFilterText={quick}
          getRowId={getRowId ? (p) => getRowId(p.data) : undefined}
          onGridReady={onGridReady}
          onModelUpdated={(e) => setShown(e.api.getDisplayedRowCount())}
          onCellValueChanged={onCellValueChanged}
          onCellClicked={onRowClicked ? (e) => e.data && onRowClicked(e.data, e.column.getColId()) : undefined}
          rowStyle={onRowClicked ? { cursor: 'pointer' } : undefined}
          stopEditingWhenCellsLoseFocus
          enableCellTextSelection
          animateRows={false}
        />
      </div>
    </div>
  );
}
