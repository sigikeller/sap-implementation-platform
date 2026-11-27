import { useMemo, useRef, useState } from 'react';
import {
  AllCommunityModule,
  CellValueChangedEvent,
  ColDef,
  GridApi,
  GridReadyEvent,
  ModuleRegistry,
} from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

// Alle Community-Funktionen (Sortieren, Filtern, Spaltenbreite, Bearbeiten, CSV-Export) bereitstellen.
ModuleRegistry.registerModules([AllCommunityModule]);

export type { ColDef };

interface DataGridProps<T> {
  rows: T[];
  columns: ColDef<T>[];
  /** Eindeutige ID einer Zeile; haelt Auswahl und Bearbeitung beim Neuladen stabil. */
  getRowId?: (row: T) => string;
  onCellValueChanged?: (event: CellValueChangedEvent<T>) => void;
  /** Dateiname fuer den CSV-Export (ohne Endung). */
  exportName?: string;
  height?: number;
}

/**
 * Tabelle im Excel-Stil: Klick auf die Kopfzeile sortiert, Filterfeld unter jeder Ueberschrift,
 * Spaltenbreite per Maus, Spalten verschieben, Schnellsuche ueber alle Spalten, Export als CSV.
 */
export function DataGrid<T>({ rows, columns, getRowId, onCellValueChanged, exportName = 'export', height = 460 }: DataGridProps<T>) {
  const apiRef = useRef<GridApi<T> | null>(null);
  const [quick, setQuick] = useState('');
  const [shown, setShown] = useState(rows.length);

  const defaultColDef = useMemo<ColDef<T>>(
    () => ({ sortable: true, filter: true, floatingFilter: true, resizable: true, minWidth: 90, flex: 1 }),
    [],
  );

  const onGridReady = (e: GridReadyEvent<T>) => {
    apiRef.current = e.api;
  };

  return (
    <div style={{ margin: '0.5rem 0 1rem' }}>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
        <input
          type="search"
          placeholder="Suchen in allen Spalten …"
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          style={{ minWidth: 240 }}
        />
        <button
          type="button"
          onClick={() => {
            setQuick('');
            apiRef.current?.setFilterModel(null);
          }}
        >
          Filter zurücksetzen
        </button>
        <button type="button" onClick={() => apiRef.current?.resetColumnState()}>
          Spalten zurücksetzen
        </button>
        <button type="button" onClick={() => apiRef.current?.exportDataAsCsv({ fileName: `${exportName}.csv` })}>
          Export CSV
        </button>
        <span style={{ marginLeft: 'auto', color: '#555' }}>
          {shown} von {rows.length} Zeilen
        </span>
      </div>
      <div style={{ height, width: '100%' }}>
        <AgGridReact<T>
          rowData={rows}
          columnDefs={columns}
          defaultColDef={defaultColDef}
          quickFilterText={quick}
          getRowId={getRowId ? (p) => getRowId(p.data) : undefined}
          onGridReady={onGridReady}
          onModelUpdated={(e) => setShown(e.api.getDisplayedRowCount())}
          onCellValueChanged={onCellValueChanged}
          stopEditingWhenCellsLoseFocus
          enableCellTextSelection
          animateRows={false}
        />
      </div>
    </div>
  );
}
