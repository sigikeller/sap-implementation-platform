import { z } from 'zod';

/**
 * Standardmuster fuer fachliche Schluessel: 1-10 Zeichen, Grossbuchstaben, Ziffern, _ ; innen auch Leerzeichen und -.
 * Die Laenge legt das Muster fest; die Datenbank erlaubt hoechstens MAX_ID_LENGTH (20) Zeichen.
 */
export const DEFAULT_ID_PATTERN = '^(?=.{1,10}$)[A-Z0-9_](?:[A-Z0-9_ -]*[A-Z0-9_])?$';
/** Bisheriges Standardmuster (ohne Laenge); Migration 0015 stellt gespeicherte Werte um. */
export const LEGACY_ID_PATTERN = '^[A-Z0-9_](?:[A-Z0-9_ -]*[A-Z0-9_])?$';
/** Hinweis zum Standardmuster, erscheint in der Fehlermeldung */
export const DEFAULT_ID_HINT = 'max. 10 characters capital A-Z 0-9 _ -';
/** @deprecated gleiches Muster wie DEFAULT_ID_PATTERN */
export const DEFAULT_WAVE_ID_PATTERN = DEFAULT_ID_PATTERN;
/** Fachliche Schluessel mit Muster im Konfigurator; alle hoechstens MAX_ID_LENGTH Zeichen (Datenbank). */
export const ID_KINDS = ['wave_id', 'object_id', 'site_id', 'system_id', 'workstream_id', 'process_id', 'load_cycle_id', 'user_code', 'sid', 'deliverable_id'] as const;
/** Deliverable-IDs: wie das Standardmuster, innen zusaetzlich "/" (z. B. N/R = Not Required) */
export const DELIVERABLE_ID_PATTERN = '^(?=.{1,10}$)[A-Z0-9_](?:[A-Z0-9_ /-]*[A-Z0-9_])?$';
export const DELIVERABLE_ID_HINT = 'max. 10 characters capital A-Z 0-9 _ - /';
/** Standardmuster und -hinweis je Art (abweichend vom allgemeinen Standard nur deliverable_id) */
export function defaultIdPattern(kind: (typeof ID_KINDS)[number]): string {
  return kind === 'deliverable_id' ? DELIVERABLE_ID_PATTERN : DEFAULT_ID_PATTERN;
}
export function defaultIdHint(kind: (typeof ID_KINDS)[number]): string {
  return kind === 'deliverable_id' ? DELIVERABLE_ID_HINT : DEFAULT_ID_HINT;
}
export const MAX_ID_LENGTH = 20;

/** Leere Eingabe heisst "nicht gesetzt". */
const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

function isValidRegex(source: string): boolean {
  try {
    new RegExp(source);
    return true;
  } catch {
    return false;
  }
}

/** Logos nur als https-URL (keine javascript:-/data:-Adressen). Dateien selbst liegen nie in der Datenbank. */
const logoUrl = z.preprocess(
  emptyToNull,
  z
    .string()
    .trim()
    .max(500)
    .url()
    .refine((u) => u.startsWith('https://'), { message: 'Only https addresses are allowed.' })
    .nullable(),
);

const pattern = z.preprocess(
  emptyToNull,
  z
    .string()
    .max(200)
    .refine(isValidRegex, { message: 'Not a valid regular expression.' })
    .nullable(),
);

const optionalText = z.preprocess(emptyToNull, z.string().trim().max(100).nullable());
/** Hinweis je ID-Muster: Text der Fehlermeldung, z. B. "max. 10 characters capital A-Z 0-9 _ -" */
const hint = z.preprocess(emptyToNull, z.string().trim().max(200).nullable());

export const settingsSchema = z.object({
  branding: z.object({
    app_title: z.string().trim().min(1).max(60),
    customer_name: optionalText,
    company_logo_url: logoUrl,
    customer_logo_url: logoUrl,
  }),
  defaults: z.object({
    language: z.enum(['en', 'de']),
  }),
  id_patterns: z.object({
    wave_id: pattern,
    object_id: pattern,
    site_id: pattern,
    system_id: pattern,
    workstream_id: pattern,
    process_id: pattern,
    load_cycle_id: pattern,
    user_code: pattern,
    sid: pattern,
    deliverable_id: pattern,
  }),
  id_pattern_hints: z.object({
    wave_id: hint,
    object_id: hint,
    site_id: hint,
    system_id: hint,
    workstream_id: hint,
    process_id: hint,
    load_cycle_id: hint,
    user_code: hint,
    sid: hint,
    deliverable_id: hint,
  }),
});

export type Settings = z.infer<typeof settingsSchema>;
export type IdKind = keyof Settings['id_patterns'];
export const SETTING_GROUPS = ['branding', 'defaults', 'id_patterns', 'id_pattern_hints'] as const;

export const DEFAULT_SETTINGS: Settings = {
  branding: { app_title: 'SAP Project Platform', customer_name: null, company_logo_url: null, customer_logo_url: null },
  defaults: { language: 'en' },
  id_patterns: Object.fromEntries(ID_KINDS.map((k) => [k, defaultIdPattern(k)])) as Settings['id_patterns'],
  id_pattern_hints: Object.fromEntries(ID_KINDS.map((k) => [k, defaultIdHint(k)])) as Settings['id_pattern_hints'],
};

/** Gespeicherte Werte ueber die Standardwerte legen, Gruppe fuer Gruppe und Feld fuer Feld. */
export function mergeSettings(stored: Partial<Record<string, unknown>>): Settings {
  const pick = <K extends keyof Settings>(key: K): Settings[K] => ({
    ...DEFAULT_SETTINGS[key],
    ...((stored[key] as Partial<Settings[K]> | undefined) ?? {}),
  });
  const id_patterns = pick('id_patterns');
  // Ohne gespeicherten Hinweis: Standard-Hinweis nur zum Standardmuster (zu einem eigenen Muster passt er nicht)
  const storedHints = (stored.id_pattern_hints as Partial<Settings['id_pattern_hints']> | undefined) ?? {};
  const id_pattern_hints = Object.fromEntries(
    ID_KINDS.map((k) => [k, storedHints[k] !== undefined ? storedHints[k] : id_patterns[k] === defaultIdPattern(k) ? defaultIdHint(k) : null]),
  ) as Settings['id_pattern_hints'];
  return { branding: pick('branding'), defaults: pick('defaults'), id_patterns, id_pattern_hints };
}

/** Fehlermeldung zu einem Schluessel, der nicht dem Muster entspricht: Hinweis des Mandanten, sonst das Muster. */
export function idPatternMessage(field: string, value: string, pattern: string | null | undefined, hint: string | null | undefined): string {
  return `${field} "${value}" is invalid: ${hint || `must match ${pattern}`}`;
}

/** Kein Muster = keine zusaetzliche Pruefung. */
export function matchesPattern(patternSource: string | null | undefined, value: string): boolean {
  if (!patternSource) return true;
  return new RegExp(patternSource).test(value);
}
