import { z } from 'zod';
import type { Permission } from '../access/permissions';

/**
 * Datensatzarten mit Kommentaren: entity_type ist der Tabellenname (Regel 6).
 * Lesen darf, wer den Datensatz lesen darf; Tabelle und Recht stammen nur aus dieser festen Liste, nie aus der Anfrage.
 */
export const COMMENT_ENTITIES = {
  project: { table: 'project', read: 'project.read', archivable: true },
  wave: { table: 'wave', read: 'waves.read', archivable: true },
  migration_object: { table: 'migration_object', read: 'objects.read', archivable: true },
  site: { table: 'site', read: 'sites.read', archivable: true },
  system: { table: 'system', read: 'systems.read', archivable: true },
  system_detail: { table: 'system_detail', read: 'systems.read', archivable: true },
  migration_scope: { table: 'migration_scope', read: 'scope.read', archivable: true },
  mapping_sheet: { table: 'mapping_sheet', read: 'mapping.read', archivable: true },
  mapping_line: { table: 'mapping_line', read: 'mapping.read', archivable: true },
  project_member: { table: 'project_member', read: 'members.read', archivable: false },
  workstream: { table: 'workstream', read: 'workstreams.read', archivable: true },
  process: { table: 'process', read: 'processes.read', archivable: true },
  load_cycle: { table: 'load_cycle', read: 'load_cycles.read', archivable: true },
  deliverable: { table: 'deliverable', read: 'deliverables.read', archivable: true },
  flow_task_execution: { table: 'flow_task_execution', read: 'flows.read', archivable: true },
} as const satisfies Record<string, { table: string; read: Permission; archivable: boolean }>;

export type CommentEntityType = keyof typeof COMMENT_ENTITIES;
export const COMMENT_ENTITY_TYPES = Object.keys(COMMENT_ENTITIES) as [CommentEntityType, ...CommentEntityType[]];

export const MAX_COMMENT_LENGTH = 4000;

const entityType = z.enum(COMMENT_ENTITY_TYPES);

export const commentListSchema = z.object({ entity_type: entityType, entity_id: z.string().uuid() });
export const commentCountsSchema = z.object({ entity_type: entityType });
export const commentCreateSchema = z.object({
  entity_type: entityType,
  entity_id: z.string().uuid(),
  body: z.string().trim().min(1, 'The comment must not be empty.').max(MAX_COMMENT_LENGTH),
  /** internal = nur interne Benutzer, all_members = auch externe Projektmitglieder */
  visibility: z.enum(['internal', 'all_members']).default('internal'),
});

export type CommentCreate = z.infer<typeof commentCreateSchema>;
