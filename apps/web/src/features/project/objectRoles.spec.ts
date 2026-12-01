import { describe, expect, it } from 'vitest';
import { eligibleForRole } from './objectRoles';

const m = (user_id: string, role_id: string, valid_from: string | null = null, valid_to: string | null = null) => ({ user_id, display_name: user_id.toUpperCase(), role_id, valid_from, valid_to });

describe('eligibleForRole', () => {
  it('nur Mitglieder mit genau dieser Rolle und heute gueltigem Zeitraum, jede Person einmal', () => {
    const members = [
      m('anna', 'FDO'),
      m('ben', 'BDO'),
      m('carl', 'FDO', '2027-01-01'),
      m('dora', 'FDO', null, '2026-01-31'),
      m('eva', 'FDO', '2026-01-01', '2026-12-31'),
      m('anna', 'FDO', '2026-06-01'),
    ];
    const r = eligibleForRole(members, 'FDO', '2026-12-01');
    expect(r.map((p) => p.id)).toEqual(['anna', 'eva']);
    expect(r.find((p) => p.id === 'eva')!.period).toBe('2026-01-01 – 2026-12-31');
  });
});
