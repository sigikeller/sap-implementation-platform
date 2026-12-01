import { z } from 'zod';
import { LOOKUP_LISTS } from '../mapping/mapping.schemas';
import { KEY_LISTS } from './lookup-keys';

/**
 * Auswahllisten (lookup_value.list_key), die Mandanten-Administratoren im Konfigurator pflegen (Regel 5).
 * Nur diese Listen sind ueber die API les- und aenderbar; neue Listen entstehen nur mit neuem Code.
 */
export const CONFIGURABLE_LISTS = ['document_type', ...LOOKUP_LISTS, ...KEY_LISTS] as const;
export type ConfigurableList = (typeof CONFIGURABLE_LISTS)[number];

const label = z.string().trim().min(1, 'Der Text darf nicht leer sein.').max(200);
const sortOrder = z.coerce.number().int().min(0).max(100000);

export const lookupCreateSchema = z.object({
  list_key: z.enum(CONFIGURABLE_LISTS as unknown as [ConfigurableList, ...ConfigurableList[]]),
  /** Kurzschluessel, z. B. 'FS'; wird in Importen und Exporten verwendet und ist danach nicht aenderbar */
  key: z
    .string()
    .trim()
    .min(1, 'Der Schlüssel darf nicht leer sein.')
    .max(50)
    .regex(/^[^\t\r\n]+$/, 'Der Schlüssel darf keine Zeilenumbrüche oder Tabulatoren enthalten.'),
  label,
  sort_order: sortOrder.optional(),
});

export const lookupPatchSchema = z
  .object({ label: label.optional(), sort_order: sortOrder.optional(), is_active: z.boolean().optional() })
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Mindestens ein Feld angeben.');

export type LookupCreate = z.infer<typeof lookupCreateSchema>;
export type LookupPatch = z.infer<typeof lookupPatchSchema>;
