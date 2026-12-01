import { z } from 'zod';
import { noteField } from '../common/note';
import { COMMENT_ENTITY_TYPES } from '../comments/comments.schemas';

/** Dokument-Links haengen an denselben Datensatzarten wie Kommentare (entity_type = Tabellenname, Regel 6). */
const entityType = z.enum(COMMENT_ENTITY_TYPES);

export const MAX_URL_LENGTH = 2000;

/** Nur http(s)-Verweise (z. B. SharePoint); javascript:, data: usw. werden abgelehnt. */
const url = z
  .string()
  .trim()
  .max(MAX_URL_LENGTH)
  .url('Please enter a valid address (URL).')
  .refine((v) => /^https?:\/\//i.test(v), 'Only http:// or https:// addresses are allowed.');

const title = z.string().trim().min(1, 'The title must not be empty.').max(300);
/** Version als Freitext, z. B. '1.2', 'v3', 'Final'; leer = keine Angabe */
const version = z
  .string()
  .trim()
  .max(50)
  .transform((v) => (v === '' ? null : v))
  .nullish();
const visibility = z.enum(['internal', 'all_members']);

export const documentListSchema = z.object({ entity_type: entityType, entity_id: z.string().uuid() });
export const documentCountsSchema = z.object({ entity_type: entityType });

export const documentCreateSchema = z.object({
  entity_type: entityType,
  entity_id: z.string().uuid(),
  title,
  url,
  document_type_id: z.string().uuid().nullish(),
  version,
  visibility: visibility.default('internal'),
  /** Notiz am Link (Langtext) */
  note: noteField,
});

export const documentPatchSchema = z
  .object({
    title: title.optional(),
    url: url.optional(),
    document_type_id: z.string().uuid().nullish(),
    version,
    visibility: visibility.optional(),
    note: noteField,
  })
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Specify at least one field.');

export type DocumentCreate = z.infer<typeof documentCreateSchema>;
export type DocumentPatch = z.infer<typeof documentPatchSchema>;
