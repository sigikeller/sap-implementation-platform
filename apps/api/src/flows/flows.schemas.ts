import { z } from 'zod';
import { noteField } from '../common/note';
import { lookupKey } from '../lookups/lookup-keys';

const uuid = z.string().uuid();
/** Optionaler Text: getrimmt, leer = null, nicht gesendet = unveraendert */
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullish();
const name = z.string().trim().min(1, 'The name must not be empty.').max(300);
const atLeastOne = (v: object) => Object.values(v).some((x) => x !== undefined);
const atLeastOneMsg = { message: 'Specify at least one field.' };

/** Schluessel eines Schritts (z. B. EXTR): wie fachliche Schluessel in Grossbuchstaben, hoechstens 20 Zeichen */
export const stepKey = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9_](?:[A-Z0-9_ -]{0,18}[A-Z0-9_])?$/, 'Step key: max. 20 characters capital A-Z 0-9 _ -'));

export const flowCreateSchema = z.object({
  /** Schluessel der Auswahlliste migration_approach */
  approach: lookupKey,
  name: name.optional(),
  description: optText(2000),
  /** nur im Projekt: Schritte und Tasks aus der Vorlage des Mandanten uebernehmen (Standard) */
  from_template: z.boolean().default(true),
});
export const flowPatchSchema = z.object({ name: name.optional(), description: optText(2000) }).refine(atLeastOne, atLeastOneMsg);

export const stepCreateSchema = z.object({ step_key: stepKey, name, sort_order: z.coerce.number().int().min(0).max(9999).optional() });
export const stepPatchSchema = z
  .object({ step_key: stepKey.optional(), name: name.optional(), sort_order: z.coerce.number().int().min(0).max(9999).optional() })
  .refine(atLeastOne, atLeastOneMsg);

const taskFields = {
  flow_step_id: uuid,
  /** laufende Nummer (Sequence); ohne Angabe die naechste freie */
  task_no: z.coerce.number().int().min(1).max(9999).optional(),
  name,
  description: optText(4000),
  /** Team = Projektrolle */
  role_id: uuid.nullish(),
  /** Schluessel der Auswahlliste task_classification (M, O, C) */
  classification: lookupKey.nullish(),
  tool: optText(200),
  /** Vorgaenger (Verbindungen im Process Flow); ersetzt die bisherigen */
  predecessor_ids: z.array(uuid).max(50).optional(),
};
export const taskCreateSchema = z.object(taskFields);
export const taskPatchSchema = z
  .object({ ...taskFields, flow_step_id: uuid.optional(), name: name.optional(), is_active: z.boolean().optional() })
  .refine(atLeastOne, atLeastOneMsg);

/** Status eines Tasks je Load Cycle und Migrationsobjekt (Zeile wird bei der ersten Erfassung angelegt) */
export const executionSchema = z
  .object({
    load_cycle_id: uuid,
    migration_object_id: uuid,
    flow_task_id: uuid,
    /** Schluessel der Auswahlliste task_status */
    status_key: lookupKey.optional(),
    planned_date: z.string().date().nullish(),
    actual_date: z.string().date().nullish(),
    note: noteField,
  })
  .refine((v) => v.status_key !== undefined || v.planned_date !== undefined || v.actual_date !== undefined || v.note !== undefined, atLeastOneMsg);

export const runQuerySchema = z.object({ load_cycle_id: uuid, migration_object_id: uuid });
export const summaryQuerySchema = z.object({ load_cycle_id: uuid });

export type FlowCreate = z.infer<typeof flowCreateSchema>;
export type FlowPatch = z.infer<typeof flowPatchSchema>;
export type StepCreate = z.infer<typeof stepCreateSchema>;
export type StepPatch = z.infer<typeof stepPatchSchema>;
export type TaskCreate = z.infer<typeof taskCreateSchema>;
export type TaskPatch = z.infer<typeof taskPatchSchema>;
export type ExecutionInput = z.infer<typeof executionSchema>;
