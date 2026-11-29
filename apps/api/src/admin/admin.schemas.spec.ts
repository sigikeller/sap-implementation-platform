import { describe, expect, it } from 'vitest';
import { orgCreateSchema, userCreateSchema, userPatchSchema } from './admin.schemas';

const org = '0198f2c0-0000-7000-8000-000000000001';

describe('admin schemas', () => {
  it('normalisiert die E-Mail-Adresse', () => {
    const r = userCreateSchema.parse({ display_name: ' Eva ', email: ' Eva@Example.COM ', organisation_id: org });
    expect(r.email).toBe('eva@example.com');
    expect(r.display_name).toBe('Eva');
    expect(r.is_tenant_admin).toBe(false);
  });
  it('lehnt ungueltige E-Mail und leeren Namen ab', () => {
    expect(userCreateSchema.safeParse({ display_name: '', email: 'x', organisation_id: org }).success).toBe(false);
  });
  it('verlangt mindestens ein Feld beim Aendern', () => {
    expect(userPatchSchema.safeParse({}).success).toBe(false);
    expect(userPatchSchema.safeParse({ status: 'inactive' }).success).toBe(true);
    expect(userPatchSchema.safeParse({ status: 'gone' }).success).toBe(false);
  });
  it('kennt nur bekannte Organisationstypen', () => {
    expect(orgCreateSchema.safeParse({ name: 'X', org_type: 'customer' }).success).toBe(true);
    expect(orgCreateSchema.safeParse({ name: 'X', org_type: 'alien' }).success).toBe(false);
  });
});
