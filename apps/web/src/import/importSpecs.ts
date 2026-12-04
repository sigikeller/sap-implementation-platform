import type { ImportSpec } from './mappingImport';
import type { TextKey } from '../lib/i18n';

/** Listen mit Import (Schluessel wie im Backend: POST /api/projects/:id/import/:kind). */
export type ImportKind = 'waves' | 'objects' | 'sites' | 'systems' | 'system_details' | 'scope' | 'workstreams' | 'processes' | 'load_cycles' | 'deliverables';

/**
 * Spalten je Liste. `key` ist der technische Name der API, `labelKeys` verweisen auf die Spaltentitel der Liste,
 * damit auch ein Export dieser Liste wieder eingelesen werden kann.
 */
export const STRUCTURE_IMPORT: Record<ImportKind, ImportSpec> = {
  waves: {
    columns: [
      { key: 'wave_id', labelKeys: ['waves.id'] },
      { key: 'sequence_no', labelKeys: ['waves.no'] },
      { key: 'name', labelKeys: ['waves.name'] },
      { key: 'scope_description', labelKeys: [] },
      { key: 'planned_golive', labelKeys: ['waves.golive'] },
      { key: 'actual_golive', labelKeys: ['waves.actualGolive'] },
    ],
    ignoreLabelKeys: ['waves.status'],
  },
  objects: {
    columns: [
      { key: 'object_id', labelKeys: ['objects.id'] },
      { key: 'object_name', labelKeys: ['objects.name'] },
      { key: 'object_description', labelKeys: ['objects.description'] },
      { key: 'approach', labelKeys: ['objects.approach'] },
      { key: 'complexity', labelKeys: ['objects.complexity'] },
      { key: 'workstream', labelKeys: ['objects.workstream'] },
      { key: 'process', labelKeys: ['objects.process'] },
      { key: 'source_system', labelKeys: ['objects.sourceSystem'] },
      { key: 'target_system', labelKeys: ['objects.targetSystem'] },
      { key: 'note', labelKeys: ['common.note'] },
    ],
    // Status und Rollen-Spalten werden in der Liste gepflegt, nicht importiert
    ignoreLabelKeys: ['objects.status'],
  },
  sites: {
    columns: [
      { key: 'site_id', labelKeys: ['sites.id'] },
      { key: 'site_name', labelKeys: ['sites.name'] },
      { key: 'country_code', labelKeys: ['sites.country'] },
      { key: 'unit_level', labelKeys: ['sites.level'] },
      { key: 'note', labelKeys: ['common.note'] },
    ],
  },
  systems: {
    columns: [
      { key: 'system_id', labelKeys: ['systems.id'] },
      { key: 'system_name', labelKeys: ['systems.name'] },
      { key: 'system_type', labelKeys: ['systems.type'] },
    ],
  },
  system_details: {
    columns: [
      { key: 'system', labelKeys: ['sysd.system', 'systems.id'] },
      { key: 'sid', labelKeys: ['sysd.sid'] },
      { key: 'client', labelKeys: ['sysd.client'] },
      { key: 'tier', labelKeys: ['sysd.tier'] },
      { key: 'description', labelKeys: ['sysd.description'] },
      { key: 'note', labelKeys: ['common.note'] },
    ],
    ignoreLabelKeys: ['systems.name'],
  },
  scope: {
    columns: [
      { key: 'wave', labelKeys: ['common.wave', 'waves.id'] },
      { key: 'object', labelKeys: ['scope.object'] },
      { key: 'site', labelKeys: ['scope.site'] },
      { key: 'source_system', labelKeys: ['scope.source'] },
      { key: 'scope', labelKeys: ['scope.scope'] },
      { key: 'volume', labelKeys: ['scope.volume'] },
      { key: 'note', labelKeys: ['common.note'] },
    ],
    // Namen sind aus den Schluesseln abgeleitet und werden nicht importiert
    ignoreLabelKeys: ['scope.objectName', 'scope.siteName'],
  },
  workstreams: {
    columns: [
      { key: 'workstream_id', labelKeys: ['ws.f.workstream_id'] },
      { key: 'workstream_name', labelKeys: ['ws.f.workstream_name'] },
      { key: 'owner', labelKeys: ['ws.f.owner_user_id'] },
    ],
    ignoreLabelKeys: ['ws.f.members'],
  },
  processes: {
    columns: [
      { key: 'process_id', labelKeys: ['proc.f.process_id'] },
      { key: 'process_name', labelKeys: ['proc.f.process_name'] },
    ],
  },
  load_cycles: {
    columns: [
      { key: 'load_cycle_id', labelKeys: ['lc.f.load_cycle_id'] },
      { key: 'name', labelKeys: ['lc.f.name'] },
      { key: 'description', labelKeys: ['lc.f.description'] },
      { key: 'sort_order', labelKeys: ['lc.f.sort_order'] },
      { key: 'goal', labelKeys: ['lc.f.goal'] },
      { key: 'cycle_type', labelKeys: ['lc.f.cycle_type'] },
      { key: 'planned_start', labelKeys: ['lc.f.planned_start'] },
      { key: 'planned_end', labelKeys: ['lc.f.planned_end'] },
    ],
    ignoreLabelKeys: ['lc.f.status_key'],
  },
  // Spaltentitel wie in der Deliverable-Liste (Area, Deliverable ID, Deliverable Name, ...), auch deutsch
  deliverables: {
    columns: [
      { key: 'area', labelKeys: ['dlv.f.area'] },
      { key: 'deliverable_id', labelKeys: ['dlv.f.deliverable_id'] },
      { key: 'name', labelKeys: ['dlv.f.name'], aliases: ['Name'] },
      { key: 'description', labelKeys: ['dlv.f.description'], aliases: ['Description'] },
      { key: 'document_type', labelKeys: ['dlv.f.document_type'] },
      { key: 'store_location', labelKeys: ['dlv.f.store_location'] },
      { key: 'parent', labelKeys: ['dlv.f.parent'], aliases: ['Parent'] },
      { key: 'template', labelKeys: ['dlv.f.template'] },
      // "Fromality" (Schreibfehler in der Vorlage) wird ebenfalls erkannt
      { key: 'formality', labelKeys: ['dlv.f.formality'], aliases: ['Fromality'] },
      { key: 'note', labelKeys: ['common.note'] },
    ],
  },
};

/** Tasks eines Process Flow (Designer); Spaltentitel wie in der Vorlage (Step, Migration Step, Task, Team, Classification, Tool, Sequence) */
export const FLOW_IMPORT: ImportSpec = {
  columns: [
    { key: 'step', labelKeys: ['flow.f.step'] },
    { key: 'step_name', labelKeys: ['flow.f.step_name'] },
    { key: 'task_no', labelKeys: ['flow.f.task_no'] },
    { key: 'task', labelKeys: ['flow.f.task'] },
    { key: 'team', labelKeys: ['flow.f.team'] },
    { key: 'classification', labelKeys: ['flow.f.classification'] },
    { key: 'tool', labelKeys: ['flow.f.tool'] },
    { key: 'description', labelKeys: ['flow.f.description'] },
    { key: 'predecessors', labelKeys: ['flow.f.predecessors'] },
  ],
  ignoreLabelKeys: ['flow.approach', 'flow.f.active'],
};

/** Texte je Liste: Titel des Fensters und Hinweis, was der Import tut. */
export const IMPORT_TEXTS: Record<ImportKind, { title: TextKey; hint: TextKey }> = {
  waves: { title: 'imp.title.waves', hint: 'imp.hint.waves' },
  objects: { title: 'imp.title.objects', hint: 'imp.hint.objects' },
  sites: { title: 'imp.title.sites', hint: 'imp.hint.sites' },
  systems: { title: 'imp.title.systems', hint: 'imp.hint.systems' },
  system_details: { title: 'imp.title.systemDetails', hint: 'imp.hint.systemDetails' },
  scope: { title: 'imp.title.scope', hint: 'imp.hint.scope' },
  workstreams: { title: 'imp.title.workstreams', hint: 'imp.hint.workstreams' },
  processes: { title: 'imp.title.processes', hint: 'imp.hint.processes' },
  load_cycles: { title: 'imp.title.loadCycles', hint: 'imp.hint.loadCycles' },
  deliverables: { title: 'imp.title.deliverables', hint: 'imp.hint.deliverables' },
};
