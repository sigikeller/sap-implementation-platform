import { z } from 'zod';
import { noteField } from '../common/note';

const date = z.string().date().nullish();

export const memberCreateSchema = z
  .object({ user_id: z.string().uuid(), role_id: z.string().uuid(), valid_from: date, valid_to: date, note: noteField })
  .refine((v) => !v.valid_from || !v.valid_to || v.valid_to >= v.valid_from, { message: 'valid_to must not be before valid_from.' });

export const memberPatchSchema = z
  .object({ role_id: z.string().uuid().optional(), valid_from: date, valid_to: date, note: noteField })
  .refine((v) => v.role_id !== undefined || v.valid_from !== undefined || v.valid_to !== undefined || v.note !== undefined, { message: 'Specify at least one field.' })
  .refine((v) => !v.valid_from || !v.valid_to || v.valid_to >= v.valid_from, { message: 'valid_to must not be before valid_from.' });

export type MemberCreate = z.infer<typeof memberCreateSchema>;
export type MemberPatch = z.infer<typeof memberPatchSchema>;
