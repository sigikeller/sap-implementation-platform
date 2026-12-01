import type { Member } from '../../lib/api';

/**
 * Projektmitglieder, die einer Rolle am Objekt zugeordnet werden koennen: Mitgliedschaft mit genau dieser Rolle,
 * heute gueltig (valid_from/valid_to leer = offen). Jede Person einmal, mit Zeitraum als Hinweis.
 */
export function eligibleForRole(members: Pick<Member, 'user_id' | 'display_name' | 'role_id' | 'valid_from' | 'valid_to'>[], roleId: string, today: string) {
  const out = new Map<string, { id: string; name: string; period: string }>();
  for (const m of members) {
    if (m.role_id !== roleId) continue;
    if (m.valid_from && m.valid_from > today) continue;
    if (m.valid_to && m.valid_to < today) continue;
    const period = m.valid_from || m.valid_to ? `${m.valid_from ?? '…'} – ${m.valid_to ?? '…'}` : '';
    if (!out.has(m.user_id)) out.set(m.user_id, { id: m.user_id, name: m.display_name, period });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
