-- =====================================================================
-- 0012: Feste Auswahlwerte als Auswahllisten, Workstreams, Prozesse, Load Cycles, ID-Laenge
--  1. Bisher fest eingebaute Werte (CHECK) werden Auswahllisten in lookup_value (Regel 5). Die Spalten behalten
--     den Schluessel als Text (wie status_key); die API prueft gegen die aktiven Werte der Liste.
--  2. Workstream: fachlicher Schluessel workstream_id, Name, Owner (Projektmitglied), Zuordnung weiterer
--     Projektmitglieder (workstream_member, 1:n; die Rolle kommt aus der Mitgliedschaft).
--  3. Prozess (process) je Projekt mit Standardprozessen (RTR, PTP, ...).
--  4. Load Cycle: fachlicher Schluessel load_cycle_id, Beschreibung, Reihenfolge, Ziel; Typ als Auswahlliste.
--  5. Fachliche Schluessel hoechstens 10 Zeichen (Wave-ID bisher 20).
-- Wie bei wave.wave_id heissen die fachlichen Schluessel workstream_id, process_id und load_cycle_id;
-- Fremdschluessel auf diese Tabellen heissen weiterhin <tabelle>_id (UUID).
-- Neue Tabellen mit tenant_id, RLS-Policy und Fall in db/tests/rls.sql (Regel 1); Papierkorb-Spalten (Regel 13).
-- Menschliche Pruefung noetig (Autorisierung, RLS, Migration).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Feste Werte -> Auswahllisten
-- ---------------------------------------------------------------------
ALTER TABLE organisation     DROP CONSTRAINT organisation_org_type_check;
ALTER TABLE project          DROP CONSTRAINT project_landscape_type_check;
ALTER TABLE system           DROP CONSTRAINT system_system_type_check;
ALTER TABLE site             DROP CONSTRAINT site_unit_level_check;
ALTER TABLE migration_object DROP CONSTRAINT migration_object_approach_check;
ALTER TABLE migration_scope  DROP CONSTRAINT migration_scope_scope_check;
ALTER TABLE load_cycle       DROP CONSTRAINT load_cycle_cycle_type_check;

-- Werte wie bisher; Schluessel = bisheriger Wert, damit bestehende Daten gueltig bleiben.
CREATE FUNCTION seed_fixed_value_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO lookup_value (id, tenant_id, list_key, key, label, sort_order) VALUES
    (gen_random_uuid(), p_tenant, 'org_type', 'owner', 'Owner (internal)', 0),
    (gen_random_uuid(), p_tenant, 'org_type', 'customer', 'Customer', 1),
    (gen_random_uuid(), p_tenant, 'org_type', 'si_partner', 'SI Partner', 2),
    (gen_random_uuid(), p_tenant, 'org_type', 'subcontractor', 'Subcontractor', 3),
    (gen_random_uuid(), p_tenant, 'org_type', 'vendor', 'Vendor', 4),
    (gen_random_uuid(), p_tenant, 'landscape_type', 'greenfield', 'Greenfield', 0),
    (gen_random_uuid(), p_tenant, 'landscape_type', 'brownfield', 'Brownfield', 1),
    (gen_random_uuid(), p_tenant, 'landscape_type', 'bluefield', 'Bluefield', 2),
    (gen_random_uuid(), p_tenant, 'landscape_type', 'hybrid', 'Hybrid', 3),
    (gen_random_uuid(), p_tenant, 'landscape_type', 'rise', 'RISE', 4),
    (gen_random_uuid(), p_tenant, 'project_status', 'planned', 'Planned', 0),
    (gen_random_uuid(), p_tenant, 'project_status', 'active', 'Active', 1),
    (gen_random_uuid(), p_tenant, 'project_status', 'on_hold', 'On Hold', 2),
    (gen_random_uuid(), p_tenant, 'project_status', 'closed', 'Closed', 3),
    (gen_random_uuid(), p_tenant, 'wave_status', 'planned', 'Planned', 0),
    (gen_random_uuid(), p_tenant, 'wave_status', 'active', 'Active', 1),
    (gen_random_uuid(), p_tenant, 'wave_status', 'done', 'Done', 2),
    (gen_random_uuid(), p_tenant, 'wave_status', 'cancelled', 'Cancelled', 3),
    (gen_random_uuid(), p_tenant, 'object_status', 'open', 'Open', 0),
    (gen_random_uuid(), p_tenant, 'object_status', 'in_progress', 'In Progress', 1),
    (gen_random_uuid(), p_tenant, 'object_status', 'done', 'Done', 2),
    (gen_random_uuid(), p_tenant, 'mapping_status', 'draft', 'Draft', 0),
    (gen_random_uuid(), p_tenant, 'mapping_status', 'in_review', 'In Review', 1),
    (gen_random_uuid(), p_tenant, 'mapping_status', 'approved', 'Approved', 2),
    (gen_random_uuid(), p_tenant, 'load_cycle_status', 'planned', 'Planned', 0),
    (gen_random_uuid(), p_tenant, 'load_cycle_status', 'running', 'Running', 1),
    (gen_random_uuid(), p_tenant, 'load_cycle_status', 'done', 'Done', 2),
    (gen_random_uuid(), p_tenant, 'load_cycle_type', 'mock_1', 'Mock 1', 0),
    (gen_random_uuid(), p_tenant, 'load_cycle_type', 'mock_2', 'Mock 2', 1),
    (gen_random_uuid(), p_tenant, 'load_cycle_type', 'mock_3', 'Mock 3', 2),
    (gen_random_uuid(), p_tenant, 'load_cycle_type', 'dress_rehearsal', 'Dress Rehearsal', 3),
    (gen_random_uuid(), p_tenant, 'load_cycle_type', 'production', 'Production', 4),
    (gen_random_uuid(), p_tenant, 'load_cycle_type', 'delta', 'Delta', 5),
    (gen_random_uuid(), p_tenant, 'system_type', 'source', 'Source', 0),
    (gen_random_uuid(), p_tenant, 'system_type', 'target', 'Target', 1),
    (gen_random_uuid(), p_tenant, 'system_type', 'staging', 'Staging', 2),
    (gen_random_uuid(), p_tenant, 'system_type', 'other', 'Other', 3),
    (gen_random_uuid(), p_tenant, 'unit_level', 'site', 'Site', 0),
    (gen_random_uuid(), p_tenant, 'unit_level', 'country', 'Country', 1),
    (gen_random_uuid(), p_tenant, 'scope_value', 'yes', 'Yes', 0),
    (gen_random_uuid(), p_tenant, 'scope_value', 'no', 'No', 1),
    (gen_random_uuid(), p_tenant, 'scope_value', 'tbd', 'TBD', 2),
    (gen_random_uuid(), p_tenant, 'migration_approach', 'cockpit_staging', 'Migration Cockpit (Staging)', 0),
    (gen_random_uuid(), p_tenant, 'migration_approach', 'cockpit_direct', 'Migration Cockpit (Direct Transfer)', 1),
    (gen_random_uuid(), p_tenant, 'migration_approach', 'custom', 'Custom', 2),
    (gen_random_uuid(), p_tenant, 'migration_approach', 'manual', 'Manual', 3)
  ON CONFLICT (tenant_id, list_key, key) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_fixed_value_lookups(uuid) FROM PUBLIC;

ALTER FUNCTION seed_default_lookups(uuid) RENAME TO seed_default_lookups_0011;
REVOKE EXECUTE ON FUNCTION seed_default_lookups_0011(uuid) FROM PUBLIC;
CREATE FUNCTION seed_default_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_default_lookups_0011(p_tenant);
  PERFORM seed_fixed_value_lookups(p_tenant);
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_lookups(uuid) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- 5. Fachliche Schluessel hoechstens 10 Zeichen (Wave-ID war varchar(20); als Pruefung, weil Export-Views die Spalte nutzen)
-- ---------------------------------------------------------------------
ALTER TABLE wave ADD CONSTRAINT wave_wave_id_length CHECK (char_length(wave_id) <= 10);

-- ---------------------------------------------------------------------
-- 2. Workstream
-- Die Tabelle wurde bisher nicht beschrieben; bei vorhandenen Zeilen bricht die Migration ggf. bewusst ab.
-- ---------------------------------------------------------------------
ALTER TABLE workstream RENAME COLUMN code TO workstream_id;
ALTER TABLE workstream RENAME COLUMN name TO workstream_name;
ALTER TABLE workstream RENAME COLUMN lead_user_id TO owner_user_id;   -- Owner: Benutzer, der Projektmitglied ist (prueft die API)
ALTER TABLE workstream
  ALTER COLUMN workstream_id TYPE varchar(10),
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archived_by uuid REFERENCES app_user(id),
  ADD CONSTRAINT workstream_workstream_id_form CHECK (workstream_id <> '' AND workstream_id = btrim(workstream_id)),
  ADD CONSTRAINT workstream_project_key UNIQUE (project_id, workstream_id),
  ADD CONSTRAINT workstream_id_project_key UNIQUE (id, project_id);   -- Ziel fuer Composite-FK (Regel 4)

-- Zuordnung 1:n: Projektmitglieder (mit ihrer Rolle aus der Mitgliedschaft) an einem Workstream
CREATE TABLE workstream_member (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  workstream_id uuid NOT NULL,
  project_member_id uuid NOT NULL,
  created_by uuid REFERENCES app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workstream_id, project_id) REFERENCES workstream (id, project_id),
  FOREIGN KEY (project_member_id, project_id) REFERENCES project_member (id, project_id) ON DELETE CASCADE,
  UNIQUE (workstream_id, project_member_id)
);
CREATE INDEX idx_workstream_member_project ON workstream_member (project_id, workstream_id);

-- ---------------------------------------------------------------------
-- 3. Prozess je Projekt
-- ---------------------------------------------------------------------
CREATE TABLE process (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  process_id varchar(10) NOT NULL CHECK (process_id <> '' AND process_id = btrim(process_id)),   -- fachlicher Schluessel, z. B. RTR
  process_name text NOT NULL,
  custom jsonb NOT NULL DEFAULT '{}',
  archived_at timestamptz,
  archived_by uuid REFERENCES app_user(id),
  UNIQUE (project_id, process_id),
  UNIQUE (id, project_id)            -- Ziel fuer Composite-FK
);

-- ---------------------------------------------------------------------
-- 4. Load Cycle
-- Die Tabelle wurde bisher nicht beschrieben; bei vorhandenen Zeilen bricht die Migration hier bewusst ab.
-- ---------------------------------------------------------------------
ALTER TABLE load_cycle
  ADD COLUMN load_cycle_id varchar(10) NOT NULL CHECK (load_cycle_id <> '' AND load_cycle_id = btrim(load_cycle_id)),
  ADD COLUMN description text,
  ADD COLUMN sort_order integer,
  ADD COLUMN goal text,
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archived_by uuid REFERENCES app_user(id),
  ALTER COLUMN cycle_type DROP NOT NULL,   -- Auswahlliste load_cycle_type, optional
  ADD CONSTRAINT load_cycle_project_key UNIQUE (project_id, load_cycle_id),
  ADD CONSTRAINT load_cycle_id_project_key UNIQUE (id, project_id),
  ADD CONSTRAINT load_cycle_dates CHECK (planned_end IS NULL OR planned_start IS NULL OR planned_end >= planned_start);

-- ---------------------------------------------------------------------
-- RLS fuer die neuen Tabellen (Regel 1)
-- ---------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON workstream_member, process TO sap_app;
ALTER TABLE workstream_member ENABLE ROW LEVEL SECURITY;
ALTER TABLE workstream_member FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON workstream_member USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
ALTER TABLE process ENABLE ROW LEVEL SECURITY;
ALTER TABLE process FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON process USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());

-- ---------------------------------------------------------------------
-- Rechte: neue Bereiche (Regel 11). Standardrollen fuer neue Mandanten: seed_default_role_permissions
-- gibt admin/project_manager alle Rechte und FDO/BDO/viewer alle *.read – keine Aenderung der Funktion noetig.
-- ---------------------------------------------------------------------
INSERT INTO permission (key, description) VALUES
  ('workstreams.read',  'Workstreams ansehen'),
  ('workstreams.write', 'Workstreams anlegen und aendern, Mitglieder zuordnen'),
  ('processes.read',    'Prozesse ansehen'),
  ('processes.write',   'Prozesse anlegen und aendern'),
  ('load_cycles.read',  'Load Cycles ansehen'),
  ('load_cycles.write', 'Load Cycles anlegen und aendern')
ON CONFLICT (key) DO NOTHING;

-- Standardprozesse eines Projekts (auch von der API beim Anlegen eines Projekts verwendet, siehe DEFAULT_PROCESSES)
CREATE FUNCTION seed_default_processes(p_tenant uuid, p_project uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO process (id, tenant_id, project_id, process_id, process_name) VALUES
    (gen_random_uuid(), p_tenant, p_project, 'RTR', 'Record To Report'),
    (gen_random_uuid(), p_tenant, p_project, 'PTP', 'Procure To Pay'),
    (gen_random_uuid(), p_tenant, p_project, 'MFE', 'Manufacturing Execution'),
    (gen_random_uuid(), p_tenant, p_project, 'MTR', 'Maintain To Retire'),
    (gen_random_uuid(), p_tenant, p_project, 'OTC', 'Order To Cash'),
    (gen_random_uuid(), p_tenant, p_project, 'IBP', 'Demand Planning'),
    (gen_random_uuid(), p_tenant, p_project, 'MFP', 'Manufacturing Planning'),
    (gen_random_uuid(), p_tenant, p_project, 'HTR', 'Hire To Retire')
  ON CONFLICT (project_id, process_id) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_processes(uuid, uuid) FROM PUBLIC;

-- Bestehende Mandanten: Auswahllisten, Rechte der Standardrollen, Standardprozesse je Projekt (Mandant je Durchlauf, FORCE RLS)
DO $$
DECLARE t record; p record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    PERFORM seed_fixed_value_lookups(t.id);
    INSERT INTO role_permission (role_id, permission_id)
    SELECT r.id, pm.id
    FROM role r
    JOIN permission pm ON pm.key IN ('workstreams.read', 'workstreams.write', 'processes.read', 'processes.write', 'load_cycles.read', 'load_cycles.write')
    WHERE r.tenant_id = t.id
      AND (r.key IN ('admin', 'project_manager') OR (r.key IN ('FDO', 'BDO', 'viewer') AND pm.key LIKE '%.read'))
    ON CONFLICT DO NOTHING;
    FOR p IN SELECT id FROM project WHERE tenant_id = t.id LOOP
      PERFORM seed_default_processes(t.id, p.id);
    END LOOP;
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;

-- ---------------------------------------------------------------------
-- Export-Views mit Kommentar-Log (Muster 0010)
-- ---------------------------------------------------------------------
CREATE VIEW v_workstream_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM workstream t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'workstream' AND cs.entity_id = t.id;

CREATE VIEW v_process_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM process t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'process' AND cs.entity_id = t.id;

CREATE VIEW v_load_cycle_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM load_cycle t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'load_cycle' AND cs.entity_id = t.id;
