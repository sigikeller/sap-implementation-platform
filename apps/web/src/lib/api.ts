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

/** Schluessel der Auswahlliste landscape_type (im Konfigurator pflegbar) */
export type LandscapeType = string;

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
    throw new Error(message ?? `Error ${res.status}`);
  }
  return (await res.json()) as T;
}

export interface Wave { id: string; wave_id: string; sequence_no: number; name: string; scope_description: string | null; planned_golive: string | null; actual_golive: string | null; status_key: string }
export interface MigrationObject {
  id: string; object_id: string; object_name: string; object_description: string | null;
  /** Schluessel der Auswahllisten migration_approach, complexity, object_status */
  approach: string | null; complexity: string | null; status_key: string;
  workstream_id: string | null; workstream_key: string | null; process_id: string | null; process_key: string | null;
  source_system_id: string | null; source_system_key: string | null; target_system_id: string | null; target_system_key: string | null;
  note: string | null;
  /** Personen je Rollen-Spalte: { <role_id>: [{ user_id, name }] } */
  roles: Record<string, { user_id: string; name: string }[]>;
}
/** Rolle, die als Spalte in der Objektliste erscheint */
export interface ObjectRole { id: string; key: string; name: string }
/** unit_level, system_type und Scope sind Schluessel der Auswahllisten unit_level, system_type, scope_value */
export interface Site { id: string; site_id: string; site_name: string; country_code: string; unit_level: string; note: string | null }
export interface SystemRow { id: string; system_id: string; system_name: string; system_type: string }
/** Position unter einem System (Kopf): eine Zeile je SID und Client; tier ist Schluessel der Auswahlliste system_tier */
export interface SystemDetailRow {
  id: string; system_ref_id: string; system_key: string; system_name: string; sid: string; client: string;
  tier: string | null; description: string | null; note: string | null;
}
/** Project Deliverable; area, document_type, store_location, formality sind Schluessel der Auswahllisten */
export interface DeliverableRow {
  id: string; deliverable_id: string; name: string; description: string | null;
  area: string | null; document_type: string | null; store_location: string | null;
  parent_ref_id: string | null; parent_key: string | null; template: string | null; formality: string | null; note: string | null;
}
export type ScopeValue = string;
export interface Workstream { id: string; workstream_id: string; workstream_name: string; owner_user_id: string | null; owner_name: string | null; member_count: number }
export interface WorkstreamMember { id: string; project_member_id: string; display_name: string; email: string; organisation: string; role_name: string; valid_from: string | null; valid_to: string | null }
export interface ProcessRow { id: string; process_id: string; process_name: string }
export interface LoadCycle {
  id: string; load_cycle_id: string; name: string; description: string | null; sort_order: number | null; goal: string | null;
  cycle_type: string | null; planned_start: string | null; planned_end: string | null; status_key: string;
}
export interface ScopeRow {
  id: string; wave_id: string; wave_key: string; wave_no: number; wave_name: string;
  migration_object_id: string; object_id: string; object_name: string;
  site_ref_id: string; site_id: string; site_name: string;
  source_system_id: string; system_id: string; system_name: string;
  scope: ScopeValue; volume: string | null; note: string | null;
}

/** Fachliche Schluessel mit Muster im Konfigurator (Datenbank: hoechstens 20 Zeichen; Standard-Muster: 10) */
export const ID_KINDS = ['wave_id', 'object_id', 'site_id', 'system_id', 'workstream_id', 'process_id', 'load_cycle_id', 'user_code', 'sid', 'deliverable_id'] as const;
export type IdKind = (typeof ID_KINDS)[number];
export const MAX_ID_LENGTH = 20;
export type StructureKind = 'waves' | 'objects' | 'sites' | 'systems' | 'system_details' | 'scope' | 'workstreams' | 'processes' | 'load_cycles' | 'deliverables';
/** Pfad der Liste in der API (Load Cycles mit Bindestrich) */
const kindPath = (kind: StructureKind) => (kind === 'load_cycles' ? 'load-cycles' : kind === 'system_details' ? 'system-details' : kind);

export interface Settings {
  branding: { app_title: string; customer_name: string | null; company_logo_url: string | null; customer_logo_url: string | null };
  defaults: { language: 'en' | 'de' };
  id_patterns: Record<IdKind, string | null>;
  /** Hinweis je ID-Muster (Text der Fehlermeldung) */
  id_pattern_hints: Record<IdKind, string | null>;
}
export interface Me { user_id: string; display_name: string; email: string; is_admin: boolean; is_internal: boolean }
export interface DevUser { id: string; display_name: string; email: string; is_admin: boolean; organisation: string }
export interface AdminUser { id: string; user_code: string | null; display_name: string; nickname: string | null; email: string; email_2: string | null; organisation_id: string; organisation: string; org_type: string; is_guest: boolean; is_tenant_admin: boolean; status: 'active' | 'inactive' }
/** org_type: Schluessel der Auswahlliste org_type; 'owner' = interne Organisation */
export interface Organisation { id: string; name: string; org_type: string }
export interface RoleRow { id: string; key: string; name: string; description: string | null; external_allowed: boolean; object_column: boolean; permissions: string[] }
export interface RolesResponse { roles: RoleRow[]; permissions: { key: string; description: string | null }[] }
export interface MappingSheet {
  id: string; migration_object_id: string; object_id: string; object_name: string;
  interface_type_id: string | null; protocol_id: string | null; pattern_id: string | null;
  ricefw_id: string | null; title: string | null; tcode: string | null; fiori_app: string | null; service_name: string | null;
  url: string | null; idoc_name: string | null; message_type: string | null; status_key: string; line_count: number; note: string | null;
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
  technical_table: string | null; technical_field: string | null; assumption: string | null; dependency: string | null; note: string | null;
}
export type MappingLookups = Record<string, { id: string; key: string; label: string }[]>;
export interface GridLayout { id: string; grid_key: string; name: string; state: Record<string, unknown>; is_default: boolean }
export interface Member {
  id: string; user_id: string; display_name: string; email: string; organisation: string; org_type: string;
  role_id: string; role_key: string; role_name: string; valid_from: string | null; valid_to: string | null; note: string | null;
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
  created_by: string | null; archived_at: string | null; note: string | null;
}
export interface DocumentLinkInput { title?: string; url?: string; document_type_id?: string | null; version?: string | null; visibility?: 'internal' | 'all_members'; note?: string | null }
/** Wert einer Auswahlliste (lookup_value) im Konfigurator */
export interface LookupRow { id: string; list_key: string; key: string; label: string; sort_order: number; is_active: boolean; protected?: boolean }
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
  createAdminUser: (b: { display_name: string; email: string; organisation_id: string; nickname?: string; email_2?: string; user_code?: string; is_guest: boolean; is_tenant_admin: boolean }) => post<AdminUser>('/api/admin/users', b),
  updateAdminUser: (id: string, b: Record<string, unknown>) => request<AdminUser>(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listOrganisations: () => request<Organisation[]>('/api/admin/organisations'),
  createOrganisation: (b: { name: string; org_type: Organisation['org_type'] }) => post<Organisation>('/api/admin/organisations', b),
  updateOrganisation: (id: string, b: Record<string, unknown>) => request<Organisation>(`/api/admin/organisations/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  updateProject: (id: string, b: Record<string, unknown>) => request<Project>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listRoles: () => request<RolesResponse>('/api/admin/roles'),
  createRole: (b: { key: string; name: string; description?: string; external_allowed: boolean; permissions: string[] }) => post<RolesResponse>('/api/admin/roles', b),
  updateRole: (id: string, b: Record<string, unknown>) => request<RolesResponse>(`/api/admin/roles/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  archiveProject: (id: string, action: 'archive' | 'restore') => post<{ archived: boolean }>(`/api/projects/${id}/trash/${action}`, {}),
  archiveStructure: (p: string, kind: StructureKind, id: string, action: 'archive' | 'restore') =>
    post<{ archived: boolean }>(`/api/projects/${p}/trash/${kind}/${id}/${action}`, {}),
  deleteProject: (id: string) => request<{ deleted: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),
  deleteStructure: (p: string, kind: StructureKind, id: string) => request<{ deleted: boolean }>(`/api/projects/${p}/${kindPath(kind)}/${id}`, { method: 'DELETE' }),
  listWorkstreams: (p: string, archived = false) => request<Workstream[]>(`/api/projects/${p}/workstreams${archived ? '?archived=true' : ''}`),
  createWorkstream: (p: string, b: { workstream_id: string; workstream_name: string; owner_user_id?: string | null }) => post<Workstream>(`/api/projects/${p}/workstreams`, b),
  updateWorkstream: (p: string, id: string, b: Record<string, unknown>) => request<Workstream>(`/api/projects/${p}/workstreams/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listWorkstreamMembers: (p: string, id: string) => request<WorkstreamMember[]>(`/api/projects/${p}/workstreams/${id}/members`),
  addWorkstreamMember: (p: string, id: string, projectMemberId: string) => post<{ added: boolean }>(`/api/projects/${p}/workstreams/${id}/members`, { project_member_id: projectMemberId }),
  removeWorkstreamMember: (p: string, assignmentId: string) => request<{ deleted: boolean }>(`/api/projects/${p}/workstream-members/${assignmentId}`, { method: 'DELETE' }),
  listObjectRoles: (p: string) => request<ObjectRole[]>(`/api/projects/${p}/object-roles`),
  setObjectRole: (p: string, objectId: string, roleId: string, userIds: string[]) =>
    request<MigrationObject>(`/api/projects/${p}/objects/${objectId}/roles/${roleId}`, { method: 'PUT', body: JSON.stringify({ user_ids: userIds }) }),
  listProcesses: (p: string, archived = false) => request<ProcessRow[]>(`/api/projects/${p}/processes${archived ? '?archived=true' : ''}`),
  createProcess: (p: string, b: { process_id: string; process_name: string }) => post<ProcessRow>(`/api/projects/${p}/processes`, b),
  updateProcess: (p: string, id: string, b: Record<string, unknown>) => request<ProcessRow>(`/api/projects/${p}/processes/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listDeliverables: (p: string, archived = false) => request<DeliverableRow[]>(`/api/projects/${p}/deliverables${archived ? '?archived=true' : ''}`),
  createDeliverable: (p: string, b: Record<string, unknown>) => post<DeliverableRow>(`/api/projects/${p}/deliverables`, b),
  updateDeliverable: (p: string, id: string, b: Record<string, unknown>) =>
    request<DeliverableRow>(`/api/projects/${p}/deliverables/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listLoadCycles: (p: string, archived = false) => request<LoadCycle[]>(`/api/projects/${p}/load-cycles${archived ? '?archived=true' : ''}`),
  createLoadCycle: (p: string, b: Record<string, unknown>) => post<LoadCycle>(`/api/projects/${p}/load-cycles`, b),
  updateLoadCycle: (p: string, id: string, b: Record<string, unknown>) => request<LoadCycle>(`/api/projects/${p}/load-cycles/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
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
  importStructure: (p: string, kind: StructureKind, rows: Record<string, string>[], dryRun: boolean) =>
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
  createSite: (p: string, b: { site_id: string; site_name: string; country_code: string; unit_level: string }) => post<Site>(`/api/projects/${p}/sites`, b),
  listSystemDetails: (p: string, archived = false) => request<SystemDetailRow[]>(`/api/projects/${p}/system-details${archived ? '?archived=true' : ''}`),
  createSystemDetail: (p: string, b: { system_ref_id: string; sid: string; client: string; tier?: string | null; description?: string }) =>
    post<SystemDetailRow>(`/api/projects/${p}/system-details`, b),
  updateSystemDetail: (p: string, id: string, b: Record<string, unknown>) =>
    request<SystemDetailRow>(`/api/projects/${p}/system-details/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),
  listSystems: (p: string, archived = false) => request<SystemRow[]>(`/api/projects/${p}/systems${archived ? '?archived=true' : ''}`),
  createSystem: (p: string, b: { system_id: string; system_name: string; system_type: SystemRow['system_type'] }) => post<SystemRow>(`/api/projects/${p}/systems`, b),
  listScope: (p: string, waveId?: string, archived = false) => {
    const q = [waveId ? `wave_id=${waveId}` : '', archived ? 'archived=true' : ''].filter(Boolean).join('&');
    return request<ScopeRow[]>(`/api/projects/${p}/scope${q ? `?${q}` : ''}`);
  },
  generateScope: (p: string, b: { wave_id: string; migration_object_ids: string[]; site_ref_ids: string[]; source_system_ids: string[] }) =>
    post<{ requested: number; created: number }>(`/api/projects/${p}/scope/generate`, b),
  updateScope: (p: string, id: string, b: { scope?: ScopeValue; volume?: number | null; note?: string | null }) =>
    request<ScopeRow>(`/api/projects/${p}/scope/${id}`, { method: 'PATCH', body: JSON.stringify(b) }),

  listProjects: (archived = false) => request<Project[]>(`/api/projects${archived ? '?archived=true' : ''}`),
  createProject: (input: { code: string; name: string; landscape_type: LandscapeType }) =>
    request<Project>('/api/projects', { method: 'POST', body: JSON.stringify(input) }),
};

// ---- Process Flow (Schritte und Tasks je Migrationsvorgehen, Ausfuehrung je Load Cycle) ----
export interface Flow { id: string; project_id: string | null; approach: string; name: string; description: string | null; source_flow_id: string | null; archived_at: string | null; step_count: number; task_count: number }
export interface FlowStep { id: string; step_key: string; name: string; sort_order: number }
export interface FlowTask {
  id: string; flow_step_id: string; task_no: number; name: string; description: string | null;
  role_id: string | null; role_key: string | null; role_name: string | null; classification: string | null; tool: string | null;
  is_active: boolean; predecessor_ids: string[]; execution_count: number;
}
export interface FlowDetail { flow: Flow; steps: FlowStep[]; tasks: FlowTask[]; links: { id: string; from_task_id: string; to_task_id: string; label: string | null }[]; roles: { id: string; key: string; name: string }[] }
export interface FlowTaskInput { flow_step_id?: string; task_no?: number; name?: string; description?: string | null; role_id?: string | null; classification?: string | null; tool?: string | null; is_active?: boolean; predecessor_ids?: string[] }
export interface FlowExecution { id: string; flow_task_id: string; status_key: string; planned_date: string | null; actual_date: string | null; note: string | null; updated_at: string; updated_by: string | null }
export interface FlowRun {
  load_cycle: { id: string; load_cycle_id: string; name: string };
  object: { id: string; object_id: string; object_name: string; approach: string | null };
  flow: FlowDetail | null;
  executions: FlowExecution[];
  /** Personen je Rolle am Migrationsobjekt: { <role_id>: [Namen] } */
  responsible: Record<string, string[]>;
}
export interface FlowRunSummary { migration_object_id: string; object_id: string; object_name: string; approach: string | null; flow_id: string | null; task_count: number; status: Record<string, number> }

/** Pfad der Ablaeufe: Vorlagen des Mandanten (projectId = null) oder eines Projekts */
const flowBase = (projectId: string | null) => (projectId ? `/api/projects/${projectId}/flows` : '/api/admin/flows');
const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const flowApi = {
  list: (projectId: string | null, archived = false) => request<Flow[]>(`${flowBase(projectId)}${projectId && archived ? '?archived=true' : ''}`),
  get: (projectId: string | null, flowId: string) => request<FlowDetail>(`${flowBase(projectId)}/${flowId}`),
  create: (projectId: string | null, b: { approach: string; name?: string; from_template?: boolean }) => request<FlowDetail>(flowBase(projectId), json('POST', b)),
  update: (projectId: string | null, flowId: string, b: { name?: string; description?: string | null }) => request<FlowDetail>(`${flowBase(projectId)}/${flowId}`, json('PATCH', b)),
  remove: (projectId: string | null, flowId: string) => request<{ deleted: boolean }>(`${flowBase(projectId)}/${flowId}`, json('DELETE')),
  archive: (projectId: string, flowId: string, action: 'archive' | 'restore') => request<FlowDetail>(`${flowBase(projectId)}/${flowId}/${action}`, json('POST')),
  createStep: (projectId: string | null, flowId: string, b: { step_key: string; name: string; sort_order?: number }) => request<FlowDetail>(`${flowBase(projectId)}/${flowId}/steps`, json('POST', b)),
  updateStep: (projectId: string | null, flowId: string, stepId: string, b: { step_key?: string; name?: string; sort_order?: number }) =>
    request<FlowDetail>(`${flowBase(projectId)}/${flowId}/steps/${stepId}`, json('PATCH', b)),
  removeStep: (projectId: string | null, flowId: string, stepId: string) => request<FlowDetail>(`${flowBase(projectId)}/${flowId}/steps/${stepId}`, json('DELETE')),
  createTask: (projectId: string | null, flowId: string, b: FlowTaskInput) => request<FlowDetail>(`${flowBase(projectId)}/${flowId}/tasks`, json('POST', b)),
  updateTask: (projectId: string | null, flowId: string, taskId: string, b: FlowTaskInput) => request<FlowDetail>(`${flowBase(projectId)}/${flowId}/tasks/${taskId}`, json('PATCH', b)),
  removeTask: (projectId: string | null, flowId: string, taskId: string) => request<FlowDetail>(`${flowBase(projectId)}/${flowId}/tasks/${taskId}`, json('DELETE')),
  importTasks: (projectId: string | null, flowId: string, rows: Record<string, string>[], dryRun: boolean) =>
    request<{ rows: number; created: number; updated: number; steps_created: number }>(`${flowBase(projectId)}/${flowId}/import`, json('POST', { rows, dry_run: dryRun })),
  getRun: (projectId: string, loadCycleId: string, objectId: string) =>
    request<FlowRun>(`/api/projects/${projectId}/flow-runs?load_cycle_id=${loadCycleId}&migration_object_id=${objectId}`),
  summary: (projectId: string, loadCycleId: string) => request<FlowRunSummary[]>(`/api/projects/${projectId}/flow-runs/summary?load_cycle_id=${loadCycleId}`),
  saveExecution: (projectId: string, b: { load_cycle_id: string; migration_object_id: string; flow_task_id: string; status_key?: string; planned_date?: string | null; actual_date?: string | null; note?: string | null }) =>
    request<FlowExecution>(`/api/projects/${projectId}/flow-runs`, json('PUT', b)),
};
