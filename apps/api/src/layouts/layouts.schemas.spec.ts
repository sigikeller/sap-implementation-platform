import { describe, expect, it } from 'vitest';
import { gridKeySchema, layoutPatchSchema, layoutSaveSchema } from './layouts.schemas';

describe('layout schemas', () => {
  it('akzeptiert eine gueltige Variante', () => {
    const r = layoutSaveSchema.parse({ grid_key: 'mapping-lines', name: ' Meine Ansicht ', state: { columns: [] } });
    expect(r.name).toBe('Meine Ansicht');
  });
  it('lehnt ungueltige Listennamen, leere Namen und zu grosse Zustaende ab', () => {
    expect(gridKeySchema.safeParse('a b').success).toBe(false);
    expect(gridKeySchema.safeParse('').success).toBe(false);
    expect(layoutSaveSchema.safeParse({ grid_key: 'x', name: '', state: {} }).success).toBe(false);
    expect(layoutSaveSchema.safeParse({ grid_key: 'x', name: 'n', state: { big: 'x'.repeat(60000) } }).success).toBe(false);
    expect(layoutSaveSchema.safeParse({ grid_key: 'x', name: 'n', state: 'kein objekt' }).success).toBe(false);
  });
  it('Standard-Patch braucht einen Wahrheitswert', () => {
    expect(layoutPatchSchema.safeParse({}).success).toBe(false);
    expect(layoutPatchSchema.safeParse({ is_default: true }).success).toBe(true);
  });
});
