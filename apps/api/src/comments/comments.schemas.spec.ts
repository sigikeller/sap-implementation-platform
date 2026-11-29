import { describe, expect, it } from 'vitest';
import { COMMENT_ENTITIES, commentCountsSchema, commentCreateSchema, commentListSchema, MAX_COMMENT_LENGTH } from './comments.schemas';

const id = '01900000-0000-7000-8000-000000000031';

describe('comments.schemas', () => {
  it('legt einen Kommentar an: Text wird getrimmt, Sichtbarkeit ist standardmaessig intern', () => {
    const v = commentCreateSchema.parse({ entity_type: 'wave', entity_id: id, body: '  Hallo  ' });
    expect(v.body).toBe('Hallo');
    expect(v.visibility).toBe('internal');
  });
  it('lehnt leere und zu lange Texte ab', () => {
    expect(commentCreateSchema.safeParse({ entity_type: 'wave', entity_id: id, body: '   ' }).success).toBe(false);
    expect(commentCreateSchema.safeParse({ entity_type: 'wave', entity_id: id, body: 'x'.repeat(MAX_COMMENT_LENGTH + 1) }).success).toBe(false);
  });
  it('akzeptiert nur bekannte Datensatzarten und Sichtbarkeiten', () => {
    expect(commentListSchema.safeParse({ entity_type: 'app_user', entity_id: id }).success).toBe(false);
    expect(commentCountsSchema.safeParse({ entity_type: 'migration_scope' }).success).toBe(true);
    expect(commentCreateSchema.safeParse({ entity_type: 'site', entity_id: id, body: 'x', visibility: 'public' }).success).toBe(false);
    expect(commentListSchema.safeParse({ entity_type: 'site', entity_id: 'keine-uuid' }).success).toBe(false);
  });
  it('jede Art hat ein Leserecht', () => {
    for (const e of Object.values(COMMENT_ENTITIES)) expect(e.read.endsWith('.read')).toBe(true);
  });
});
