import { z } from 'zod';

const MAX_STATE_BYTES = 50_000;

export const gridKeySchema = z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9_.:-]+$/, 'Ungültiger Listenname.');

/** Zustand der Liste (Spalten, Filter ...): Inhalt bestimmt die Oberflaeche, hier nur Form und Groesse. */
const stateSchema = z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length <= MAX_STATE_BYTES, { message: 'The layout variant is too large.' });

export const layoutSaveSchema = z.object({
  grid_key: gridKeySchema,
  name: z.string().trim().min(1).max(60),
  state: stateSchema,
  is_default: z.boolean().optional(),
});
export const layoutPatchSchema = z.object({ is_default: z.boolean() });

export type LayoutSave = z.infer<typeof layoutSaveSchema>;
