import { z } from 'zod';

const date = z.string().date().nullish();

export const memberCreateSchema = z
  .object({ user_id: z.string().uuid(), role_id: z.string().uuid(), valid_from: date, valid_to: date })
  .refine((v) => !v.valid_from || !v.valid_to || v.valid_to >= v.valid_from, { message: 'valid_to darf nicht vor valid_from liegen.' });

export const memberPatchSchema = z
  .object({ role_id: z.string().uuid().optional(), valid_from: date, valid_to: date })
  .refine((v) => v.role_id !== undefined || v.valid_from !== undefined || v.valid_to !== undefined, { message: 'Mindestens ein Feld angeben.' })
  .refine((v) => !v.valid_from || !v.valid_to || v.valid_to >= v.valid_from, { message: 'valid_to darf nicht vor valid_from liegen.' });

export type MemberCreate = z.infer<typeof memberCreateSchema>;
export type MemberPatch = z.infer<typeof memberPatchSchema>;
