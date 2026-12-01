import { z } from 'zod';

/** Standardmuster fuer fachliche Schluessel: Grossbuchstaben, Ziffern, _ ; innen auch Leerzeichen und -. Laenge: hoechstens 10 Zeichen (Schema und Datenbank). */
export const DEFAULT_ID_PATTERN = '^[A-Z0-9_](?:[A-Z0-9_ -]*[A-Z0-9_])?$';
/** @deprecated gleiches Muster wie DEFAULT_ID_PATTERN */
export const DEFAULT_WAVE_ID_PATTERN = DEFAULT_ID_PATTERN;
/** Fachliche Schluessel mit Muster im Konfigurator; alle hoechstens MAX_ID_LENGTH Zeichen. */
export const ID_KINDS = ['wave_id', 'object_id', 'site_id', 'system_id', 'workstream_id', 'process_id', 'load_cycle_id'] as const;
export const MAX_ID_LENGTH = 10;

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
    .refine((u) => u.startsWith('https://'), { message: 'Nur https-Adressen sind erlaubt.' })
    .nullable(),
);

const pattern = z.preprocess(
  emptyToNull,
  z
    .string()
    .max(200)
    .refine(isValidRegex, { message: 'Kein gueltiger regulaerer Ausdruck.' })
    .nullable(),
);

const optionalText = z.preprocess(emptyToNull, z.string().trim().max(100).nullable());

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
  }),
});

export type Settings = z.infer<typeof settingsSchema>;
export type IdKind = keyof Settings['id_patterns'];
export const SETTING_GROUPS = ['branding', 'defaults', 'id_patterns'] as const;

export const DEFAULT_SETTINGS: Settings = {
  branding: { app_title: 'SAP Project Platform', customer_name: null, company_logo_url: null, customer_logo_url: null },
  defaults: { language: 'en' },
  id_patterns: Object.fromEntries(ID_KINDS.map((k) => [k, DEFAULT_ID_PATTERN])) as Settings['id_patterns'],
};

/** Gespeicherte Werte ueber die Standardwerte legen, Gruppe fuer Gruppe und Feld fuer Feld. */
export function mergeSettings(stored: Partial<Record<string, unknown>>): Settings {
  const pick = <K extends keyof Settings>(key: K): Settings[K] => ({
    ...DEFAULT_SETTINGS[key],
    ...((stored[key] as Partial<Settings[K]> | undefined) ?? {}),
  });
  return { branding: pick('branding'), defaults: pick('defaults'), id_patterns: pick('id_patterns') };
}

/** Kein Muster = keine zusaetzliche Pruefung. */
export function matchesPattern(patternSource: string | null | undefined, value: string): boolean {
  if (!patternSource) return true;
  return new RegExp(patternSource).test(value);
}
