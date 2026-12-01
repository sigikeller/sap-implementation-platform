// Dev-Login: Mandant und Benutzer kommen aus der Konfiguration (Standardwerte = Dev-Seed).
// Wird durch OIDC (Authorization: Bearer ...) ersetzt, sobald die Anmeldung umgesetzt ist.
const DEV_TENANT = import.meta.env.VITE_DEV_TENANT_ID ?? '01900000-0000-7000-8000-000000000001';
const DEFAULT_DEV_USER = import.meta.env.VITE_DEV_USER_ID ?? '01900000-0000-7000-8000-000000000003';
const DEV_USER_KEY = 'dev.userId';

/** Dev-Benutzer: Auswahl des Benutzerumschalters (localStorage), sonst der Standard aus der Konfiguration. */
export function currentDevUser(): string {
  try {
    return localStorage.getItem(DEV_USER_KEY) ?? DEFAULT_DEV_USER;
  } catch {
    return DEFAULT_DEV_USER;
  }
}
export function setDevUser(id: string): void {
  try {
    localStorage.setItem(DEV_USER_KEY, id);
  } catch {
    /* ignorieren */
  }
}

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
      'x-user-id': currentDevUser(),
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

export interface Wave { id: string; wave_id: string; sequence_no: number; name: string; scope_description: string | null; planned_golive: string | null; actual_golive: string | null; status_key: string }
export interface MigrationObject { id: string; object_id: string; object_name: string; object_description: string | null; status_key: string }
export interface Site { id: string; site_id: string; site_name: string; country_code: string; unit_level: 'country' | 'site' }
export interface SystemRow { id: string; system_id: string; system_name: string; system_type: 'source' | 'target' | 'staging' | 'other' }
export type ScopeValue = 'yes' | 'no' | 'tbd';
export interface ScopeRow {
  id: string; wave_id: string; wave_key: string; wave_no: number; wave_name: string;
  migration_object_id: string; object_id: string; object_name: string;
  site_ref_id: string; site_id: string; site_name: string;
  source_system_id: string; system_id: string; system_name: string;
  scope: ScopeValue; volume: string | null;
}

export interface Settings {
  branding: { app_title: string; customer_name: string | null; company_logo_url: string | null; customer_logo_url: string | null };
  defaults: { language: 'en' | 'de' };
  id_patterns: { wave_id: string | null; object_id: string | null; site_id: string | null; system_id: string | null };
}
export interface Me { user_id: string; display_name: string; email: string; is_admin: boolean; is_internal: boolean }
export interface DevUser { id: string; display_name: string; email: string; is_admin: boolean; organisation: string }
export interface AdminUser { id: string; display_name: string; email: string; organisation_id: string; organisation: string; org_type: string; is_guest: boolean; is_tenant_admin: boolean; status: 'active' | 'inactive' }
export interface Organisation { id: string; name: string; org_type: 'owner' | 'customer' | 'si_partner' | 'subcontractor' | 'vendor' }
export interface RoleRow { id: string; key: string; name: string; description: string | null; external_allowed: boolean; permissions: string[] }
export interface RolesResponse { roles: RoleRow[]; permissions: { key: string; description: string | null }[] }
export interface MappingSheet {
  id: string; migration_object_id: string; object_id: string; object_name: string;
  interface_type_id: string | null; protocol_id: string | null; pattern_id: string | null;
  ricefw_id: string | null; title: string | null; tcode: string | null; fiori_app: string | null; service_name: string | null;
  url: string | null; idoc_name: string | null; message_type: string | null; status_key: string; line_count: number;
}
export interface MappingLine {
  id: string; mapping_sheet_id: string; line_no: number;
  site_ref_id: string | null; site_key: string | null; target_section: string | null;
  source_system_id: string | null; source_system_key: string | null; source_table: string | null; source_field: string | null; source_field_name: string | null;
  source_data_type: string | null; source_field_length: number | null; source_field_decimals: number | null; extraction_rule: string | null; source_sample: string | null;
  transformation_type_id: string | null; transformation_type_key: string | null; transformation_logic: string | null;
  mapping_rule_id: string | null; mapping_rule_key: string | null; validation_rule: string | null;
  target_system_id: string | null; target_system_key: string | null; target_table: string | null; target_field: string | null; target_field_name: string | null;
  target_data_type: string | null; target_field_length: number | null; target_field_decimals: number | null;
  field_usage_id: string | null; field_usage_key: string | null; business_required: boolean | null; organization_level: string | null;
  data_classification_id: string | null; data_classification_key: string | null; sample_value: string | null;
  technical_table: string | null; technical_field: string | null; assumption: string | null; dependency: string | null;
}
export type MappingLookups = Record<string, { id: string; key: string; label: string }[]>;
export interface GridLayout { id: string; grid_key: string; name: string; state: Record<string, unknown>; is_default: boolean }
export interface Member {
  id: string; user_id: string; display_name: string; email: string; organisation: string; org_type: string;
  role_id: string; role_key: string; role_name: string; valid_from: string | null; valid_to: string | null;
}
export interface MemberOptions {
  users: { id: string; display_name: string; email: string; organisation: string; internal: boolean }[];
  roles: { id: string; key: string; name: string; description: string | null; external_allowed: boolean }[];
}

/** Dokument-Link (Verweis auf SharePoint o. ae.) an einem Datensatz; version = Freitext, link_date setzt der Server */
export interface DocumentLink {
  id: string; document_id: string; entity_type: string; entity_id: string; title: string;
  document_type_id: string | null; document_type_key: string | null; document_type_label: string | null;
  version: string | null; url: string | null; link_date: string; visibility: 'internal' | 'all_members';
  created_by: string | null; archived_at: string | null;
}
export interface DocumentLinkInput { title?: string; url?: string; document_type_id?: string | null; version?: string | null; visibility?: 'internal' | 'all_members' }
/** Wert einer Auswahlliste (lookup_value) im Konfigurator */
export interface LookupRow { id: string; list_key: string; key: string; label: string; sort_order: number; is_active: boolean }
export type LookupLists = Record<string, { id: string; key: string; label: string }[]>;

export interface RecordComment { id: string; body: string; visibility: 'internal' | 'all_members'; created_at: string; author: string; mine: boolean }

const post = <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const api = {
  listDevUsers: () => request<DevUser[]>('/api/dev/users'),
  getPermissions: (p: string) => request<string[]>(`/api/projects/${p}/permissions`),
  listMembers: (p: string) => request<Member[]>(`/api/projects/${p}/members`),
  memberOptions: (p: string) => request<MemberOptions>(`/api/projects/${p}/member-options`),
  addMember: (p: string, b: { user_id: string; role_id: string; valid_from?: string; valid_to?: string }) => post<Member>(`/api/projects/${p}/members`, b),
  updateMember: (p: string, id: string, b: Record<string, unknown>) => request<Member>(`/api/projects/${p}/members/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  removeMember: (p: string, id: string) => request<{ deleted: boolean }>(`/api/projects/${p}/members/${id}`, { method: 'DELETE' }),
  listAdminUsers: () => request<AdminUser[]>('/api/admin/users'),
  createAdminUser: (b: { display_name: string; email: string; organisation_id: string; is_guest: boolean; is_tenant_admin: boolean }) => post<AdminUser>('/api/admin/users', b),
  updateAdminUser: (id: string, b: Record<string, unknown>) => request<AdminUser>(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listOrganisations: () => request<Organisation[]>('/api/admin/organisations'),
  createOrganisation: (b: { name: string; org_type: Organisation['org_type'] }) => post<Organisation>('/api/admin/organisations', b),
  updateOrganisation: (id: string, b: Record<string, unknown>) => request<Organisation>(`/api/admin/organisations/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  updateProject: (id: string, b: Record<string, unknown>) => request<Project>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listRoles: () => request<RolesResponse>('/api/admin/roles'),
  createRole: (b: { key: string; name: string; description?: string; external_allowed: boolean; permissions: string[] }) => post<RolesResponse>('/api/admin/roles', b),
  updateRole: (id: string, b: Record<string, unknown>) => request<RolesResponse>(`/api/admin/roles/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  archiveProject: (id: string, action: 'archive' | 'restore') => post<{ archived: boolean }>(`/api/projects/${id}/trash/${action}`, {}),
  archiveStructure: (p: string, kind: 'waves' | 'objects' | 'sites' | 'systems' | 'scope', id: string, action: 'archive' | 'restore') =>
    post<{ archived: boolean }>(`/api/projects/${p}/trash/${kind}/${id}/${action}`, {}),
  deleteProject: (id: string) => request<{ deleted: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),
  deleteStructure: (p: string, kind: 'waves' | 'objects' | 'sites' | 'systems' | 'scope', id: string) => request<{ deleted: boolean }>(`/api/projects/${p}/${kind}/${id}`, { method: 'DELETE' }),
  deleteRole: (id: string) => request<RolesResponse>(`/api/admin/roles/${id}`, { method: 'DELETE' }),
  deleteOrganisation: (id: string) => request<{ deleted: boolean }>(`/api/admin/organisations/${id}`, { method: 'DELETE' }),
  mappingLookups: (p: string) => request<MappingLookups>(`/api/projects/${p}/mapping/lookups`),
  listMappingSheets: (p: string, archived = false) => request<MappingSheet[]>(`/api/projects/${p}/mapping/sheets${archived ? '?archived=true' : ''}`),
  createMappingSheet: (p: string, b: Record<string, unknown>) => post<MappingSheet>(`/api/projects/${p}/mapping/sheets`, b),
  updateMappingSheet: (p: string, id: string, b: Record<string, unknown>) => request<MappingSheet>(`/api/projects/${p}/mapping/sheets/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listMappingLines: (p: string, sheetId: string, archived = false) => request<MappingLine[]>(`/api/projects/${p}/mapping/sheets/${sheetId}/lines${archived ? '?archived=true' : ''}`),
  createMappingLine: (p: string, sheetId: string, b: Record<string, unknown>) => post<MappingLine>(`/api/projects/${p}/mapping/sheets/${sheetId}/lines`, b),
  updateMappingLine: (p: string, id: string, b: Record<string, unknown>) => request<MappingLine>(`/api/projects/${p}/mapping/lines/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  importMappingLines: (p: string, sheetId: string, rows: Record<string, string>[], dryRun: boolean) =>
    post<{ rows: number; created: number; dry_run: boolean }>(`/api/projects/${p}/mapping/sheets/${sheetId}/lines/import`, { rows, dry_run: dryRun }),
  importStructure: (p: string, kind: 'waves' | 'objects' | 'sites' | 'systems' | 'scope', rows: Record<string, string>[], dryRun: boolean) =>
    post<{ rows: number; created: number; updated: number; dry_run: boolean }>(`/api/projects/${p}/import/${kind}`, { rows, dry_run: dryRun }),
  listComments: (p: string, entityType: string, entityId: string) => request<RecordComment[]>(`/api/projects/${p}/comments?entity_type=${encodeURIComponent(entityType)}&entity_id=${encodeURIComponent(entityId)}`),
  addComment: (p: string, b: { entity_type: string; entity_id: string; body: string; visibility: 'internal' | 'all_members' }) => post<RecordComment>(`/api/projects/${p}/comments`, b),
  commentCounts: (p: string, entityType: string) => request<Record<string, number>>(`/api/projects/${p}/comments/counts?entity_type=${encodeURIComponent(entityType)}`),
  commentLogs: (p: string, entityType: string) => request<Record<string, string>>(`/api/projects/${p}/comments/log?entity_type=${encodeURIComponent(entityType)}`),
  listDocuments: (p: string, entityType: string, entityId: string) => request<DocumentLink[]>(`/api/projects/${p}/documents?entity_type=${encodeURIComponent(entityType)}&entity_id=${encodeURIComponent(entityId)}`),
  addDocument: (p: string, b: DocumentLinkInput & { entity_type: string; entity_id: string; title: string; url: string }) => post<DocumentLink>(`/api/projects/${p}/documents`, b),
  updateDocument: (p: string, id: string, b: DocumentLinkInput) => request<DocumentLink>(`/api/projects/${p}/documents/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  archiveDocument: (p: string, id: string, action: 'archive' | 'restore') => post<DocumentLink>(`/api/projects/${p}/documents/${id}/${action}`, {}),
  documentCounts: (p: string, entityType: string) => request<Record<string, number>>(`/api/projects/${p}/documents/counts?entity_type=${encodeURIComponent(entityType)}`),
  lookups: () => request<LookupLists>('/api/lookups'),
  listAdminLookups: () => request<LookupRow[]>('/api/admin/lookups'),
  createLookup: (b: { list_key: string; key: string; label: string; sort_order?: number }) => post<LookupRow>('/api/admin/lookups', b),
  updateLookup: (id: string, b: { label?: string; sort_order?: number; is_active?: boolean }) => request<LookupRow>(`/api/admin/lookups/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  archiveMapping: (p: string, kind: 'sheets' | 'lines', id: string, action: 'archive' | 'restore') => post<{ archived: boolean }>(`/api/projects/${p}/mapping/trash/${kind}/${id}/${action}`, {}),
  deleteMapping: (p: string, kind: 'sheets' | 'lines', id: string) => request<{ deleted: boolean }>(`/api/projects/${p}/mapping/${kind}/${id}`, { method: 'DELETE' }),
  listLayouts: (gridKey: string) => request<GridLayout[]>(`/api/layouts?grid_key=${encodeURIComponent(gridKey)}`),
  saveLayout: (b: { grid_key: string; name: string; state: Record<string, unknown>; is_default?: boolean }) => request<GridLayout[]>('/api/layouts', { method: 'PUT', body: JSON.stringify(b) }),
  setLayoutDefault: (id: string, isDefault: boolean) => request<GridLayout[]>(`/api/layouts/${id}`, { method: 'PATCH', body: JSON.stringify({ is_default: isDefault }) }),
  deleteLayout: (id: string) => request<GridLayout[]>(`/api/layouts/${id}`, { method: 'DELETE' }),
  getMe: () => request<Me>('/api/me'),
  getSettings: () => request<Settings>('/api/settings'),
  saveSettings: (b: Settings) => request<Settings>('/api/settings', { method: 'PUT', body: JSON.stringify(b) }),
  listWaves: (p: string, archived = false) => request<Wave[]>(`/api/projects/${p}/waves${archived ? '?archived=true' : ''}`),
  createWave: (p: string, b: { wave_id: string; sequence_no: number; name: string; planned_golive?: string }) => post<Wave>(`/api/projects/${p}/waves`, b),
  updateWave: (p: string, id: string, b: Record<string, unknown>) => request<Wave>(`/api/projects/${p}/waves/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  updateObject: (p: string, id: string, b: Record<string, unknown>) => request<MigrationObject>(`/api/projects/${p}/objects/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  updateSite: (p: string, id: string, b: Record<string, unknown>) => request<Site>(`/api/projects/${p}/sites/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  updateSystem: (p: string, id: string, b: Record<string, unknown>) => request<SystemRow>(`/api/projects/${p}/systems/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listObjects: (p: string, archived = false) => request<MigrationObject[]>(`/api/projects/${p}/objects${archived ? '?archived=true' : ''}`),
  createObject: (p: string, b: { object_id: string; object_name: string; object_description?: string }) => post<MigrationObject>(`/api/projects/${p}/objects`, b),
  listSites: (p: string, archived = false) => request<Site[]>(`/api/projects/${p}/sites${archived ? '?archived=true' : ''}`),
  createSite: (p: string, b: { site_id: string; site_name: string; country_code: string; unit_level: 'country' | 'site' }) => post<Site>(`/api/projects/${p}/sites`, b),
  listSystems: (p: string, archived = false) => request<SystemRow[]>(`/api/projects/${p}/systems${archived ? '?archived=true' : ''}`),
  createSystem: (p: string, b: { system_id: string; system_name: string; system_type: SystemRow['system_type'] }) => post<SystemRow>(`/api/projects/${p}/systems`, b),
  listScope: (p: string, waveId?: string, archived = false) => {
    const q = [waveId ? `wave_id=${waveId}` : '', archived ? 'archived=true' : ''].filter(Boolean).join('&');
    return request<ScopeRow[]>(`/api/projects/${p}/scope${q ? `?${q}` : ''}`);
  },
  generateScope: (p: string, b: { wave_id: string; migration_object_ids: string[]; site_ref_ids: string[]; source_system_ids: string[] }) =>
    post<{ requested: number; created: number }>(`/api/projects/${p}/scope/generate`, b),
  updateScope: (p: string, id: string, b: { scope?: ScopeValue; volume?: number | null }) =>
    request<ScopeRow>(`/api/projects/${p}/scope/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),

  listProjects: (archived = false) => request<Project[]>(`/api/projects${archived ? '?archived=true' : ''}`),
  createProject: (input: { code: string; name: string; landscape_type: LandscapeType }) =>
    request<Project>('/api/projects', { method: 'POST', body: JSON.stringify(input) }),
};
