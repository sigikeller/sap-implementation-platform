import { useMemo, useRef, useState } from 'react';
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
import { useI18n } from './i18n';
import { Cell, downloadXlsx } from './xlsx';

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

interface DataGridProps<T> {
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
}

/**
 * Tabelle im Excel-Stil: Klick auf die Kopfzeile sortiert, Filterfeld unter jeder Ueberschrift,
 * Spaltenbreite per Maus, Spalten verschieben, Schnellsuche ueber alle Spalten, Export als CSV.
 * Fuellt die verfuegbare Hoehe des umgebenden Containers (muss ein Flex-Container in Spaltenrichtung sein).
 */
export function DataGrid<T>({ rows, columns, getRowId, onCellValueChanged, onRowClicked, onArchive, onRestore, onDelete, trash, onTrashChange, readOnly = false, exportName = 'export' }: DataGridProps<T>) {
  const { t } = useI18n();
  const apiRef = useRef<GridApi<T> | null>(null);
  const [quick, setQuick] = useState('');
  const [shown, setShown] = useState(rows.length);

  const visibleColumns = useMemo<ColDef<T>[]>(() => {
    const base = readOnly ? columns.map((c) => ({ ...c, editable: false })) : columns;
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
  }, [columns, readOnly, onArchive, onRestore, onDelete, t]);

  const defaultColDef = useMemo<ColDef<T>>(
    () => ({ sortable: true, filter: true, floatingFilter: true, resizable: true, minWidth: 90, flex: 1 }),
    [],
  );

  const onGridReady = (e: GridReadyEvent<T>) => {
    apiRef.current = e.api;
  };

  /** Exportiert genau, was die Tabelle zeigt: sichtbare Spalten, gefilterte und sortierte Zeilen. */
  const exportXlsx = () => {
    const api = apiRef.current;
    if (!api) return;
    const cols = api.getAllDisplayedColumns().filter((c) => c.getColDef().field);
    const headers = cols.map((c) => c.getColDef().headerName ?? c.getColDef().field ?? '');
    const out: Cell[][] = [];
    api.forEachNodeAfterFilterAndSort((node) => {
      out.push(
        cols.map((c) => {
          const v = api.getCellValue({ rowNode: node, colKey: c }) as unknown;
          return v === null || v === undefined || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? (v as Cell) : String(v);
        }),
      );
    });
    downloadXlsx(exportName, exportName, headers, out);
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
        <Button design="Transparent" onClick={() => apiRef.current?.exportDataAsCsv({ fileName: `${exportName}.csv` })}>
          {t('grid.exportCsv')}
        </Button>
        <Button design="Transparent" onClick={exportXlsx}>
          {t('grid.exportXlsx')}
        </Button>
        {onTrashChange && (
          <CheckBox text={t('common.showTrash')} checked={Boolean(trash)} onChange={(e) => onTrashChange(Boolean((e.target as unknown as { checked?: boolean }).checked))} />
        )}
        <span style={{ marginLeft: 'auto', color: 'var(--sapContent_LabelColor, #556b82)' }}>
          {t('common.rowsOf', { shown, total: rows.length })}
        </span>
      </div>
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
