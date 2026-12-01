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
  'comments.write',
  'documents.write',
] as const;

export type Permission = (typeof PERMISSIONS)[number];
