import { z } from 'zod';

/** Hoechstlaenge des Notizfelds note (Langtext) */
export const MAX_NOTE_LENGTH = 10000;

/** Notizfeld (Langtext): getrimmt, leer = null (leert das Feld), nicht gesendet = unveraendert. */
export const noteField = z
  .string()
  .trim()
  .max(MAX_NOTE_LENGTH)
  .transform((v) => (v === '' ? null : v))
  .nullish();
