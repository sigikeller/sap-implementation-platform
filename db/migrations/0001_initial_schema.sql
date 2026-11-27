-- =====================================================================
-- SAP Implementation Project Platform - Datenmodell v0.1 (PostgreSQL)
-- Konventionen:
--  * Jede Tabelle hat tenant_id (Mandant = Dateneigentuemer) -> Row-Level-Security
--  * Status sind konfigurierbar: status_key verweist logisch auf status_def.key
--  * custom jsonb = mandanten-/projektspezifische Zusatzfelder (custom_field_def)
--  * visibility steuert externe Sichtbarkeit (internal | customer | partner | all_members | restricted)
--  * gen_random_uuid() ist ab PostgreSQL 13 eingebaut (keine Erweiterung noetig); IDs erzeugt die Anwendung als UUIDv7
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. MANDANT, ORGANISATIONEN, IDENTITAET
-- ---------------------------------------------------------------------
CREATE TABLE tenant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  data_region text NOT NULL DEFAULT 'ch',
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organisation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  parent_org_id uuid REFERENCES organisation(id),
  name text NOT NULL,
  org_type text NOT NULL CHECK (org_type IN ('owner','customer','si_partner','subcontractor','vendor')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organisation_idp (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  organisation_id uuid NOT NULL REFERENCES organisation(id),
  protocol text NOT NULL CHECK (protocol IN ('oidc','saml')),
  issuer text NOT NULL,
  client_ref text,
  email_domain text,
  enforce_mfa boolean NOT NULL DEFAULT true
);

CREATE TABLE app_user (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  organisation_id uuid NOT NULL REFERENCES organisation(id),
  email text NOT NULL,
  display_name text NOT NULL,
  idp_subject text,
  is_guest boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email)
);

CREATE TABLE permission (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  description text
);

CREATE TABLE role (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  key text NOT NULL,
  name text NOT NULL,
  description text,
  external_allowed boolean NOT NULL DEFAULT false,
  UNIQUE (tenant_id, key)
);

CREATE TABLE role_permission (
  role_id uuid NOT NULL REFERENCES role(id),
  permission_id uuid NOT NULL REFERENCES permission(id),
  PRIMARY KEY (role_id, permission_id)
);

-- ---------------------------------------------------------------------
-- 2. KONFIGURATION (Low-Code-Schicht fuer Admins)
-- ---------------------------------------------------------------------
CREATE TABLE template (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  parent_template_id uuid REFERENCES template(id),
  kind text NOT NULL CHECK (kind IN ('methodology','deliverable_set','checklist','workflow','kpi_pack')),
  name text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  landscape_type text CHECK (landscape_type IN ('greenfield','brownfield','bluefield','hybrid','rise')),
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE template_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  template_id uuid NOT NULL REFERENCES template(id),
  parent_item_id uuid REFERENCES template_item(id),
  item_type text NOT NULL,          -- phase, gate, deliverable, workstream, checklist_item ...
  sort_order integer NOT NULL DEFAULT 0,
  payload jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE status_model (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  entity_type text NOT NULL,
  name text NOT NULL,
  UNIQUE (tenant_id, entity_type, name)
);

CREATE TABLE status_def (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  status_model_id uuid NOT NULL REFERENCES status_model(id),
  key text NOT NULL,
  label text NOT NULL,
  category text NOT NULL CHECK (category IN ('open','active','done','cancelled')),
  sort_order integer NOT NULL DEFAULT 0,
  color text,
  UNIQUE (status_model_id, key)
);

CREATE TABLE workflow_def (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  name text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  definition jsonb NOT NULL,        -- Schritte, Genehmiger-Regeln, SLAs, Eskalation
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE status_transition (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  status_model_id uuid NOT NULL REFERENCES status_model(id),
  from_status_id uuid NOT NULL REFERENCES status_def(id),
  to_status_id uuid NOT NULL REFERENCES status_def(id),
  requires_approval boolean NOT NULL DEFAULT false,
  workflow_def_id uuid REFERENCES workflow_def(id)
);

CREATE TABLE kpi_def (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  key text NOT NULL,
  name text NOT NULL,
  entity_type text NOT NULL,
  expression jsonb NOT NULL,
  unit text,
  UNIQUE (tenant_id, key)
);

CREATE TABLE rule_set (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  name text NOT NULL,
  trigger_event text NOT NULL,      -- z.B. defect.created, approval.overdue
  conditions jsonb NOT NULL,        -- Entscheidungstabelle / JSON-Regeln
  actions jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE config_bundle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  name text NOT NULL,
  version text NOT NULL,
  content jsonb NOT NULL,           -- exportierbare Konfiguration (Dev -> Test -> Prod)
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 3. STRUKTUR: PROGRAMM > PROJEKT > WELLE > ARBEITSBEREICH
-- ---------------------------------------------------------------------
CREATE TABLE programme (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  owner_org_id uuid NOT NULL REFERENCES organisation(id),
  code text NOT NULL,
  name text NOT NULL,
  status_key text NOT NULL DEFAULT 'planned',
  start_date date,
  end_date date,
  UNIQUE (tenant_id, code)
);

CREATE TABLE project (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  programme_id uuid REFERENCES programme(id),
  customer_org_id uuid REFERENCES organisation(id),
  methodology_template_id uuid REFERENCES template(id),
  code text NOT NULL,
  name text NOT NULL,
  landscape_type text NOT NULL CHECK (landscape_type IN ('greenfield','brownfield','bluefield','hybrid','rise')),
  status_key text NOT NULL DEFAULT 'planned',
  start_date date,
  end_date date,
  custom jsonb NOT NULL DEFAULT '{}',
  UNIQUE (tenant_id, code)
);

CREATE TABLE project_organisation (
  project_id uuid NOT NULL REFERENCES project(id),
  organisation_id uuid NOT NULL REFERENCES organisation(id),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_role text NOT NULL,       -- customer, lead_si, subcontractor, vendor
  PRIMARY KEY (project_id, organisation_id)
);

CREATE TABLE information_barrier (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  org_a_id uuid NOT NULL REFERENCES organisation(id),
  org_b_id uuid NOT NULL REFERENCES organisation(id)
);

CREATE TABLE wave (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  sequence_no integer NOT NULL,
  name text NOT NULL,
  scope_description text,
  planned_golive date,
  actual_golive date,
  status_key text NOT NULL DEFAULT 'planned',
  custom jsonb NOT NULL DEFAULT '{}',
  UNIQUE (project_id, sequence_no),
  UNIQUE (id, project_id)           -- Ziel fuer Composite-FK
);

CREATE TABLE workstream (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  parent_workstream_id uuid REFERENCES workstream(id),
  lead_user_id uuid REFERENCES app_user(id),
  code text NOT NULL,
  name text NOT NULL
);

CREATE TABLE project_member (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  user_id uuid NOT NULL REFERENCES app_user(id),
  role_id uuid NOT NULL REFERENCES role(id),
  scope_type text NOT NULL DEFAULT 'project' CHECK (scope_type IN ('project','wave','workstream')),
  scope_id uuid,                    -- wave.id oder workstream.id, NULL bei project
  valid_from date,                  -- NULL = ab Projektbeginn
  valid_to date,                    -- NULL = unbefristet
  CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from),
  UNIQUE (id, project_id)           -- Ziel fuer Composite-FK (Zuweisungen bleiben im selben Projekt)
  -- Eine Person darf mehrere Zeilen haben (n Rollen, n Zeitraeume, n Geltungsbereiche).
  -- Optional gegen Ueberschneidungen (benoetigt Erweiterung btree_gist, Verfuegbarkeit beim Provider pruefen):
  --   ALTER TABLE project_member ADD CONSTRAINT no_overlap EXCLUDE USING gist (
  --     project_id WITH =, user_id WITH =, role_id WITH =, scope_type WITH =,
  --     (coalesce(scope_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
  --     daterange(coalesce(valid_from,'-infinity'), coalesce(valid_to,'infinity'), '[]') WITH &&);
);

CREATE TABLE phase (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  template_item_id uuid REFERENCES template_item(id),
  name text NOT NULL,               -- z.B. SAP Activate: Prepare, Explore, Realize, Deploy, Run
  sequence_no integer NOT NULL,
  planned_start date,
  planned_end date,
  status_key text NOT NULL DEFAULT 'planned'
);

CREATE TABLE milestone (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  phase_id uuid REFERENCES phase(id),
  name text NOT NULL,
  is_gate boolean NOT NULL DEFAULT false,
  planned_date date,
  forecast_date date,
  actual_date date,
  status_key text NOT NULL DEFAULT 'planned',
  visibility text NOT NULL DEFAULT 'all_members'
);

-- ---------------------------------------------------------------------
-- 3b. KONFIGURATION MIT PROJEKTBEZUG (project_id NULL = mandantenweit)
-- ---------------------------------------------------------------------
CREATE TABLE custom_field_def (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid REFERENCES project(id),
  entity_type text NOT NULL,        -- z.B. deliverable, defect, migration_object
  key text NOT NULL,
  label text NOT NULL,
  data_type text NOT NULL CHECK (data_type IN ('text','number','date','boolean','select','user','link')),
  options jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_required boolean NOT NULL DEFAULT false
);

-- Normalisierte Attributwerte (1:n): pro Objekt beliebig viele Attribute mit typisierten Werten.
-- entity_id verweist polymorph auf die Tabelle, die in custom_field_def.entity_type steht (Pruefung in der Anwendung).
CREATE TABLE custom_field_value (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  custom_field_def_id uuid NOT NULL REFERENCES custom_field_def(id),
  entity_id uuid NOT NULL,
  value_text text,
  value_number numeric,
  value_date date,
  value_bool boolean,
  CHECK (num_nonnulls(value_text, value_number, value_date, value_bool) <= 1),
  UNIQUE (custom_field_def_id, entity_id)
);

-- Konfigurierbare Auswahllisten (ersetzt die Key-Tabelle der Excel-Vorlage): mapping_rule, transformation_type, field_usage,
-- data_classification, interface_type, protocol, pattern, failure_point. Standardwerte: seed_lookups.sql
CREATE TABLE lookup_value (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  parent_value_id uuid REFERENCES lookup_value(id),   -- z.B. 1.1 gehoert zu Gruppe 1
  list_key text NOT NULL,           -- Name der Liste
  key text NOT NULL,                -- Kurzschluessel, z.B. R1
  label text NOT NULL,              -- Anzeigetext
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (tenant_id, list_key, key)
);

CREATE TABLE form_def (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid REFERENCES project(id),
  entity_type text NOT NULL,
  name text NOT NULL,
  layout jsonb NOT NULL             -- Felder, Reihenfolge, Sichtbarkeit je Rolle
);

CREATE TABLE rag_threshold (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  kpi_def_id uuid NOT NULL REFERENCES kpi_def(id),
  project_id uuid REFERENCES project(id),
  green_min numeric NOT NULL,
  amber_min numeric NOT NULL
);

-- ---------------------------------------------------------------------
-- 4. SYSTEME UND INTEGRATION
-- ---------------------------------------------------------------------
-- Fachliche Systeme eines Projekts (Quell-/Zielsysteme). Technische Zugangsdaten stehen in system_connection.
-- Hinweis: system_id ist der fachliche Schluessel (varchar), Verweise anderer Tabellen heissen z.B. source_system_id (uuid).
CREATE TABLE system (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  system_id varchar(10) NOT NULL,   -- z.B. ECC100
  system_name text NOT NULL,
  system_type text NOT NULL CHECK (system_type IN ('source','target','staging','other')),
  custom jsonb NOT NULL DEFAULT '{}',
  UNIQUE (project_id, system_id),
  UNIQUE (id, project_id)           -- Ziel fuer Composite-FK
);

-- Zu migrierende Einheit: Standort (site) und/oder Land (country). Verweise anderer Tabellen heissen site_ref_id (uuid).
CREATE TABLE site (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  parent_site_id uuid REFERENCES site(id),   -- z.B. Standort gehoert zu einer Laendereinheit
  site_id varchar(10) NOT NULL,     -- fachlicher Schluessel, z.B. CH01
  site_name text NOT NULL,
  country_code char(2) NOT NULL,    -- ISO 3166-1 alpha-2
  unit_level text NOT NULL DEFAULT 'site' CHECK (unit_level IN ('country','site')),
  custom jsonb NOT NULL DEFAULT '{}',
  UNIQUE (project_id, site_id),
  UNIQUE (id, project_id)           -- Ziel fuer Composite-FK
);

CREATE TABLE system_connection (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid REFERENCES project(id),
  system_ref_id uuid REFERENCES system(id),   -- welches fachliche System diese Verbindung erreicht
  name text NOT NULL,
  connector_type text NOT NULL CHECK (connector_type IN ('s4_public','s4_private','ecc','btp','cloud_alm','solman','jira','ado','smartsheet','m365','other')),
  landscape text CHECK (landscape IN ('sandbox','dev','qa','prd')),
  base_url text,
  auth_type text,
  secret_ref text,                  -- Verweis auf Secret-Store, nie das Secret selbst
  connector_config jsonb NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE sync_job (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  system_connection_id uuid NOT NULL REFERENCES system_connection(id),
  job_type text NOT NULL,           -- z.B. cloud_alm.tasks, s4.load_stats
  schedule_cron text,
  last_run_at timestamptz,
  status text NOT NULL DEFAULT 'idle'
);

CREATE TABLE sync_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  sync_job_id uuid NOT NULL REFERENCES sync_job(id),
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  records_read integer,
  records_written integer,
  error_count integer NOT NULL DEFAULT 0,
  message text
);

CREATE TABLE external_ref (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  system_connection_id uuid NOT NULL REFERENCES system_connection(id),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  external_id text NOT NULL,
  external_url text,
  last_synced_at timestamptz,
  UNIQUE (system_connection_id, entity_type, external_id)
);

-- ---------------------------------------------------------------------
-- 5. DOKUMENTE (nur Metadaten; Dateien liegen im Document Provider)
-- ---------------------------------------------------------------------
CREATE TABLE document (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid REFERENCES project(id),
  owner_user_id uuid REFERENCES app_user(id),
  template_item_id uuid REFERENCES template_item(id),
  doc_type text NOT NULL,           -- spec, template, deliverable, evidence, minutes, runbook ...
  title text NOT NULL,
  classification text NOT NULL DEFAULT 'internal' CHECK (classification IN ('public','internal','confidential','personal_data','customer_restricted')),
  retention_class text,
  status_key text NOT NULL DEFAULT 'draft',
  visibility text NOT NULL DEFAULT 'internal',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE document_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  document_id uuid NOT NULL REFERENCES document(id),
  created_by uuid REFERENCES app_user(id),
  version_no integer NOT NULL,
  is_current boolean NOT NULL DEFAULT true,
  storage_provider text NOT NULL CHECK (storage_provider IN ('s3','sharepoint')),
  storage_key text NOT NULL,
  file_name text NOT NULL,
  mime_type text,
  size_bytes bigint,
  sha256 text NOT NULL,
  is_approved_snapshot boolean NOT NULL DEFAULT false,
  is_immutable boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version_no)
);

CREATE TABLE document_link (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  document_id uuid NOT NULL REFERENCES document(id),
  entity_type text NOT NULL,        -- deliverable, test_execution, migration_load, cutover_task ...
  entity_id uuid NOT NULL
);

CREATE TABLE visibility_grant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  organisation_id uuid REFERENCES organisation(id),
  user_id uuid REFERENCES app_user(id),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  access text NOT NULL CHECK (access IN ('read','comment','edit','approve'))
);

-- ---------------------------------------------------------------------
-- 6. WORKFLOW-LAUFZEIT, GENEHMIGUNGEN, BENACHRICHTIGUNGEN
-- ---------------------------------------------------------------------
CREATE TABLE workflow_instance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  workflow_def_id uuid NOT NULL REFERENCES workflow_def(id),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  state text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE approval_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  workflow_instance_id uuid REFERENCES workflow_instance(id),
  requested_by uuid NOT NULL REFERENCES app_user(id),
  snapshot_version_id uuid REFERENCES document_version(id),  -- unveraenderlicher Nachweis (PDF + Hash)
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz,
  decision text NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','approved','rejected','withdrawn')),
  decided_at timestamptz
);

CREATE TABLE approval_step (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  approval_request_id uuid NOT NULL REFERENCES approval_request(id),
  approver_user_id uuid NOT NULL REFERENCES app_user(id),
  delegated_to_user_id uuid REFERENCES app_user(id),
  step_no integer NOT NULL,
  decision text NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','approved','rejected','delegated')),
  comment text,
  decided_at timestamptz
);

CREATE TABLE notification (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  user_id uuid NOT NULL REFERENCES app_user(id),
  channel text NOT NULL CHECK (channel IN ('in_app','email','teams','webhook')),
  event_key text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  sent_at timestamptz,
  read_at timestamptz
);

CREATE TABLE event_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  event_key text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

-- ---------------------------------------------------------------------
-- 7. GOVERNANCE: LIEFERGEGENSTAENDE, AUFGABEN, RAID, SCOPE, BEREITSCHAFT
-- ---------------------------------------------------------------------
CREATE TABLE deliverable (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  workstream_id uuid REFERENCES workstream(id),
  phase_id uuid REFERENCES phase(id),
  template_item_id uuid REFERENCES template_item(id),
  owner_user_id uuid REFERENCES app_user(id),
  owner_org_id uuid REFERENCES organisation(id),
  code text,
  title text NOT NULL,
  due_date date,
  status_key text NOT NULL DEFAULT 'draft',
  visibility text NOT NULL DEFAULT 'all_members',
  custom jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  workstream_id uuid REFERENCES workstream(id),
  parent_task_id uuid REFERENCES task(id),
  assignee_user_id uuid REFERENCES app_user(id),
  title text NOT NULL,
  due_date date,
  status_key text NOT NULL DEFAULT 'open',
  visibility text NOT NULL DEFAULT 'all_members',
  custom jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE raid_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  workstream_id uuid REFERENCES workstream(id),
  owner_user_id uuid REFERENCES app_user(id),
  item_type text NOT NULL CHECK (item_type IN ('risk','issue','decision','assumption','dependency')),
  title text NOT NULL,
  description text,
  probability smallint,
  impact smallint,
  due_date date,
  status_key text NOT NULL DEFAULT 'open',
  visibility text NOT NULL DEFAULT 'internal',
  custom jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE change_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  requested_by uuid REFERENCES app_user(id),
  title text NOT NULL,
  impact jsonb NOT NULL DEFAULT '{}',   -- Aufwand, Termin, Kosten, Scope
  status_key text NOT NULL DEFAULT 'draft',
  visibility text NOT NULL DEFAULT 'all_members'
);

CREATE TABLE scope_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  parent_scope_item_id uuid REFERENCES scope_item(id),
  sap_scope_item_id text,           -- z.B. SAP Best Practice Scope Item
  process_area text,
  title text NOT NULL,
  fit_gap text CHECK (fit_gap IN ('fit','partial','gap')),
  status_key text NOT NULL DEFAULT 'open',
  custom jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE requirement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  scope_item_id uuid REFERENCES scope_item(id),
  workstream_id uuid REFERENCES workstream(id),
  req_type text NOT NULL CHECK (req_type IN ('functional','technical','ricefw')),
  ricefw_type text,                 -- report, interface, conversion, enhancement, form, workflow
  title text NOT NULL,
  priority text,
  status_key text NOT NULL DEFAULT 'open',
  custom jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE readiness_scorecard (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  gate_milestone_id uuid REFERENCES milestone(id),
  name text NOT NULL,
  assessed_on date
);

CREATE TABLE readiness_criterion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  scorecard_id uuid NOT NULL REFERENCES readiness_scorecard(id),
  kpi_def_id uuid REFERENCES kpi_def(id),
  owner_user_id uuid REFERENCES app_user(id),
  category text NOT NULL,           -- Daten, Test, Training, Cutover, Betrieb ...
  title text NOT NULL,
  weight numeric NOT NULL DEFAULT 1,
  score numeric,
  rag text CHECK (rag IN ('green','amber','red')),
  status_key text NOT NULL DEFAULT 'open',
  evidence_note text
);

CREATE TABLE go_no_go_decision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  scorecard_id uuid REFERENCES readiness_scorecard(id),
  workflow_instance_id uuid REFERENCES workflow_instance(id),
  decision text NOT NULL CHECK (decision IN ('go','no_go','conditional')),
  rationale text,
  decided_at timestamptz
);

-- ---------------------------------------------------------------------
-- 8. TEST
-- ---------------------------------------------------------------------
CREATE TABLE test_cycle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  name text NOT NULL,
  cycle_type text NOT NULL CHECK (cycle_type IN ('unit','sit','uat','regression','performance')),
  planned_start date,
  planned_end date,
  status_key text NOT NULL DEFAULT 'planned'
);

CREATE TABLE test_case (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  scope_item_id uuid REFERENCES scope_item(id),
  workstream_id uuid REFERENCES workstream(id),
  title text NOT NULL,
  steps jsonb NOT NULL DEFAULT '[]',
  status_key text NOT NULL DEFAULT 'draft'
);

CREATE TABLE test_execution (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  test_cycle_id uuid NOT NULL REFERENCES test_cycle(id),
  test_case_id uuid NOT NULL REFERENCES test_case(id),
  tester_user_id uuid REFERENCES app_user(id),
  evidence_document_id uuid REFERENCES document(id),
  result text NOT NULL DEFAULT 'not_run' CHECK (result IN ('not_run','passed','failed','blocked')),
  executed_at timestamptz
);

CREATE TABLE defect (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  test_execution_id uuid REFERENCES test_execution(id),
  requirement_id uuid REFERENCES requirement(id),
  assignee_user_id uuid REFERENCES app_user(id),
  title text NOT NULL,
  severity smallint NOT NULL,
  blocks_golive boolean NOT NULL DEFAULT false,
  status_key text NOT NULL DEFAULT 'open',
  visibility text NOT NULL DEFAULT 'all_members',
  custom jsonb NOT NULL DEFAULT '{}'
);

-- ---------------------------------------------------------------------
-- 9. DATENMIGRATION: OBJEKT x WELLE x LADEZYKLUS
-- ---------------------------------------------------------------------
CREATE TABLE migration_object (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  workstream_id uuid REFERENCES workstream(id),
  source_system_id uuid REFERENCES system(id),
  target_system_id uuid REFERENCES system(id),
  object_id varchar(10) NOT NULL,   -- fachlicher Schluessel, z.B. GLA
  object_name text NOT NULL,        -- z.B. G/L Account (ggf. Migration-Cockpit-Objekt)
  object_description text,
  approach text CHECK (approach IN ('cockpit_staging','cockpit_direct','custom','manual')),
  complexity text,
  status_key text NOT NULL DEFAULT 'open',
  custom jsonb NOT NULL DEFAULT '{}',
  UNIQUE (project_id, object_id),
  UNIQUE (id, project_id)           -- Ziel fuer Composite-FK
);

-- 1:n Zuweisung: ein Objekt, n Projektmitglieder, jeweils mit eigener Rolle am Objekt (FDO, BDO, ...).
-- Die Rolle der Zuweisung ist unabhaengig von der Projektrolle des Mitglieds (project_member.role_id).
-- Der Composite-FK stellt sicher, dass Objekt und Mitglied zum selben Projekt gehoeren.
CREATE TABLE migration_object_assignment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL,
  migration_object_id uuid NOT NULL,
  project_member_id uuid NOT NULL,
  role_id uuid NOT NULL REFERENCES role(id),   -- Rolle an diesem Objekt
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (migration_object_id, project_id) REFERENCES migration_object(id, project_id),
  FOREIGN KEY (project_member_id, project_id) REFERENCES project_member(id, project_id),
  UNIQUE (migration_object_id, project_member_id, role_id)
);

-- Scope je Welle/Deployment: Objekt x Standort x Quellsystem, mit Scope-Status und Volumen.
-- Composite-FKs halten alle Verweise im selben Projekt. (Dass source_system_id ein System vom Typ 'source' ist, prueft die Anwendung.)
CREATE TABLE migration_scope (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL,
  wave_id uuid NOT NULL,
  migration_object_id uuid NOT NULL,
  site_ref_id uuid NOT NULL,
  source_system_id uuid NOT NULL,
  scope text NOT NULL DEFAULT 'tbd' CHECK (scope IN ('yes','no','tbd')),
  volume bigint CHECK (volume >= 0),         -- Anzahl Datensaetze je Standort und Quelle
  custom jsonb NOT NULL DEFAULT '{}',
  FOREIGN KEY (wave_id, project_id) REFERENCES wave(id, project_id),
  FOREIGN KEY (migration_object_id, project_id) REFERENCES migration_object(id, project_id),
  FOREIGN KEY (site_ref_id, project_id) REFERENCES site(id, project_id),
  FOREIGN KEY (source_system_id, project_id) REFERENCES system(id, project_id),
  UNIQUE (wave_id, migration_object_id, site_ref_id, source_system_id),
  UNIQUE (id, project_id)           -- Ziel fuer Composite-FK
);

-- 1:n Zuweisung wie beim Objekt: n Projektmitglieder mit je eigener Rolle am Scope-Eintrag
CREATE TABLE migration_scope_assignment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL,
  migration_scope_id uuid NOT NULL,
  project_member_id uuid NOT NULL,
  role_id uuid NOT NULL REFERENCES role(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (migration_scope_id, project_id) REFERENCES migration_scope(id, project_id),
  FOREIGN KEY (project_member_id, project_id) REFERENCES project_member(id, project_id),
  UNIQUE (migration_scope_id, project_member_id, role_id)
);

CREATE TABLE load_cycle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  name text NOT NULL,
  cycle_type text NOT NULL CHECK (cycle_type IN ('mock_1','mock_2','mock_3','dress_rehearsal','production','delta')),
  cycle_no integer NOT NULL DEFAULT 1,
  planned_start date,
  planned_end date,
  status_key text NOT NULL DEFAULT 'planned'
);

CREATE TABLE migration_load (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  migration_object_id uuid NOT NULL REFERENCES migration_object(id),
  wave_id uuid NOT NULL REFERENCES wave(id),
  load_cycle_id uuid NOT NULL REFERENCES load_cycle(id),
  records_extracted bigint,
  records_transformed bigint,
  records_loaded bigint,
  records_error bigint,
  records_reconciled bigint,
  started_at timestamptz,
  finished_at timestamptz,
  status_key text NOT NULL DEFAULT 'planned',
  error_summary text,
  UNIQUE (migration_object_id, wave_id, load_cycle_id)
);

CREATE TABLE reconciliation_check (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  migration_load_id uuid NOT NULL REFERENCES migration_load(id),
  report_document_id uuid REFERENCES document(id),
  checked_by uuid REFERENCES app_user(id),
  check_type text NOT NULL CHECK (check_type IN ('count','value','field','sample')),
  expected_value numeric,
  actual_value numeric,
  passed boolean,
  checked_at timestamptz
);

-- ---------------------------------------------------------------------
-- 9b. DATA MAPPING (Vorlage: Mapping Sheet mit Deckblatt, Mapping-Zeilen und Key-Listen)
-- Kopf = Deckblatt (Identification), Version = Versionstabelle mit Freigabe, Zeile = Blatt Data_Mapping.
-- tenant_id / programm_id / object_id der Excel-Spalten A-C ergeben sich aus Kopf -> Objekt -> Projekt -> Programm.
-- ---------------------------------------------------------------------
CREATE TABLE mapping_sheet (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL,
  migration_object_id uuid NOT NULL,
  interface_type_id uuid REFERENCES lookup_value(id),
  protocol_id uuid REFERENCES lookup_value(id),
  pattern_id uuid REFERENCES lookup_value(id),
  ricefw_id varchar(20),
  title text,
  tcode varchar(20),
  fiori_app varchar(20),            -- Fiori App#
  service_name text,
  url text,
  idoc_name text,                   -- IDoc Name (Basic Type)
  message_type text,
  status_key text NOT NULL DEFAULT 'draft',
  custom jsonb NOT NULL DEFAULT '{}',
  FOREIGN KEY (migration_object_id, project_id) REFERENCES migration_object(id, project_id),
  UNIQUE (id, project_id)           -- Ziel fuer Composite-FK
);

-- Versionshistorie mit Freigabe; der freigegebene Stand liegt als unveraenderlicher Export im Dokumentenspeicher.
CREATE TABLE mapping_sheet_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  mapping_sheet_id uuid NOT NULL REFERENCES mapping_sheet(id),
  author_user_id uuid REFERENCES app_user(id),
  approved_by_user_id uuid REFERENCES app_user(id),
  snapshot_version_id uuid REFERENCES document_version(id),
  version_label varchar(10) NOT NULL,   -- 1, 1.1, 2 ...
  version_date date,
  revision_notes text,
  approved_date date,
  is_current boolean NOT NULL DEFAULT false,
  UNIQUE (mapping_sheet_id, version_label)
);

-- Eine Zeile = eine Zuordnung Quellfeld -> Zielfeld. site_ref_id NULL = gilt fuer alle Standorte.
CREATE TABLE mapping_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL,
  mapping_sheet_id uuid NOT NULL,
  site_ref_id uuid,
  line_no integer NOT NULL,
  target_section text,              -- Abschnitt/Block, z.B. BASIC DATA
  -- Legacy-/Quellsystem
  source_system_id uuid,
  source_table text,
  source_field text,
  source_field_name text,
  source_data_type text,
  source_field_length integer,
  source_field_decimals integer,
  extraction_rule text,
  source_sample text,
  -- Transformation
  transformation_type_id uuid REFERENCES lookup_value(id),
  transformation_logic text,
  mapping_rule_id uuid REFERENCES lookup_value(id),
  validation_rule text,
  -- SAP-Zielfelder
  target_system_id uuid,
  target_table text,
  target_field text,
  target_field_name text,
  target_data_type text,
  target_field_length integer,
  target_field_decimals integer,
  field_usage_id uuid REFERENCES lookup_value(id),
  business_required boolean,
  organization_level text,
  data_classification_id uuid REFERENCES lookup_value(id),
  sample_value text,
  technical_table text,             -- Technical Association/Table/Segment Name (aus finaler API/Datei/IDoc)
  technical_field text,             -- Technical Field Name
  -- Weitere
  assumption text,
  dependency text,                  -- z.B. Pruef-/Customizing-Tabelle
  custom jsonb NOT NULL DEFAULT '{}',
  -- Notes und Comments der Vorlage: record_note / record_comment mit entity_type = 'mapping_line'
  FOREIGN KEY (mapping_sheet_id, project_id) REFERENCES mapping_sheet(id, project_id),
  FOREIGN KEY (site_ref_id, project_id) REFERENCES site(id, project_id),
  FOREIGN KEY (source_system_id, project_id) REFERENCES system(id, project_id),
  FOREIGN KEY (target_system_id, project_id) REFERENCES system(id, project_id),
  UNIQUE (mapping_sheet_id, line_no)
);

-- ---------------------------------------------------------------------
-- 10. CUTOVER
-- ---------------------------------------------------------------------
CREATE TABLE cutover_plan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  wave_id uuid REFERENCES wave(id),
  load_cycle_id uuid REFERENCES load_cycle(id),
  name text NOT NULL,
  plan_type text NOT NULL CHECK (plan_type IN ('rehearsal','production')),
  planned_start timestamptz,
  planned_end timestamptz,
  actual_start timestamptz,
  actual_end timestamptz,
  status_key text NOT NULL DEFAULT 'planned'
);

CREATE TABLE cutover_task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  cutover_plan_id uuid NOT NULL REFERENCES cutover_plan(id),
  parent_task_id uuid REFERENCES cutover_task(id),
  workstream_id uuid REFERENCES workstream(id),
  owner_user_id uuid REFERENCES app_user(id),
  system_connection_id uuid REFERENCES system_connection(id),
  runbook_document_id uuid REFERENCES document(id),
  seq_no integer NOT NULL,
  title text NOT NULL,
  planned_start timestamptz,
  planned_duration_min integer,
  actual_start timestamptz,
  actual_end timestamptz,
  is_critical_path boolean NOT NULL DEFAULT false,
  status_key text NOT NULL DEFAULT 'planned'
);

CREATE TABLE cutover_task_dependency (
  predecessor_id uuid NOT NULL REFERENCES cutover_task(id),
  successor_id uuid NOT NULL REFERENCES cutover_task(id),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  dep_type text NOT NULL DEFAULT 'FS' CHECK (dep_type IN ('FS','SS','FF','SF')),
  PRIMARY KEY (predecessor_id, successor_id)
);

-- ---------------------------------------------------------------------
-- 11. AUDIT (append-only, ggf. nach Monat partitionieren)
-- ---------------------------------------------------------------------
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  actor_user_id uuid REFERENCES app_user(id),
  actor_org_id uuid REFERENCES organisation(id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  before_state jsonb,
  after_state jsonb,
  ip_address text
);

-- ---------------------------------------------------------------------
-- 11b. NOTIZEN UND KOMMENTARE (fuer jeden Datensatz; entity_id verweist polymorph auf die id der Zieltabelle, entity_type nennt die Tabelle)
-- ---------------------------------------------------------------------
-- Notiz: genau eine pro Datensatz (Langtext)
CREATE TABLE record_note (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,            -- id des Datensatzes, z.B. migration_object, migration_scope, ...
  body text NOT NULL,
  visibility text NOT NULL DEFAULT 'internal',
  updated_by uuid REFERENCES app_user(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_type, entity_id)
);

-- Kommentar: beliebig viele pro Datensatz, je mit Zeitstempel, Autor und Text
CREATE TABLE record_comment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  author_user_id uuid NOT NULL REFERENCES app_user(id),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,            -- id des Datensatzes, z.B. migration_object, migration_scope, ...
  body text NOT NULL,
  visibility text NOT NULL DEFAULT 'internal',  -- internal | customer | partner | all_members (externe Sichtbarkeit!)
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz
);

-- ---------------------------------------------------------------------
-- INDIZES (Auswahl)
-- ---------------------------------------------------------------------
CREATE INDEX idx_project_tenant ON project(tenant_id, programme_id);
CREATE INDEX idx_member_user ON project_member(user_id, project_id);
CREATE INDEX idx_deliverable_project ON deliverable(project_id, wave_id, status_key);
CREATE INDEX idx_raid_project ON raid_item(project_id, item_type, status_key);
CREATE INDEX idx_load_matrix ON migration_load(wave_id, load_cycle_id);
CREATE INDEX idx_doc_link_entity ON document_link(entity_type, entity_id);
CREATE INDEX idx_grant_entity ON visibility_grant(entity_type, entity_id);
CREATE INDEX idx_audit_entity ON audit_log(tenant_id, entity_type, entity_id, occurred_at);

CREATE INDEX idx_comment_entity ON record_comment(entity_id, created_at);
CREATE INDEX idx_scope_matrix ON migration_scope(wave_id, migration_object_id, site_ref_id);
CREATE INDEX idx_scope_assignment_member ON migration_scope_assignment(project_member_id);
CREATE INDEX idx_mapping_line_target ON mapping_line(target_table, target_field);
CREATE INDEX idx_mapping_line_site ON mapping_line(site_ref_id);
CREATE UNIQUE INDEX uq_mapping_current_version ON mapping_sheet_version(mapping_sheet_id) WHERE is_current;
CREATE INDEX idx_assignment_member ON migration_object_assignment(project_member_id);
CREATE INDEX idx_cfv_entity ON custom_field_value(entity_id);

-- ---------------------------------------------------------------------
-- 12. VIEWS FUER BERICHTE
-- ---------------------------------------------------------------------
-- Lange Form: eine Zeile pro Objekt und zugewiesener Person (Basis fuer jede Pivot-Auswertung)
CREATE VIEW v_migration_object_assignment AS
SELECT mo.tenant_id, mo.project_id, mo.id AS migration_object_uuid, mo.object_id, mo.object_name,
       r.key AS role_key, r.name AS role_name,
       u.display_name AS person, u.email,
       pm.valid_from, pm.valid_to,
       (coalesce(pm.valid_from, '-infinity') <= current_date
        AND coalesce(pm.valid_to, 'infinity') >= current_date) AS is_current
FROM migration_object mo
JOIN migration_object_assignment a ON a.migration_object_id = mo.id
JOIN project_member pm ON pm.id = a.project_member_id
JOIN role r ON r.id = a.role_id
JOIN app_user u ON u.id = pm.user_id;

-- Pivot-Beispiel: Rollen als Spalten (hier FDO und BDO). Weitere Rollen = weitere FILTER-Spalten;
-- spaeter dynamisch aus role.key erzeugbar (Funktion oder im BI-Modell).
CREATE VIEW v_migration_object_roles AS
SELECT tenant_id, project_id, object_id, object_name,
       string_agg(person, ', ' ORDER BY person) FILTER (WHERE role_key = 'FDO') AS fdo,
       string_agg(person, ', ' ORDER BY person) FILTER (WHERE role_key = 'BDO') AS bdo
FROM v_migration_object_assignment
WHERE is_current
GROUP BY tenant_id, project_id, object_id, object_name;

-- Pivot-Beispiel fuer Attribute: ein Attribut = eine Spalte (key = 'wave_scope' usw.)
CREATE VIEW v_migration_object_attributes AS
SELECT mo.tenant_id, mo.project_id, mo.object_id, mo.object_name,
       max(v.value_text)   FILTER (WHERE d.key = 'data_volume_class') AS data_volume_class,
       max(v.value_number) FILTER (WHERE d.key = 'source_record_count') AS source_record_count,
       max(v.value_date)   FILTER (WHERE d.key = 'cleansing_deadline') AS cleansing_deadline
FROM migration_object mo
LEFT JOIN custom_field_value v ON v.entity_id = mo.id
LEFT JOIN custom_field_def d ON d.id = v.custom_field_def_id AND d.entity_type = 'migration_object'
GROUP BY mo.tenant_id, mo.project_id, mo.object_id, mo.object_name;

-- Scope-Zuweisungen in langer Form (eine Zeile pro Scope-Eintrag und Person)
CREATE VIEW v_migration_scope_assignment AS
SELECT a.migration_scope_id, a.project_id, r.key AS role_key, r.name AS role_name,
       u.display_name AS person, u.email,
       (coalesce(pm.valid_from, '-infinity') <= current_date
        AND coalesce(pm.valid_to, 'infinity') >= current_date) AS is_current
FROM migration_scope_assignment a
JOIN project_member pm ON pm.id = a.project_member_id
JOIN role r ON r.id = a.role_id
JOIN app_user u ON u.id = pm.user_id;

-- Scope-Uebersicht je Welle: Objekt x Standort x Quelle mit Scope, Volumen und Rollen als Spalten (FDO, BDO)
CREATE VIEW v_migration_scope_overview AS
SELECT s.tenant_id, s.project_id, w.sequence_no AS wave_no, w.name AS wave_name,
       mo.object_id, mo.object_name,
       st.site_id, st.site_name, st.country_code,
       sy.system_id AS source_system, sy.system_name AS source_system_name,
       s.scope, s.volume, r.fdo, r.bdo
FROM migration_scope s
JOIN wave w ON w.id = s.wave_id
JOIN migration_object mo ON mo.id = s.migration_object_id
JOIN site st ON st.id = s.site_ref_id
JOIN system sy ON sy.id = s.source_system_id
LEFT JOIN (
  SELECT migration_scope_id,
         string_agg(person, ', ' ORDER BY person) FILTER (WHERE role_key = 'FDO') AS fdo,
         string_agg(person, ', ' ORDER BY person) FILTER (WHERE role_key = 'BDO') AS bdo
  FROM v_migration_scope_assignment WHERE is_current GROUP BY migration_scope_id
) r ON r.migration_scope_id = s.id;

-- Kommentare als ein Langtext je Datensatz: "Zeitstempel Person: Text", chronologisch.
-- Gruppiert nach visibility; Berichte fuer externe Nutzer filtern auf erlaubte Stufen.
CREATE VIEW v_record_comment_log AS
SELECT c.tenant_id, c.entity_type, c.entity_id, c.visibility,
       count(*) AS comment_count,
       string_agg(to_char(c.created_at, 'YYYY-MM-DD HH24:MI') || ' ' || u.display_name || ': ' || c.body,
                  E'\n' ORDER BY c.created_at) AS comment_log
FROM record_comment c
JOIN app_user u ON u.id = c.author_user_id
GROUP BY c.tenant_id, c.entity_type, c.entity_id, c.visibility;

-- Export im Layout des Excel-Blatts Data_Mapping (Spaltenreihenfolge und Namen wie in der Vorlage).
-- site_id leer = gilt fuer alle Standorte. Notes/Comments aus den generischen Tabellen.
CREATE VIEW v_data_mapping_export AS
SELECT t.slug AS tenant_id, pg.code AS programm_id, mo.object_id, st.site_id,
       ssy.system_id AS source_system, l.source_table, l.source_field, l.source_field_name, l.source_data_type,
       l.source_field_length, l.source_field_decimals, l.extraction_rule, l.source_sample,
       tt.label AS transformation_type, l.transformation_logic, mr.key AS mapping_rule, mr.label AS mapping_rule_text,
       l.validation_rule,
       tsy.system_id AS target_system, l.target_table, l.target_field, l.target_field_name, l.target_data_type,
       l.target_field_length, l.target_field_decimals, fu.label AS field_usage, l.business_required,
       l.organization_level, dc.label AS data_classification, l.sample_value, l.technical_table, l.technical_field,
       l.assumption, l.dependency, n.body AS notes, cm.comments,
       l.target_section, l.line_no, l.mapping_sheet_id, l.project_id, l.tenant_id AS tenant_uuid
FROM mapping_line l
JOIN mapping_sheet ms ON ms.id = l.mapping_sheet_id
JOIN migration_object mo ON mo.id = ms.migration_object_id
JOIN project p ON p.id = l.project_id
JOIN tenant t ON t.id = l.tenant_id
LEFT JOIN programme pg ON pg.id = p.programme_id
LEFT JOIN site st ON st.id = l.site_ref_id
LEFT JOIN system ssy ON ssy.id = l.source_system_id
LEFT JOIN system tsy ON tsy.id = l.target_system_id
LEFT JOIN lookup_value tt ON tt.id = l.transformation_type_id
LEFT JOIN lookup_value mr ON mr.id = l.mapping_rule_id
LEFT JOIN lookup_value fu ON fu.id = l.field_usage_id
LEFT JOIN lookup_value dc ON dc.id = l.data_classification_id
LEFT JOIN record_note n ON n.entity_type = 'mapping_line' AND n.entity_id = l.id
LEFT JOIN LATERAL (
  SELECT string_agg(to_char(c.created_at, 'YYYY-MM-DD HH24:MI') || ' ' || u.display_name || ': ' || c.body,
                    E'\n' ORDER BY c.created_at) AS comments
  FROM record_comment c JOIN app_user u ON u.id = c.author_user_id
  WHERE c.entity_type = 'mapping_line' AND c.entity_id = l.id
) cm ON true;
