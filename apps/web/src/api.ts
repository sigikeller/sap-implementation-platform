// Dev-Login: Mandant und Benutzer kommen aus der Konfiguration (Standardwerte = Dev-Seed).
// Wird durch OIDC (Authorization: Bearer ...) ersetzt, sobald die Anmeldung umgesetzt ist.
const DEV_TENANT = import.meta.env.VITE_DEV_TENANT_ID ?? '01900000-0000-7000-8000-000000000001';
const DEV_USER = import.meta.env.VITE_DEV_USER_ID ?? '01900000-0000-7000-8000-000000000003';

export const LANDSCAPE_TYPES = ['greenfield', 'brownfield', 'bluefield', 'hybrid', 'rise'] as const;
export type LandscapeType = (typeof LANDSCAPE_TYPES)[number];

export interface Project {
  id: string;
  code: string;
  name: string;
  landscape_type: LandscapeType;
  status_key: string;
  start_date: string | null;
  end_date: string | null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-tenant-id': DEV_TENANT,
      'x-user-id': DEV_USER,
      ...init?.headers,
    },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string | string[] };
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new Error(message ?? `Fehler ${res.status}`);
  }
  return (await res.json()) as T;
}

export const api = {
  listProjects: () => request<Project[]>('/api/projects'),
  createProject: (input: { code: string; name: string; landscape_type: LandscapeType }) =>
    request<Project>('/api/projects', { method: 'POST', body: JSON.stringify(input) }),
};
