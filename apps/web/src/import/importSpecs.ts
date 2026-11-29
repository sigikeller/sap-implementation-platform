import type { ImportSpec } from './mappingImport';
import type { TextKey } from '../lib/i18n';

/** Listen mit Import (Schluessel wie im Backend: POST /api/projects/:id/import/:kind). */
export type ImportKind = 'waves' | 'objects' | 'sites' | 'systems' | 'scope';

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
    ],
    ignoreLabelKeys: ['objects.status'],
  },
  sites: {
    columns: [
      { key: 'site_id', labelKeys: ['sites.id'] },
      { key: 'site_name', labelKeys: ['sites.name'] },
      { key: 'country_code', labelKeys: ['sites.country'] },
      { key: 'unit_level', labelKeys: ['sites.level'] },
    ],
  },
  systems: {
    columns: [
      { key: 'system_id', labelKeys: ['systems.id'] },
      { key: 'system_name', labelKeys: ['systems.name'] },
      { key: 'system_type', labelKeys: ['systems.type'] },
    ],
  },
  scope: {
    columns: [
      { key: 'wave', labelKeys: ['common.wave', 'waves.id'] },
      { key: 'object', labelKeys: ['scope.object'] },
      { key: 'site', labelKeys: ['scope.site'] },
      { key: 'source_system', labelKeys: ['scope.source'] },
      { key: 'scope', labelKeys: ['scope.scope'] },
      { key: 'volume', labelKeys: ['scope.volume'] },
    ],
    // Namen sind aus den Schluesseln abgeleitet und werden nicht importiert
    ignoreLabelKeys: ['scope.objectName', 'scope.siteName'],
  },
};

/** Texte je Liste: Titel des Fensters und Hinweis, was der Import tut. */
export const IMPORT_TEXTS: Record<ImportKind, { title: TextKey; hint: TextKey }> = {
  waves: { title: 'imp.title.waves', hint: 'imp.hint.waves' },
  objects: { title: 'imp.title.objects', hint: 'imp.hint.objects' },
  sites: { title: 'imp.title.sites', hint: 'imp.hint.sites' },
  systems: { title: 'imp.title.systems', hint: 'imp.hint.systems' },
  scope: { title: 'imp.title.scope', hint: 'imp.hint.scope' },
};
