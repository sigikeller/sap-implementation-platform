import { z } from 'zod';

const uuid = z.string().uuid();
const optText = z.string().trim().max(2000).nullish();

export const waveSchema = z.object({
  wave_id: z.string().trim().min(1).max(20),
  sequence_no: z.coerce.number().int().min(1).max(999),
  name: z.string().trim().min(1).max(200),
  scope_description: optText,
  planned_golive: z.string().date().nullish(),
  actual_golive: z.string().date().nullish(),
});

export const objectSchema = z.object({
  object_id: z.string().trim().min(1).max(10),
  object_name: z.string().trim().min(1).max(200),
  object_description: optText,
});

export const siteSchema = z.object({
  site_id: z.string().trim().min(1).max(10),
  site_name: z.string().trim().min(1).max(200),
  country_code: z
    .string()
    .trim()
    .length(2)
    .transform((v) => v.toUpperCase()),
  unit_level: z.enum(['country', 'site']).default('site'),
});

export const systemSchema = z.object({
  system_id: z.string().trim().min(1).max(10),
  system_name: z.string().trim().min(1).max(200),
  system_type: z.enum(['source', 'target', 'staging', 'other']),
});

export const SCOPE_VALUES = ['yes', 'no', 'tbd'] as const;

export const scopeCreateSchema = z.object({
  wave_id: uuid,
  migration_object_id: uuid,
  site_ref_id: uuid,
  source_system_id: uuid,
  scope: z.enum(SCOPE_VALUES).default('tbd'),
  volume: z.coerce.number().int().min(0).nullish(),
});

/** Legt alle Kombinationen Objekt x Standort x Quellsystem fuer eine Welle an (Scope = tbd). */
export const MAX_GENERATED_ROWS = 5000;
export const scopeGenerateSchema = z
  .object({
    wave_id: uuid,
    migration_object_ids: z.array(uuid).min(1),
    site_ref_ids: z.array(uuid).min(1),
    source_system_ids: z.array(uuid).min(1),
  })
  .refine((v) => v.migration_object_ids.length * v.site_ref_ids.length * v.source_system_ids.length <= MAX_GENERATED_ROWS, {
    message: `Hoechstens ${MAX_GENERATED_ROWS} Kombinationen auf einmal.`,
  });

export const scopePatchSchema = z
  .object({
    scope: z.enum(SCOPE_VALUES).optional(),
    volume: z.coerce.number().int().min(0).nullable().optional(),
  })
  .refine((v) => v.scope !== undefined || v.volume !== undefined, { message: 'scope oder volume angeben.' });

/** Aenderung: nur die gesendeten Felder werden gesetzt (null leert optionale Felder). */
const atLeastOne = (v: object) => Object.values(v).some((x) => x !== undefined);
const atLeastOneMsg = { message: 'Mindestens ein Feld angeben.' };
export const wavePatchSchema = waveSchema.partial().refine(atLeastOne, atLeastOneMsg);
export const objectPatchSchema = objectSchema.partial().refine(atLeastOne, atLeastOneMsg);
export const sitePatchSchema = siteSchema.partial().refine(atLeastOne, atLeastOneMsg);
export const systemPatchSchema = systemSchema.partial().refine(atLeastOne, atLeastOneMsg);

export type WaveInput = z.infer<typeof waveSchema>;
export type ObjectInput = z.infer<typeof objectSchema>;
export type SiteInput = z.infer<typeof siteSchema>;
export type SystemInput = z.infer<typeof systemSchema>;
export type ScopeCreateInput = z.infer<typeof scopeCreateSchema>;
export type ScopeGenerateInput = z.infer<typeof scopeGenerateSchema>;
export type ScopePatchInput = z.infer<typeof scopePatchSchema>;
export type WavePatch = z.infer<typeof wavePatchSchema>;
export type ObjectPatch = z.infer<typeof objectPatchSchema>;
export type SitePatch = z.infer<typeof sitePatchSchema>;
export type SystemPatch = z.infer<typeof systemPatchSchema>;
