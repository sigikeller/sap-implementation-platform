import { BadRequestException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { z } from 'zod';

/**
 * Auswahllisten, deren Schluessel als Text in Fachspalten stehen (frueher feste CHECK-Werte, Migration 0012).
 * Die Spalte enthaelt lookup_value.key; die Anwendung prueft gegen die aktiven Werte der Liste (Regel 5).
 */
export const KEY_LISTS = [
  'org_type',
  'landscape_type',
  'project_status',
  'wave_status',
  'object_status',
  'mapping_status',
  'load_cycle_status',
  'load_cycle_type',
  'system_type',
  'system_tier',
  'unit_level',
  'scope_value',
  'migration_approach',
  'complexity',
  'task_classification',
  'task_status',
  'deliverable_area',
  'deliverable_document_type',
  'store_location',
  'deliverable_formality',
] as const;
export type KeyList = (typeof KEY_LISTS)[number];

/**
 * Werte, an denen Logik haengt: Text aenderbar, aber nicht deaktivierbar.
 * org_type owner = intern (Rechte, Sichtbarkeit); Scope-Werte steuern Farben und Vorgaben; Status = Standardwert der Tabelle.
 */
export const PROTECTED_KEYS: Partial<Record<KeyList, readonly string[]>> = {
  org_type: ['owner'],
  scope_value: ['yes', 'no', 'tbd'],
  unit_level: ['site'],
  system_type: ['source'],
  project_status: ['planned'],
  wave_status: ['planned'],
  object_status: ['open'],
  mapping_status: ['draft'],
  load_cycle_status: ['planned'],
  // Status der Tasks steuert Farben im Process Flow; planned ist der Standardwert
  task_status: ['planned', 'in_progress', 'done', 'blocked', 'skipped'],
};

export function isProtectedKey(list: string, key: string): boolean {
  return (PROTECTED_KEYS[list as KeyList] ?? []).includes(key);
}

/** Schluessel einer Auswahlliste in Eingaben (Pruefung gegen die Liste macht assertLookupKey). */
export const lookupKey = z.string().trim().min(1).max(50);

/** Der Schluessel muss ein aktiver Wert der Liste sein; undefined/null wird nicht geprueft (Feld nicht gesendet bzw. geleert). */
export async function assertLookupKey(c: PoolClient, list: KeyList, key: string | null | undefined, field: string = list): Promise<void> {
  if (key === undefined || key === null) return;
  const res = await c.query('SELECT 1 FROM lookup_value WHERE list_key = $1 AND key = $2 AND is_active', [list, key]);
  if (res.rowCount === 0) throw new BadRequestException(`${field}: "${key}" is not a valid value of the selection list.`);
}

/**
 * Aktive Werte einer Liste fuer den Import: Schluessel und Bezeichnung (ohne Gross-/Kleinschreibung) -> Schluessel.
 * Zusaetzliche Synonyme (z. B. deutsche Begriffe) koennen mitgegeben werden.
 */
export async function lookupResolver(c: PoolClient, list: KeyList, synonyms: Record<string, string[]> = {}): Promise<(raw: string) => string | undefined> {
  const res = await c.query<{ key: string; label: string }>('SELECT key, label FROM lookup_value WHERE list_key = $1 AND is_active', [list]);
  const map = new Map<string, string>();
  for (const r of res.rows) {
    map.set(r.label.trim().toLowerCase(), r.key);
    for (const s of synonyms[r.key] ?? []) map.set(s.toLowerCase(), r.key);
  }
  // Schluessel zuletzt, damit sie Vorrang haben
  for (const r of res.rows) map.set(r.key.toLowerCase(), r.key);
  return (raw: string) => map.get(raw.trim().toLowerCase());
}
