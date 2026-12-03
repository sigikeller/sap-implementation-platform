import { describe, expect, it } from 'vitest';
import { orgCreateSchema, roleCreateSchema, rolePatchSchema, userCreateSchema, userPatchSchema } from './admin.schemas';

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
  it('Organisationstyp: Schluessel der Auswahlliste org_type (Pruefung gegen die Liste im Dienst)', () => {
    expect(orgCreateSchema.safeParse({ name: 'X', org_type: 'customer' }).success).toBe(true);
    expect(orgCreateSchema.safeParse({ name: 'X', org_type: '' }).success).toBe(false);
  });
});

describe('role schemas', () => {
  it('prueft den Rollenschluessel', () => {
    expect(roleCreateSchema.parse({ key: 'data_owner', name: 'Data Owner' }).key).toBe('DATA_OWNER');
    expect(roleCreateSchema.parse({ key: 'FDO', name: 'FDO' }).key).toBe('FDO');
    expect(roleCreateSchema.safeParse({ key: 'Data Owner', name: 'x' }).success).toBe(false);
    expect(roleCreateSchema.safeParse({ key: '1abc', name: 'x' }).success).toBe(false);
  });
  it('akzeptiert nur Rechte der Form bereich.aktion', () => {
    expect(rolePatchSchema.safeParse({ permissions: ['scope.read', 'scope.write'] }).success).toBe(true);
    expect(rolePatchSchema.safeParse({ permissions: ['DROP TABLE'] }).success).toBe(false);
    expect(rolePatchSchema.safeParse({}).success).toBe(false);
  });
});

describe('user extra fields', () => {
  const base = { display_name: 'Eva', email: 'eva@example.com', organisation_id: org };
  it('nimmt Nickname, E-Mail 2 und User-ID an und normalisiert sie', () => {
    const r = userCreateSchema.parse({ ...base, nickname: ' Evi ', email_2: ' Eva.Private@Example.COM ', user_code: ' emu1 ' });
    expect(r.nickname).toBe('Evi');
    expect(r.email_2).toBe('eva.private@example.com');
    expect(r.user_code).toBe('EMU1');
  });
  it('leere Eingabe heisst nicht gesetzt (null), fehlende Felder bleiben weg', () => {
    const r = userPatchSchema.parse({ nickname: '', email_2: ' ', user_code: '' });
    expect(r).toEqual({ nickname: null, email_2: null, user_code: null });
    expect(userCreateSchema.parse(base)).not.toHaveProperty('user_code');
  });
  it('lehnt ungueltige E-Mail 2 und zu lange Werte ab', () => {
    expect(userPatchSchema.safeParse({ email_2: 'keine-mail' }).success).toBe(false);
    expect(userPatchSchema.safeParse({ user_code: 'X'.repeat(21) }).success).toBe(false);
    expect(userPatchSchema.safeParse({ nickname: 'x'.repeat(101) }).success).toBe(false);
  });
});
