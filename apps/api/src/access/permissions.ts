/** Rechtekatalog (Quelle der Wahrheit: Tabelle permission, Migration 0005). */
export const PERMISSIONS = [
  'project.read',
  'project.write',
  'members.read',
  'members.manage',
  'waves.read',
  'waves.write',
  'objects.read',
  'objects.write',
  'sites.read',
  'sites.write',
  'systems.read',
  'systems.write',
  'scope.read',
  'scope.write',
  'mapping.read',
  'mapping.write',
  'workstreams.read',
  'workstreams.write',
  'processes.read',
  'processes.write',
  'load_cycles.read',
  'load_cycles.write',
  'comments.write',
  'documents.write',
  /** Project Deliverables ansehen bzw. pflegen */
  'deliverables.read',
  'deliverables.write',
  /** Process Flow (Schritte und Tasks je Vorgehen) ansehen bzw. im Projekt pflegen */
  'flows.read',
  'flows.write',
  /** Status der Tasks je Load Cycle und Migrationsobjekt erfassen */
  'flow_tasks.write',
  /** Papierkorb: archivieren, wiederherstellen, endgueltig loeschen (Standard: nur ADMIN) */
  'archive.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];
