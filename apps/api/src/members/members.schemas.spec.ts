import { describe, expect, it } from 'vitest';
import { memberCreateSchema, memberPatchSchema } from './members.schemas';

const id = '01900000-0000-7000-8000-000000000031';

describe('members.schemas', () => {
  it('nimmt Benutzer, Rolle und optionalen Zeitraum an', () => {
    expect(memberCreateSchema.safeParse({ user_id: id, role_id: id }).success).toBe(true);
    expect(memberCreateSchema.safeParse({ user_id: id, role_id: id, valid_from: '2027-01-01', valid_to: '2027-12-31' }).success).toBe(true);
  });
  it('lehnt umgekehrten Zeitraum und falsche IDs ab', () => {
    expect(memberCreateSchema.safeParse({ user_id: id, role_id: id, valid_from: '2027-06-01', valid_to: '2027-01-01' }).success).toBe(false);
    expect(memberCreateSchema.safeParse({ user_id: 'x', role_id: id }).success).toBe(false);
  });
  it('Aenderung braucht mindestens ein Feld', () => {
    expect(memberPatchSchema.safeParse({}).success).toBe(false);
    expect(memberPatchSchema.safeParse({ valid_to: null }).success).toBe(true);
  });
});
