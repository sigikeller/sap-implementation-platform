import { z } from 'zod';
import { lookupKey } from '../lookups/lookup-keys';

const email = z.string().trim().toLowerCase().email().max(254);
const name = z.string().trim().min(1).max(200);

/** Organisationstyp: Schluessel der Auswahlliste org_type (Konfigurator); 'owner' = interne Organisation. */

export const userCreateSchema = z.object({
  display_name: name,
  email,
  organisation_id: z.string().uuid(),
  is_guest: z.boolean().default(false),
  is_tenant_admin: z.boolean().default(false),
});

export const userPatchSchema = z
  .object({
    display_name: name.optional(),
    email: email.optional(),
    organisation_id: z.string().uuid().optional(),
    is_guest: z.boolean().optional(),
    is_tenant_admin: z.boolean().optional(),
    status: z.enum(['active', 'inactive']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Mindestens ein Feld angeben.' });

export const orgCreateSchema = z.object({ name, org_type: lookupKey });
export const orgPatchSchema = z
  .object({ name: name.optional(), org_type: lookupKey.optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'Mindestens ein Feld angeben.' });

/** Rollenschluessel immer in Grossbuchstaben (Eingabe wird umgewandelt), z. B. FDO, PROJECT_MANAGER */
const roleKey = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/, 'Schluessel: Grossbuchstaben, Ziffern, _ (2-40 Zeichen, beginnt mit Buchstabe).'));
const permissionKeys = z.array(z.string().regex(/^[a-z_]+\.[a-z_]+$/)).max(200);

export const roleCreateSchema = z.object({
  key: roleKey,
  name,
  description: z.string().trim().max(500).nullish(),
  external_allowed: z.boolean().default(false),
  permissions: permissionKeys.default([]),
});
export const rolePatchSchema = z
  .object({
    name: name.optional(),
    description: z.string().trim().max(500).nullable().optional(),
    external_allowed: z.boolean().optional(),
    /** Rolle als Spalte in der Liste der Migrationsobjekte */
    object_column: z.boolean().optional(),
    permissions: permissionKeys.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Mindestens ein Feld angeben.' });

export type RoleCreate = z.infer<typeof roleCreateSchema>;
export type RolePatch = z.infer<typeof rolePatchSchema>;
export type UserCreate = z.infer<typeof userCreateSchema>;
export type UserPatch = z.infer<typeof userPatchSchema>;
export type OrgCreate = z.infer<typeof orgCreateSchema>;
export type OrgPatch = z.infer<typeof orgPatchSchema>;
