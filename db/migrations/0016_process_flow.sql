-- =====================================================================
-- 0016: Process Flow Designer – Schritte und Tasks je Migrationsvorgehen, Ausfuehrung je Load Cycle
--  * flow: Ablauf je Migrationsvorgehen (migration_approach, z. B. FILE). project_id NULL = Vorlage des Mandanten
--    (Konfigurator, nur Mandanten-Administratoren); project_id gesetzt = Kopie im Projekt (anpassbar).
--  * flow_step: Schritte (Spalten im Process Flow, z. B. Extraction, Load); flow_task: Tasks mit Team (Projektrolle),
--    Klassifizierung (Auswahlliste task_classification: M/O/C), Tool und laufender Nummer; flow_link: Verbindungen.
--  * flow_task_execution: Status eines Tasks je Load Cycle und Migrationsobjekt (Auswahlliste task_status).
--  * Rechte flows.read, flows.write (Ablauf im Projekt pflegen), flow_tasks.write (Status erfassen).
--  * Neue Standardrollen ETL_TEAM, IT, DDML (Team-Spalte der Vorlage); Vorlage "Standard" fuer FILE.
-- Schritte, Tasks und Verbindungen sind Konfiguration (wie lookup_value): Entfernen ist Loeschen, solange nichts
-- darauf verweist; Tasks mit Ausfuehrungen koennen nur deaktiviert werden. Ablauf und Ausfuehrung haben archived_at (Regel 13).
-- Menschliche Pruefung noetig (neue Tabellen, RLS, Rechte, Migration).
-- =====================================================================

-- Rolle eindeutig je Mandant ansprechbar (Composite-FK, damit Tasks nur Rollen des eigenen Mandanten nutzen)
ALTER TABLE role ADD CONSTRAINT role_id_tenant_key UNIQUE (id, tenant_id);

-- ---------------------------------------------------------------------
-- Ablauf (Vorlage oder Projektkopie)
-- ---------------------------------------------------------------------
CREATE TABLE flow (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid REFERENCES project(id),               -- NULL = Vorlage des Mandanten
  approach text NOT NULL,                               -- Schluessel der Auswahlliste migration_approach (prueft die API)
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
  source_flow_id uuid REFERENCES flow(id) ON DELETE SET NULL,   -- Vorlage, aus der die Projektkopie stammt
  created_by uuid REFERENCES app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  archived_by uuid REFERENCES app_user(id),
  UNIQUE (id, project_id)                               -- Ziel fuer Composite-FK (Regel 4)
);
-- je Mandant eine aktive Vorlage, je Projekt ein aktiver Ablauf pro Vorgehen
CREATE UNIQUE INDEX flow_template_approach ON flow (tenant_id, approach) WHERE project_id IS NULL AND archived_at IS NULL;
CREATE UNIQUE INDEX flow_project_approach ON flow (project_id, approach) WHERE project_id IS NOT NULL AND archived_at IS NULL;

CREATE TABLE flow_step (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  flow_id uuid NOT NULL REFERENCES flow(id) ON DELETE CASCADE,
  step_key varchar(20) NOT NULL CHECK (step_key <> '' AND step_key = btrim(step_key)),   -- z. B. EXTR
  name text NOT NULL CHECK (btrim(name) <> ''),
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (flow_id, step_key),
  UNIQUE (id, flow_id)
);

CREATE TABLE flow_task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  flow_id uuid NOT NULL REFERENCES flow(id) ON DELETE CASCADE,
  project_id uuid,                                      -- wie flow.project_id (Ziel fuer den Composite-FK der Ausfuehrung)
  flow_step_id uuid NOT NULL,
  task_no integer NOT NULL CHECK (task_no BETWEEN 1 AND 9999),   -- laufende Nummer (Sequence)
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
  role_id uuid,                                         -- Team = Projektrolle (z. B. FDO, BDO, ETL_TEAM)
  classification text,                                  -- Schluessel der Auswahlliste task_classification (M, O, C)
  tool text,
  is_active boolean NOT NULL DEFAULT true,
  FOREIGN KEY (flow_step_id, flow_id) REFERENCES flow_step (id, flow_id),
  FOREIGN KEY (flow_id, project_id) REFERENCES flow (id, project_id),
  FOREIGN KEY (role_id, tenant_id) REFERENCES role (id, tenant_id),
  UNIQUE (flow_id, task_no),
  UNIQUE (id, flow_id),
  UNIQUE (id, project_id)
);
CREATE INDEX idx_flow_task_step ON flow_task (flow_step_id);

CREATE TABLE flow_link (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  flow_id uuid NOT NULL REFERENCES flow(id) ON DELETE CASCADE,
  from_task_id uuid NOT NULL,
  to_task_id uuid NOT NULL,
  label text,                                           -- z. B. Go, No Go, Invalid
  FOREIGN KEY (from_task_id, flow_id) REFERENCES flow_task (id, flow_id) ON DELETE CASCADE,
  FOREIGN KEY (to_task_id, flow_id) REFERENCES flow_task (id, flow_id) ON DELETE CASCADE,
  CHECK (from_task_id <> to_task_id),
  UNIQUE (from_task_id, to_task_id)
);

-- ---------------------------------------------------------------------
-- Ausfuehrung: Status je Load Cycle, Migrationsobjekt und Task (Zeile entsteht bei der ersten Erfassung)
-- ---------------------------------------------------------------------
CREATE TABLE flow_task_execution (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  load_cycle_id uuid NOT NULL,
  migration_object_id uuid NOT NULL,
  flow_task_id uuid NOT NULL,
  status_key text NOT NULL DEFAULT 'planned',           -- Auswahlliste task_status
  planned_date date,
  actual_date date,
  note text,
  updated_by uuid REFERENCES app_user(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  archived_by uuid REFERENCES app_user(id),
  FOREIGN KEY (load_cycle_id, project_id) REFERENCES load_cycle (id, project_id),
  FOREIGN KEY (migration_object_id, project_id) REFERENCES migration_object (id, project_id),
  FOREIGN KEY (flow_task_id, project_id) REFERENCES flow_task (id, project_id),
  UNIQUE (load_cycle_id, migration_object_id, flow_task_id)
);
CREATE INDEX idx_flow_execution_run ON flow_task_execution (project_id, load_cycle_id, migration_object_id);

-- ---------------------------------------------------------------------
-- RLS (Regel 1)
-- ---------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON flow, flow_step, flow_task, flow_link, flow_task_execution TO sap_app;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['flow', 'flow_step', 'flow_task', 'flow_link', 'flow_task_execution'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant())', t);
  END LOOP;
END $$;

-- Export-View der Ausfuehrung mit lesbaren Schluesseln und Kommentar-Log (Muster 0010)
CREATE VIEW v_flow_task_execution_export WITH (security_invoker = true) AS
SELECT e.id, e.tenant_id, e.project_id, lc.load_cycle_id, mo.object_id, f.approach, s.step_key, s.name AS step_name,
       ft.task_no, ft.name AS task_name, r.key AS role_key, ft.classification, ft.tool,
       e.status_key, e.planned_date, e.actual_date, e.note, e.updated_at, e.archived_at,
       cs.comment_count, cs.last_comment_at, cs.comment_log
FROM flow_task_execution e
JOIN load_cycle lc ON lc.id = e.load_cycle_id
JOIN migration_object mo ON mo.id = e.migration_object_id
JOIN flow_task ft ON ft.id = e.flow_task_id
JOIN flow f ON f.id = ft.flow_id
JOIN flow_step s ON s.id = ft.flow_step_id
LEFT JOIN role r ON r.id = ft.role_id
LEFT JOIN v_comment_summary cs ON cs.entity_type = 'flow_task_execution' AND cs.entity_id = e.id;

-- ---------------------------------------------------------------------
-- Rechte (Regel 11)
-- ---------------------------------------------------------------------
INSERT INTO permission (key, description) VALUES
  ('flows.read',       'Process Flow (Schritte und Tasks je Vorgehen) und Ausfuehrung ansehen'),
  ('flows.write',      'Process Flow im Projekt pflegen (Schritte, Tasks, Verbindungen)'),
  ('flow_tasks.write', 'Status der Tasks je Load Cycle und Migrationsobjekt erfassen')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------
-- Auswahllisten: task_classification, task_status
-- ---------------------------------------------------------------------
CREATE FUNCTION seed_flow_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO lookup_value (id, tenant_id, list_key, key, label, sort_order) VALUES
    (gen_random_uuid(), p_tenant, 'task_classification', 'M', 'Mandatory', 1),
    (gen_random_uuid(), p_tenant, 'task_classification', 'O', 'Optional', 2),
    (gen_random_uuid(), p_tenant, 'task_classification', 'C', 'Compliance', 3),
    (gen_random_uuid(), p_tenant, 'task_status', 'planned', 'Planned', 1),
    (gen_random_uuid(), p_tenant, 'task_status', 'in_progress', 'In Progress', 2),
    (gen_random_uuid(), p_tenant, 'task_status', 'done', 'Done', 3),
    (gen_random_uuid(), p_tenant, 'task_status', 'blocked', 'Blocked', 4),
    (gen_random_uuid(), p_tenant, 'task_status', 'skipped', 'Not Relevant', 5)
  ON CONFLICT (tenant_id, list_key, key) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_flow_lookups(uuid) FROM PUBLIC;

ALTER FUNCTION seed_default_lookups(uuid) RENAME TO seed_default_lookups_0014;
REVOKE EXECUTE ON FUNCTION seed_default_lookups_0014(uuid) FROM PUBLIC;
CREATE FUNCTION seed_default_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_default_lookups_0014(p_tenant);
  PERFORM seed_flow_lookups(p_tenant);
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_lookups(uuid) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- Standardrollen: zusaetzlich ETL_TEAM, IT, DDML (Team-Spalte der Vorlage); flow_tasks.write fuer die Fachrollen
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION seed_default_role_permissions(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO role (id, tenant_id, key, name, description, external_allowed) VALUES
    (gen_random_uuid(), p_tenant, 'ADMIN',           'Administrator',        'Verwaltet Konfiguration und Benutzer', false),
    (gen_random_uuid(), p_tenant, 'PROJECT_MANAGER', 'Projektleiter',        'Steuert Projekt, Wellen und Freigaben', false),
    (gen_random_uuid(), p_tenant, 'FDO',             'Functional Data Owner','Fachlich verantwortlich fuer ein Migrationsobjekt', true),
    (gen_random_uuid(), p_tenant, 'BDO',             'Business Data Owner',  'Fachbereichsverantwortung fuer die Daten', true),
    (gen_random_uuid(), p_tenant, 'VIEWER',          'Betrachter',           'Nur lesender Zugriff', true),
    (gen_random_uuid(), p_tenant, 'ETL_TEAM',        'ETL Team',             'Extraktion und Transformation der Daten', true),
    (gen_random_uuid(), p_tenant, 'IT',              'IT',                   'Technische Ausfuehrung (z. B. Extraktions-Jobs)', false),
    (gen_random_uuid(), p_tenant, 'DDML',            'DDML',                 'Steuert Cutover-Aufgaben der Datenmigration', false)
  ON CONFLICT (tenant_id, key) DO NOTHING;

  INSERT INTO role_permission (role_id, permission_id)
  SELECT r.id, p.id
  FROM role r
  JOIN permission p ON
        r.key = 'ADMIN'
     OR (r.key = 'PROJECT_MANAGER' AND p.key <> 'archive.manage')
     OR (r.key IN ('FDO', 'BDO', 'VIEWER', 'ETL_TEAM', 'IT', 'DDML') AND p.key LIKE '%.read')
     OR (r.key = 'FDO' AND p.key IN ('scope.write', 'mapping.write'))
     OR (r.key IN ('FDO', 'BDO') AND p.key IN ('comments.write', 'documents.write'))
     OR (r.key IN ('FDO', 'BDO', 'ETL_TEAM', 'IT', 'DDML') AND p.key = 'flow_tasks.write')
  WHERE r.tenant_id = p_tenant AND r.key IN ('ADMIN', 'PROJECT_MANAGER', 'FDO', 'BDO', 'VIEWER', 'ETL_TEAM', 'IT', 'DDML')
  ON CONFLICT DO NOTHING;

  UPDATE role SET object_column = true WHERE tenant_id = p_tenant AND key IN ('FDO', 'BDO');
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_role_permissions(uuid) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- Vorlage "Standard" fuer das Vorgehen FILE (Data Migration Load Steps – S/4HANA – Standard)
-- Verbindungen: Tasks in der Reihenfolge der Nummern; im Designer anpassbar. Nichts tun, wenn es schon eine Vorlage gibt.
-- ---------------------------------------------------------------------
CREATE FUNCTION seed_default_flow_templates(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  f uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM flow WHERE tenant_id = p_tenant AND project_id IS NULL AND approach = 'FILE' AND archived_at IS NULL) THEN
    RETURN;
  END IF;
  f := gen_random_uuid();
  INSERT INTO flow (id, tenant_id, approach, name, description)
  VALUES (f, p_tenant, 'FILE', 'Standard', 'Data Migration Load Steps - S/4HANA - Standard (File Upload with Migration Cockpit)');

  INSERT INTO flow_step (id, tenant_id, flow_id, step_key, name, sort_order)
  SELECT gen_random_uuid(), p_tenant, f, s.k, s.n, s.o
  FROM (VALUES ('PREP', 'Preparation', 1), ('EXTR', 'Extraction', 2), ('CONS', 'Construction', 3), ('TRANS', 'Transformation', 4),
               ('VALID', 'Validation', 5), ('PRE', 'Pre Load', 6), ('LOAD', 'Load', 7), ('POST', 'Post Load', 8), ('SIGN', 'Sign Off', 9)) AS s(k, n, o);

  INSERT INTO flow_task (id, tenant_id, flow_id, project_id, flow_step_id, task_no, name, role_id, classification, tool)
  SELECT gen_random_uuid(), p_tenant, f, NULL, st.id, x.no, x.name, r.id, x.cls, x.tool
  FROM (VALUES
    (1,  'PREP',  'Build complete and Transformation ready',               'ETL_TEAM', 'O', NULL),
    (2,  'PREP',  'X-Ref. (Value Mappings) confirmed',                     'FDO',      'O', 'Excel'),
    (3,  'PREP',  'Initiate cutover tasks',                                'DDML',     'O', NULL),
    (4,  'EXTR',  'Execute Extract Job and save file',                     'IT',       'M', NULL),
    (5,  'CONS',  'Construct data',                                        'FDO',      'O', NULL),
    (6,  'TRANS', 'Execute Transformation Activities',                     'ETL_TEAM', 'M', NULL),
    (7,  'TRANS', 'Populate X-Ref tables (Master to Transaction Data)',    NULL,       'O', NULL),
    (8,  'TRANS', 'Complete match and merge (Master Data)',                'FDO',      'O', NULL),
    (9,  'VALID', 'Create Data Validation file',                           'ETL_TEAM', 'O', NULL),
    (10, 'VALID', 'Review and fix invalid data',                           'BDO',      'O', NULL),
    (11, 'PRE',   'Check Extraction, Transformation rules',                'FDO',      'M', NULL),
    (12, 'PRE',   'Populate Ready to Load file',                           'FDO',      'M', '.xml file'),
    (13, 'PRE',   'Sample data (DVS - Step 1)',                            'FDO',      'C', 'Excel'),
    (14, 'PRE',   'Perform Pre Load Verification',                         'BDO',      'M', NULL),
    (15, 'PRE',   'Generate and upload DMW',                               'FDO',      'C', '.pdf file'),
    (16, 'PRE',   'Initiate and Sign off DMW in eDMS',                     'FDO',      'C', 'eDMS System'),
    (17, 'PRE',   'Send email confirmation to proceed with the Load',      'FDO',      'C', 'email Outlook'),
    (18, 'LOAD',  'Execute Load activity using Migration Cockpit (DVS 2)', 'FDO',      'M', 'SAP Migration Cockpit'),
    (19, 'POST',  'Consistency check, record count (DVS 3)',               'FDO',      'M', NULL),
    (20, 'POST',  'Perform Post Load Verification (DVS 4)',                'BDO',      'M', 'SAP Cloud-ALM'),
    (21, 'SIGN',  'Signoff by BDO (DVS 4)',                                'BDO',      'C', NULL)
  ) AS x(no, step, name, role_key, cls, tool)
  JOIN flow_step st ON st.flow_id = f AND st.step_key = x.step
  LEFT JOIN role r ON r.tenant_id = p_tenant AND r.key = x.role_key;

  INSERT INTO flow_link (id, tenant_id, flow_id, from_task_id, to_task_id)
  SELECT gen_random_uuid(), p_tenant, f, a.id, b.id
  FROM flow_task a JOIN flow_task b ON b.flow_id = a.flow_id AND b.task_no = a.task_no + 1
  WHERE a.flow_id = f;
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_flow_templates(uuid) FROM PUBLIC;

-- Bestehende Mandanten: Auswahllisten, Rollen und Rechte, Vorlage (Mandant je Durchlauf, FORCE RLS)
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    PERFORM seed_flow_lookups(t.id);
    -- neue Rollen; Rechte nur fuer die neuen Bereiche ergaenzen (bestehende Zuordnungen bleiben unveraendert)
    INSERT INTO role (id, tenant_id, key, name, description, external_allowed) VALUES
      (gen_random_uuid(), t.id, 'ETL_TEAM', 'ETL Team', 'Extraktion und Transformation der Daten', true),
      (gen_random_uuid(), t.id, 'IT',       'IT',       'Technische Ausfuehrung (z. B. Extraktions-Jobs)', false),
      (gen_random_uuid(), t.id, 'DDML',     'DDML',     'Steuert Cutover-Aufgaben der Datenmigration', false)
    ON CONFLICT (tenant_id, key) DO NOTHING;
    INSERT INTO role_permission (role_id, permission_id)
    SELECT r.id, p.id FROM role r JOIN permission p ON
          (r.key IN ('ADMIN', 'PROJECT_MANAGER') AND p.key IN ('flows.read', 'flows.write', 'flow_tasks.write'))
       OR (r.key IN ('FDO', 'BDO', 'VIEWER') AND p.key = 'flows.read')
       OR (r.key IN ('FDO', 'BDO', 'ETL_TEAM', 'IT', 'DDML') AND p.key = 'flow_tasks.write')
       OR (r.key IN ('ETL_TEAM', 'IT', 'DDML') AND p.key LIKE '%.read')
    WHERE r.tenant_id = t.id
    ON CONFLICT DO NOTHING;
    PERFORM seed_default_flow_templates(t.id);
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
