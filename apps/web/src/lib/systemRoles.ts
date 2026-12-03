/**
 * Rolle eines Systems aus seinem Typ (Auswahlliste system_type), wie SQL "LIKE '%source%'":
 * Quellsystem ist jeder Typ, dessen Schluessel oder Bezeichnung "source" enthaelt (z. B. source, source_target,
 * "Source and Target"), Zielsystem entsprechend "target". Gross-/Kleinschreibung egal.
 */
export type SystemRole = 'source' | 'target';

export function hasSystemRole(role: SystemRole, typeKey: string | null | undefined, typeLabel?: string | null): boolean {
  return [typeKey, typeLabel].some((v) => typeof v === 'string' && v.toLowerCase().includes(role));
}

/** Systeme mit der Rolle; label liefert die Bezeichnung des Typs (Auswahlliste system_type). */
export function systemsWithRole<S extends { system_type: string }>(systems: S[], role: SystemRole, label?: (key: string) => string): S[] {
  return systems.filter((s) => hasSystemRole(role, s.system_type, label?.(s.system_type)));
}
