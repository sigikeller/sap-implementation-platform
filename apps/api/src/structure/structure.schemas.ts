import { z } from 'zod';
import { lookupKey } from '../lookups/lookup-keys';
import { noteField } from '../common/note';
import { MAX_ID_LENGTH } from '../settings/settings.schemas';

const uuid = z.string().uuid();
const optText = z.string().trim().max(2000).nullish();
/** Fachlicher Schluessel: hoechstens 20 Zeichen (Datenbank); Laenge und Form prueft das Muster des Mandanten im Dienst. */
const businessId = z.string().trim().min(1).max(MAX_ID_LENGTH);
const optDate = z.string().date().nullish();

export const waveSchema = z.object({
  wave_id: businessId,
  sequence_no: z.coerce.number().int().min(1).max(999),
  name: z.string().trim().min(1).max(200),
  scope_description: optText,
  planned_golive: z.string().date().nullish(),
  actual_golive: z.string().date().nullish(),
});

export const objectSchema = z.object({
  object_id: businessId,
  object_name: z.string().trim().min(1).max(200),
  object_description: optText,
  /** Auswahlliste migration_approach */
  approach: lookupKey.nullish(),
  /** Auswahlliste complexity (V, H, M, L) */
  complexity: lookupKey.nullish(),
  /** Verweise innerhalb des Projekts (UUID); der Dienst prueft, dass sie aktiv sind */
  workstream_id: uuid.nullish(),
  process_id: uuid.nullish(),
  source_system_id: uuid.nullish(),
  target_system_id: uuid.nullish(),
  note: noteField,
});

/** Personen einer Rolle am Migrationsobjekt (Benutzer, die Projektmitglied sind); ersetzt die bisherige Zuordnung. */
export const objectRoleSchema = z.object({ user_ids: z.array(uuid).max(50) });

export const siteSchema = z.object({
  site_id: businessId,
  site_name: z.string().trim().min(1).max(200),
  country_code: z
    .string()
    .trim()
    .length(2)
    .transform((v) => v.toUpperCase()),
  unit_level: lookupKey.default('site'),
  note: noteField,
});

export const systemSchema = z.object({
  system_id: businessId,
  system_name: z.string().trim().min(1).max(200),
  system_type: lookupKey,
});

/**
 * Client (SAP-Mandant): dreistellig 000-999. Ein- und zweistellige Eingaben werden mit Nullen aufgefuellt
 * (Excel entfernt fuehrende Nullen, z. B. 60 -> 060).
 */
export const clientField = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .pipe(z.string().regex(/^[0-9]{1,3}$/, 'Client must be a number from 000 to 999.'))
  .transform((v) => v.padStart(3, '0'));

/** System Detail: SID + Client unter einem System (Kopf); Tier = Auswahlliste system_tier */
export const systemDetailSchema = z.object({
  system_ref_id: uuid,
  sid: businessId,
  client: clientField,
  tier: lookupKey.nullish(),
  description: optText,
  note: noteField,
});

/** Standard-Scope-Werte (Auswahlliste scope_value; weitere Werte pflegt der Konfigurator). */
export const SCOPE_VALUES = ['yes', 'no', 'tbd'] as const;

export const scopeCreateSchema = z.object({
  wave_id: uuid,
  migration_object_id: uuid,
  site_ref_id: uuid,
  source_system_id: uuid,
  scope: lookupKey.default('tbd'),
  volume: z.coerce.number().int().min(0).nullish(),
  note: noteField,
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
    message: `At most ${MAX_GENERATED_ROWS} combinations at a time.`,
  });

export const scopePatchSchema = z
  .object({
    scope: lookupKey.optional(),
    volume: z.coerce.number().int().min(0).nullable().optional(),
    note: noteField,
  })
  .refine((v) => v.scope !== undefined || v.volume !== undefined || v.note !== undefined, { message: 'Specify scope, volume or note.' });

/** Aenderung: nur die gesendeten Felder werden gesetzt (null leert optionale Felder). */
const atLeastOne = (v: object) => Object.values(v).some((x) => x !== undefined);
const atLeastOneMsg = { message: 'Specify at least one field.' };
export const wavePatchSchema = waveSchema.extend({ status_key: lookupKey }).partial().refine(atLeastOne, atLeastOneMsg);
export const objectPatchSchema = objectSchema.extend({ status_key: lookupKey }).partial().refine(atLeastOne, atLeastOneMsg);
export const sitePatchSchema = siteSchema.partial().refine(atLeastOne, atLeastOneMsg);
export const systemPatchSchema = systemSchema.partial().refine(atLeastOne, atLeastOneMsg);
export const systemDetailPatchSchema = systemDetailSchema.partial().refine(atLeastOne, atLeastOneMsg);

// ---- Workstreams, Prozesse, Load Cycles (Migration 0012) ----

export const workstreamSchema = z.object({
  workstream_id: businessId,
  workstream_name: z.string().trim().min(1).max(200),
  /** Owner: Benutzer, der Projektmitglied ist (prueft der Dienst) */
  owner_user_id: z.string().uuid().nullish(),
});
export const workstreamPatchSchema = workstreamSchema.partial().refine(atLeastOne, atLeastOneMsg);
export const workstreamMemberSchema = z.object({ project_member_id: uuid });

export const processSchema = z.object({
  process_id: businessId,
  process_name: z.string().trim().min(1).max(200),
});
export const processPatchSchema = processSchema.partial().refine(atLeastOne, atLeastOneMsg);

/** Standardprozesse neuer Projekte (wie seed_default_processes in Migration 0012). */
export const DEFAULT_PROCESSES: readonly { process_id: string; process_name: string }[] = [
  { process_id: 'RTR', process_name: 'Record To Report' },
  { process_id: 'PTP', process_name: 'Procure To Pay' },
  { process_id: 'MFE', process_name: 'Manufacturing Execution' },
  { process_id: 'MTR', process_name: 'Maintain To Retire' },
  { process_id: 'OTC', process_name: 'Order To Cash' },
  { process_id: 'IBP', process_name: 'Demand Planning' },
  { process_id: 'MFP', process_name: 'Manufacturing Planning' },
  { process_id: 'HTR', process_name: 'Hire To Retire' },
];

const loadCycleFields = {
  load_cycle_id: businessId,
  name: z.string().trim().min(1).max(200),
  description: optText,
  sort_order: z.coerce.number().int().min(0).max(9999).nullish(),
  goal: optText,
  /** Auswahlliste load_cycle_type (Mock 1 ... Produktion) */
  cycle_type: lookupKey.nullish(),
  planned_start: optDate,
  planned_end: optDate,
};
const datesInOrder = (v: { planned_start?: string | null; planned_end?: string | null }) => !v.planned_start || !v.planned_end || v.planned_end >= v.planned_start;
const datesMsg = { message: 'planned_end must not be before planned_start.' };
export const loadCycleSchema = z.object(loadCycleFields).refine(datesInOrder, datesMsg);
export const loadCyclePatchSchema = z
  .object({ ...loadCycleFields, status_key: lookupKey })
  .partial()
  .refine(atLeastOne, atLeastOneMsg)
  .refine(datesInOrder, datesMsg);

// ---- Project Deliverables (Migration 0019) ----

export const deliverableSchema = z.object({
  deliverable_id: businessId,
  name: z.string().trim().min(1).max(200),
  description: optText,
  /** Auswahllisten deliverable_area, deliverable_document_type, store_location, deliverable_formality */
  area: lookupKey.nullish(),
  document_type: lookupKey.nullish(),
  store_location: lookupKey.nullish(),
  formality: lookupKey.nullish(),
  /** Parent: Deliverable desselben Projekts (auch das eigene = Kopf einer Gruppe); der Dienst prueft es */
  parent_ref_id: uuid.nullish(),
  /** Vorlage: Name oder Link */
  template: z.string().trim().max(1000).nullish(),
  note: noteField,
});
export const deliverablePatchSchema = deliverableSchema.partial().refine(atLeastOne, atLeastOneMsg);
export type DeliverableInput = z.infer<typeof deliverableSchema>;
export type DeliverablePatch = z.infer<typeof deliverablePatchSchema>;

export type WorkstreamInput = z.infer<typeof workstreamSchema>;
export type WorkstreamPatch = z.infer<typeof workstreamPatchSchema>;
export type ProcessInput = z.infer<typeof processSchema>;
export type ProcessPatch = z.infer<typeof processPatchSchema>;
export type LoadCycleInput = z.infer<typeof loadCycleSchema>;
export type LoadCyclePatch = z.infer<typeof loadCyclePatchSchema>;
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
export type SystemDetailInput = z.infer<typeof systemDetailSchema>;
export type SystemDetailPatch = z.infer<typeof systemDetailPatchSchema>;
