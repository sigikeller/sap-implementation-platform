-- Process Flow (Migration 0016): Vorlage, Projektgrenzen per Composite-FK, Eindeutigkeit, Rechte der Standardrollen.
-- Laeuft in einer Transaktion, schreibt nichts dauerhaft.
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES ('cccccccc-7000-7000-8000-000000000001', 'F', 'flows-test');
SELECT set_config('app.tenant_id', 'cccccccc-7000-7000-8000-000000000001', true);
SELECT seed_default_role_permissions('cccccccc-7000-7000-8000-000000000001');
SELECT seed_default_lookups('cccccccc-7000-7000-8000-000000000001');
SELECT seed_default_flow_templates('cccccccc-7000-7000-8000-000000000001');
SELECT seed_default_flow_templates('cccccccc-7000-7000-8000-000000000001');   -- zweiter Aufruf tut nichts

INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('cccccccc-7000-7000-8000-0000000000b1', 'cccccccc-7000-7000-8000-000000000001', 'F1', 'Projekt 1', 'greenfield'),
  ('cccccccc-7000-7000-8000-0000000000b2', 'cccccccc-7000-7000-8000-000000000001', 'F2', 'Projekt 2', 'greenfield');
INSERT INTO load_cycle (id, tenant_id, project_id, load_cycle_id, name) VALUES
  ('cccccccc-7000-7000-8000-0000000000c1', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b1', 'MOCK1', 'Mock 1'),
  ('cccccccc-7000-7000-8000-0000000000c2', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b2', 'MOCK1', 'Mock 1');
INSERT INTO migration_object (id, tenant_id, project_id, object_id, object_name, approach) VALUES
  ('cccccccc-7000-7000-8000-0000000000d1', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b1', 'GLA', 'GL', 'FILE');
INSERT INTO flow (id, tenant_id, project_id, approach, name) VALUES
  ('cccccccc-7000-7000-8000-0000000000e1', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b1', 'FILE', 'Standard'),
  ('cccccccc-7000-7000-8000-0000000000e2', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b2', 'FILE', 'Standard');
INSERT INTO flow_step (id, tenant_id, flow_id, step_key, name) VALUES
  ('cccccccc-7000-7000-8000-0000000000f1', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000e1', 'LOAD', 'Load'),
  ('cccccccc-7000-7000-8000-0000000000f2', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000e2', 'LOAD', 'Load');
INSERT INTO flow_task (id, tenant_id, flow_id, project_id, flow_step_id, task_no, name) VALUES
  ('cccccccc-7000-7000-8000-0000000000a1', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000e1', 'cccccccc-7000-7000-8000-0000000000b1', 'cccccccc-7000-7000-8000-0000000000f1', 1, 'Migrate'),
  ('cccccccc-7000-7000-8000-0000000000a2', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000e2', 'cccccccc-7000-7000-8000-0000000000b2', 'cccccccc-7000-7000-8000-0000000000f2', 1, 'Migrate');

SET LOCAL ROLE sap_app;

DO $$
DECLARE n int;
BEGIN
  -- Vorlage Standard (FILE): 9 Schritte, 21 Tasks, 20 Verbindungen, Teams als Rollen
  SELECT count(*) INTO n FROM flow WHERE project_id IS NULL AND approach = 'FILE'; IF n <> 1 THEN RAISE EXCEPTION 'Vorlagen FILE: %, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM flow_step s JOIN flow f ON f.id = s.flow_id WHERE f.project_id IS NULL; IF n <> 9 THEN RAISE EXCEPTION 'Schritte der Vorlage: %', n; END IF;
  SELECT count(*) INTO n FROM flow_task t JOIN flow f ON f.id = t.flow_id WHERE f.project_id IS NULL; IF n <> 21 THEN RAISE EXCEPTION 'Tasks der Vorlage: %', n; END IF;
  SELECT count(*) INTO n FROM flow_link l JOIN flow f ON f.id = l.flow_id WHERE f.project_id IS NULL; IF n <> 20 THEN RAISE EXCEPTION 'Verbindungen der Vorlage: %', n; END IF;
  SELECT count(*) INTO n FROM flow_task t JOIN flow f ON f.id = t.flow_id JOIN role r ON r.id = t.role_id WHERE f.project_id IS NULL AND r.key = 'ETL_TEAM'; IF n <> 3 THEN RAISE EXCEPTION 'Tasks ETL_TEAM: %', n; END IF;
  -- Auswahllisten und Rechte
  SELECT count(*) INTO n FROM lookup_value WHERE list_key = 'task_classification'; IF n <> 3 THEN RAISE EXCEPTION 'task_classification: %', n; END IF;
  SELECT count(*) INTO n FROM lookup_value WHERE list_key = 'task_status'; IF n <> 5 THEN RAISE EXCEPTION 'task_status: %', n; END IF;
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE p.key = 'flow_tasks.write' AND r.key IN ('FDO', 'BDO', 'ETL_TEAM', 'IT', 'DDML', 'ADMIN', 'PROJECT_MANAGER'); IF n <> 7 THEN RAISE EXCEPTION 'flow_tasks.write: %', n; END IF;
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE r.key = 'VIEWER' AND p.key IN ('flows.write', 'flow_tasks.write'); IF n <> 0 THEN RAISE EXCEPTION 'Betrachter darf Process Flow aendern'; END IF;
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE r.key = 'FDO' AND p.key = 'flows.write'; IF n <> 0 THEN RAISE EXCEPTION 'FDO darf den Ablauf aendern'; END IF;
END $$;

-- Ausfuehrung im eigenen Projekt geht
INSERT INTO flow_task_execution (tenant_id, project_id, load_cycle_id, migration_object_id, flow_task_id) VALUES
  ('cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b1', 'cccccccc-7000-7000-8000-0000000000c1', 'cccccccc-7000-7000-8000-0000000000d1', 'cccccccc-7000-7000-8000-0000000000a1');

-- Projektgrenze: Task bzw. Load Cycle aus Projekt 2 fuer eine Ausfuehrung in Projekt 1
DO $$ BEGIN
  INSERT INTO flow_task_execution (tenant_id, project_id, load_cycle_id, migration_object_id, flow_task_id) VALUES
    ('cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b1', 'cccccccc-7000-7000-8000-0000000000c1', 'cccccccc-7000-7000-8000-0000000000d1', 'cccccccc-7000-7000-8000-0000000000a2');
  RAISE EXCEPTION 'Task aus anderem Projekt wurde angenommen';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;
DO $$ BEGIN
  INSERT INTO flow_task_execution (tenant_id, project_id, load_cycle_id, migration_object_id, flow_task_id) VALUES
    ('cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b1', 'cccccccc-7000-7000-8000-0000000000c2', 'cccccccc-7000-7000-8000-0000000000d1', 'cccccccc-7000-7000-8000-0000000000a1');
  RAISE EXCEPTION 'Load Cycle aus anderem Projekt wurde angenommen';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;
-- Task, Schritt und Verbindung nur innerhalb desselben Ablaufs
DO $$ BEGIN
  INSERT INTO flow_task (tenant_id, flow_id, project_id, flow_step_id, task_no, name) VALUES
    ('cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000e1', 'cccccccc-7000-7000-8000-0000000000b1', 'cccccccc-7000-7000-8000-0000000000f2', 2, 'falscher Schritt');
  RAISE EXCEPTION 'Schritt aus anderem Ablauf wurde angenommen';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;
DO $$ BEGIN
  INSERT INTO flow_link (tenant_id, flow_id, from_task_id, to_task_id) VALUES
    ('cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000e1', 'cccccccc-7000-7000-8000-0000000000a1', 'cccccccc-7000-7000-8000-0000000000a2');
  RAISE EXCEPTION 'Verbindung zwischen Ablaeufen wurde angenommen';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;
-- je Projekt und Vorgehen ein aktiver Ablauf; eine Ausfuehrung je Load Cycle, Objekt und Task
DO $$ BEGIN
  INSERT INTO flow (tenant_id, project_id, approach, name) VALUES ('cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b1', 'FILE', 'doppelt');
  RAISE EXCEPTION 'zweiter aktiver Ablauf fuer FILE wurde angenommen';
EXCEPTION WHEN unique_violation THEN NULL; END $$;
DO $$ BEGIN
  INSERT INTO flow_task_execution (tenant_id, project_id, load_cycle_id, migration_object_id, flow_task_id) VALUES
    ('cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000b1', 'cccccccc-7000-7000-8000-0000000000c1', 'cccccccc-7000-7000-8000-0000000000d1', 'cccccccc-7000-7000-8000-0000000000a1');
  RAISE EXCEPTION 'doppelte Ausfuehrung wurde angenommen';
EXCEPTION WHEN unique_violation THEN NULL; END $$;
-- Task mit Ausfuehrung ist nicht loeschbar
DO $$ BEGIN
  DELETE FROM flow_task WHERE id = 'cccccccc-7000-7000-8000-0000000000a1';
  RAISE EXCEPTION 'Task mit Ausfuehrung wurde geloescht';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;

RESET ROLE;
ROLLBACK;
\echo 'flows.sql: OK'
