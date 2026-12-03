import { useSyncExternalStore } from 'react';

/**
 * Zeilenhoehe aller Tabellen (persoenlich, im Browser gespeichert). Wie in Excel: Standard ist die kleinste
 * gut lesbare Hoehe; groessere Stufen fuer Touch-Bedienung (z. B. iPad).
 */
export const ROW_HEIGHTS = { compact: 28, medium: 36, large: 44 } as const;
export type RowDensity = keyof typeof ROW_HEIGHTS;
export const DEFAULT_DENSITY: RowDensity = 'compact';
const STORAGE_KEY = 'ui.grid.rowHeight';

export function parseDensity(value: unknown): RowDensity {
  return typeof value === 'string' && value in ROW_HEIGHTS ? (value as RowDensity) : DEFAULT_DENSITY;
}

function read(): RowDensity {
  try {
    return parseDensity(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_DENSITY;
  }
}

const listeners = new Set<() => void>();
let current: RowDensity = read();

export function setRowDensity(next: RowDensity) {
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* Speicher nicht verfuegbar: nur fuer diese Sitzung */
  }
  listeners.forEach((l) => l());
}

/** Aktuelle Stufe; alle Tabellen folgen einer Aenderung sofort. */
export function useRowDensity(): RowDensity {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
