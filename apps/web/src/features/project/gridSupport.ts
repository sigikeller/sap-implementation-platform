/** Gemeinsame Helfer der Listen auf der Projektseite (Papierkorb-Aktionen, Zellaenderungen). */

/** Papierkorb-Aktionen einer Liste; werden an die Tabellen weitergereicht. */
export interface RowActions {
  trash: boolean;
  setTrash: (v: boolean) => void;
  archive: (id: string) => void;
  restore: (id: string) => void;
  remove: (id: string) => void;
  /** Recht archive.manage: archivieren, wiederherstellen, endgueltig loeschen (Standard: nur Administratoren) */
  canArchive: boolean;
}

/** Tabellen-Eigenschaften fuer Archivieren/Wiederherstellen/Loeschen: Papierkorb ist schreibgeschuetzt, Aktionen nur mit Schreibrecht. */
export function gridActions<T extends { id: string }>(canWrite: boolean, a: RowActions) {
  return {
    trash: a.trash,
    // Papierkorb nur fuer Benutzer mit archive.manage
    onTrashChange: a.canArchive ? a.setTrash : undefined,
    readOnly: !canWrite || a.trash,
    onArchive: canWrite && a.canArchive && !a.trash ? (r: T) => a.archive(r.id) : undefined,
    onRestore: canWrite && a.canArchive && a.trash ? (r: T) => a.restore(r.id) : undefined,
    onDelete: canWrite && a.canArchive && a.trash ? (r: T) => a.remove(r.id) : undefined,
  };
}

export type EditFn = (id: string, patch: Record<string, unknown>) => Promise<void>;

/** Zellaenderung speichern; leere Eingabe in optionalen Feldern bedeutet "leeren" (null). */
export function fieldEdit<T extends { id: string }>(row: T, field: string, newValue: unknown, onEdit: EditFn) {
  const value = newValue === '' || newValue === undefined ? null : newValue;
  void onEdit(row.id, { [field]: value });
}
