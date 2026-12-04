-- Prueft die Mandantentrennung (Row-Level-Security) als Anwendungsrolle sap_app. Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/rls.sql
BEGIN;

-- Testdaten fuer zwei Mandanten (A, B)
INSERT INTO tenant (id, name, slug) VALUES
  ('aaaaaaaa-0000-7000-8000-000000000001', 'A', 'rls-a'), ('bbbbbbbb-0000-7000-8000-000000000001', 'B', 'rls-b');

SELECT set_config('app.tenant_id', 'aaaaaaaa-0000-7000-8000-000000000001', true);
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES ('aaaaaaaa-0000-7000-8000-000000000002', 'aaaaaaaa-0000-7000-8000-000000000001', 'OrgA', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES ('aaaaaaaa-0000-7000-8000-000000000003', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000002', 'a@x.ch', 'A');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES ('aaaaaaaa-0000-7000-8000-000000000004', 'aaaaaaaa-0000-7000-8000-000000000001', 'A1', 'Projekt A', 'greenfield');
INSERT INTO role (id, tenant_id, key, name) VALUES ('aaaaaaaa-0000-7000-8000-000000000005', 'aaaaaaaa-0000-7000-8000-000000000001', 'RA', 'Rolle A');
INSERT INTO permission (id, key) VALUES ('cccccccc-0000-7000-8000-000000000001', 'rls.test') ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permission (role_id, permission_id) VALUES ('aaaaaaaa-0000-7000-8000-000000000005', (SELECT id FROM permission WHERE key = 'rls.test'));
INSERT INTO record_comment (tenant_id, project_id, author_user_id, entity_type, entity_id, body) VALUES ('aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'aaaaaaaa-0000-7000-8000-000000000003', 'project', 'aaaaaaaa-0000-7000-8000-000000000004', 'Kommentar A');

INSERT INTO tenant_setting (tenant_id, key, value) VALUES ('aaaaaaaa-0000-7000-8000-000000000001', 'branding', '{"app_title":"A"}');
INSERT INTO process (id, tenant_id, project_id, process_id, process_name) VALUES ('aaaaaaaa-0000-7000-8000-0000000000c1', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'RTR', 'Record To Report');
INSERT INTO project_member (id, tenant_id, project_id, user_id, role_id) VALUES ('aaaaaaaa-0000-7000-8000-0000000000d1', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'aaaaaaaa-0000-7000-8000-000000000003', 'aaaaaaaa-0000-7000-8000-000000000005');
INSERT INTO workstream (id, tenant_id, project_id, workstream_id, workstream_name) VALUES ('aaaaaaaa-0000-7000-8000-0000000000e1', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'FIN', 'Finance');
INSERT INTO workstream_member (tenant_id, project_id, workstream_id, project_member_id) VALUES ('aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'aaaaaaaa-0000-7000-8000-0000000000e1', 'aaaaaaaa-0000-7000-8000-0000000000d1');
INSERT INTO user_grid_layout (id, tenant_id, user_id, grid_key, name, state) VALUES ('aaaaaaaa-0000-7000-8000-0000000000a1', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000003', 'waves', 'Meine', '{}');

SELECT set_config('app.tenant_id', 'bbbbbbbb-0000-7000-8000-000000000001', true);
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES ('bbbbbbbb-0000-7000-8000-000000000002', 'bbbbbbbb-0000-7000-8000-000000000001', 'OrgB', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES ('bbbbbbbb-0000-7000-8000-000000000003', 'bbbbbbbb-0000-7000-8000-000000000001', 'bbbbbbbb-0000-7000-8000-000000000002', 'b@x.ch', 'B');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES ('bbbbbbbb-0000-7000-8000-000000000004', 'bbbbbbbb-0000-7000-8000-000000000001', 'B1', 'Projekt B', 'greenfield');
INSERT INTO role (id, tenant_id, key, name) VALUES ('bbbbbbbb-0000-7000-8000-000000000005', 'bbbbbbbb-0000-7000-8000-000000000001', 'RB', 'Rolle B');
INSERT INTO record_comment (tenant_id, project_id, author_user_id, entity_type, entity_id, body) VALUES ('bbbbbbbb-0000-7000-8000-000000000001', 'bbbbbbbb-0000-7000-8000-000000000004', 'bbbbbbbb-0000-7000-8000-000000000003', 'project', 'bbbbbbbb-0000-7000-8000-000000000004', 'Kommentar B');
INSERT INTO tenant_setting (tenant_id, key, value) VALUES ('bbbbbbbb-0000-7000-8000-000000000001', 'branding', '{"app_title":"B"}');
INSERT INTO process (id, tenant_id, project_id, process_id, process_name) VALUES ('bbbbbbbb-0000-7000-8000-0000000000c1', 'bbbbbbbb-0000-7000-8000-000000000001', 'bbbbbbbb-0000-7000-8000-000000000004', 'RTR', 'Record To Report');
INSERT INTO user_grid_layout (id, tenant_id, user_id, grid_key, name, state) VALUES ('bbbbbbbb-0000-7000-8000-0000000000a1', 'bbbbbbbb-0000-7000-8000-000000000001', 'bbbbbbbb-0000-7000-8000-000000000003', 'waves', 'Meine', '{}');

-- Process Flow (0016): Vorlage und Projektablauf mit Schritt, Tasks, Verbindung und Ausfuehrung in A, eine Vorlage in B
SELECT set_config('app.tenant_id', 'aaaaaaaa-0000-7000-8000-000000000001', true);
INSERT INTO load_cycle (id, tenant_id, project_id, load_cycle_id, name) VALUES ('aaaaaaaa-0000-7000-8000-0000000000f1', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'MOCK1', 'Mock 1');
INSERT INTO migration_object (id, tenant_id, project_id, object_id, object_name, approach) VALUES ('aaaaaaaa-0000-7000-8000-0000000000f2', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'GLA', 'GL', 'FILE');
INSERT INTO flow (id, tenant_id, project_id, approach, name) VALUES ('aaaaaaaa-0000-7000-8000-0000000000f3', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'FILE', 'Standard');
INSERT INTO flow_step (id, tenant_id, flow_id, step_key, name) VALUES ('aaaaaaaa-0000-7000-8000-0000000000f4', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-0000000000f3', 'LOAD', 'Load');
INSERT INTO flow_task (id, tenant_id, flow_id, project_id, flow_step_id, task_no, name, role_id) VALUES
  ('aaaaaaaa-0000-7000-8000-0000000000f5', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-0000000000f3', 'aaaaaaaa-0000-7000-8000-000000000004', 'aaaaaaaa-0000-7000-8000-0000000000f4', 1, 'Simulate', 'aaaaaaaa-0000-7000-8000-000000000005'),
  ('aaaaaaaa-0000-7000-8000-0000000000f6', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-0000000000f3', 'aaaaaaaa-0000-7000-8000-000000000004', 'aaaaaaaa-0000-7000-8000-0000000000f4', 2, 'Migrate', NULL);
INSERT INTO flow_link (tenant_id, flow_id, from_task_id, to_task_id) VALUES ('aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-0000000000f3', 'aaaaaaaa-0000-7000-8000-0000000000f5', 'aaaaaaaa-0000-7000-8000-0000000000f6');
INSERT INTO flow_task_execution (tenant_id, project_id, load_cycle_id, migration_object_id, flow_task_id, status_key) VALUES
  ('aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'aaaaaaaa-0000-7000-8000-0000000000f1', 'aaaaaaaa-0000-7000-8000-0000000000f2', 'aaaaaaaa-0000-7000-8000-0000000000f5', 'done');
SELECT set_config('app.tenant_id', 'bbbbbbbb-0000-7000-8000-000000000001', true);
INSERT INTO flow (id, tenant_id, approach, name) VALUES ('bbbbbbbb-0000-7000-8000-0000000000f3', 'bbbbbbbb-0000-7000-8000-000000000001', 'FILE', 'Vorlage B');

-- ab hier wie die Anwendung
SET LOCAL ROLE sap_app;

-- 1) Kontext A: nur eigene Daten
SELECT set_config('app.tenant_id', 'aaaaaaaa-0000-7000-8000-000000000001', true);
SELECT set_config('app.user_id', 'aaaaaaaa-0000-7000-8000-000000000003', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM project;                 IF n <> 1 THEN RAISE EXCEPTION 'A: project sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM project WHERE code='B1'; IF n <> 0 THEN RAISE EXCEPTION 'A sieht Projekt von B'; END IF;
  SELECT count(*) INTO n FROM tenant;                  IF n <> 1 THEN RAISE EXCEPTION 'A: tenant sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM role;                    IF n <> 1 THEN RAISE EXCEPTION 'A: role sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM role_permission;         IF n <> 1 THEN RAISE EXCEPTION 'A: role_permission sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM v_record_comment_log;    IF n <> 1 THEN RAISE EXCEPTION 'A: View record_comment_log=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM tenant_setting;          IF n <> 1 THEN RAISE EXCEPTION 'A: tenant_setting sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM tenant_setting WHERE value->>'app_title' = 'B'; IF n <> 0 THEN RAISE EXCEPTION 'A sieht Einstellung von B'; END IF;
  SELECT count(*) INTO n FROM user_grid_layout;        IF n <> 1 THEN RAISE EXCEPTION 'A: user_grid_layout sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM process;                 IF n <> 1 THEN RAISE EXCEPTION 'A: process sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM workstream_member;       IF n <> 1 THEN RAISE EXCEPTION 'A: workstream_member sichtbar=%, erwartet 1', n; END IF;
END $$;

-- Persoenliche Varianten: auch im eigenen Mandanten sieht ein anderer Benutzer sie nicht, und man kann nicht fuer andere schreiben
SELECT set_config('app.user_id', 'aaaaaaaa-0000-7000-8000-0000000000ff', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM user_grid_layout; IF n <> 0 THEN RAISE EXCEPTION 'anderer Benutzer sieht fremde Variante (%)', n; END IF;
END $$;
DO $$ BEGIN
  INSERT INTO user_grid_layout (id, tenant_id, user_id, grid_key, name, state) VALUES (gen_random_uuid(), 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000003', 'waves', 'Fremd', '{}');
  RAISE EXCEPTION 'Schreiben fuer anderen Benutzer haette abgelehnt werden muessen';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
SELECT set_config('app.user_id', 'aaaaaaaa-0000-7000-8000-000000000003', true);

-- 2) Schreiben in fremden Mandanten ist verboten
DO $$ BEGIN
  INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES (gen_random_uuid(), 'bbbbbbbb-0000-7000-8000-000000000001', 'X', 'X', 'greenfield');
  RAISE EXCEPTION 'A durfte in Mandant B schreiben';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;

DO $$ BEGIN
  INSERT INTO process (id, tenant_id, project_id, process_id, process_name) VALUES (gen_random_uuid(), 'bbbbbbbb-0000-7000-8000-000000000001', 'bbbbbbbb-0000-7000-8000-000000000004', 'X', 'X');
  RAISE EXCEPTION 'A durfte Prozess in Mandant B schreiben';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;

DO $$ BEGIN
  INSERT INTO tenant_setting (tenant_id, key, value) VALUES ('bbbbbbbb-0000-7000-8000-000000000001', 'defaults', '{}');
  RAISE EXCEPTION 'A durfte Einstellung in Mandant B schreiben';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;

-- 3) Fremde Zeilen sind nicht aenderbar/loeschbar (0 Treffer)
DO $$ DECLARE n int; BEGIN
  UPDATE project SET name = 'gehackt' WHERE id = 'bbbbbbbb-0000-7000-8000-000000000004';  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A hat Projekt von B geaendert'; END IF;
  DELETE FROM project WHERE id = 'bbbbbbbb-0000-7000-8000-000000000004';                  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A hat Projekt von B geloescht'; END IF;
  UPDATE tenant_setting SET value = '{"app_title":"gehackt"}' WHERE tenant_id = 'bbbbbbbb-0000-7000-8000-000000000001'; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A hat Einstellung von B geaendert'; END IF;
END $$;

-- 4) Systemtabellen und Audit sind geschuetzt
DO $$ BEGIN
  INSERT INTO tenant (name, slug) VALUES ('X', 'x');
  RAISE EXCEPTION 'Anwendung durfte Mandanten anlegen';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
INSERT INTO audit_log (tenant_id, action, entity_type) VALUES ('aaaaaaaa-0000-7000-8000-000000000001', 'test', 'project');
DO $$ BEGIN
  UPDATE audit_log SET action = 'manipuliert';
  RAISE EXCEPTION 'audit_log war aenderbar';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;

-- 5) Kontext B und ohne Kontext
SELECT set_config('app.tenant_id', 'bbbbbbbb-0000-7000-8000-000000000001', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM project;              IF n <> 1 THEN RAISE EXCEPTION 'B: project sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM role_permission;      IF n <> 0 THEN RAISE EXCEPTION 'B sieht role_permission von A (%)', n; END IF;
  SELECT count(*) INTO n FROM audit_log;            IF n <> 0 THEN RAISE EXCEPTION 'B sieht audit_log von A'; END IF;
  SELECT count(*) INTO n FROM tenant_setting WHERE value->>'app_title' = 'A'; IF n <> 0 THEN RAISE EXCEPTION 'B sieht Einstellung von A'; END IF;
  SELECT count(*) INTO n FROM user_grid_layout WHERE id = 'aaaaaaaa-0000-7000-8000-0000000000a1'; IF n <> 0 THEN RAISE EXCEPTION 'B sieht Variante von A'; END IF;
  SELECT count(*) INTO n FROM process;           IF n <> 1 THEN RAISE EXCEPTION 'B: process sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM workstream_member; IF n <> 0 THEN RAISE EXCEPTION 'B sieht workstream_member von A (%)', n; END IF;
END $$;
SELECT set_config('app.tenant_id', '', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM project;  IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar: %', n; END IF;
  SELECT count(*) INTO n FROM tenant;   IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar (tenant): %', n; END IF;
  SELECT count(*) INTO n FROM tenant_setting; IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar (tenant_setting): %', n; END IF;
  SELECT count(*) INTO n FROM user_grid_layout; IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar (user_grid_layout): %', n; END IF;
  SELECT count(*) INTO n FROM process;          IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar (process): %', n; END IF;
  SELECT count(*) INTO n FROM workstream_member; IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar (workstream_member): %', n; END IF;
END $$;

-- 6) Process Flow: Sichtbarkeit je Mandant, kein Schreiben in fremde Mandanten, Rollen nur aus dem eigenen Mandanten
SELECT set_config('app.tenant_id', 'aaaaaaaa-0000-7000-8000-000000000001', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM flow;                IF n <> 1 THEN RAISE EXCEPTION 'A: flow sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM flow_step;           IF n <> 1 THEN RAISE EXCEPTION 'A: flow_step sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM flow_task;           IF n <> 2 THEN RAISE EXCEPTION 'A: flow_task sichtbar=%, erwartet 2', n; END IF;
  SELECT count(*) INTO n FROM flow_link;           IF n <> 1 THEN RAISE EXCEPTION 'A: flow_link sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM flow_task_execution; IF n <> 1 THEN RAISE EXCEPTION 'A: flow_task_execution sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM v_flow_task_execution_export; IF n <> 1 THEN RAISE EXCEPTION 'A: Export-View Ausfuehrung=%, erwartet 1', n; END IF;
END $$;
DO $$ BEGIN
  INSERT INTO flow (id, tenant_id, approach, name) VALUES (gen_random_uuid(), 'bbbbbbbb-0000-7000-8000-000000000001', 'MANUAL', 'X');
  RAISE EXCEPTION 'A durfte Process Flow in Mandant B schreiben';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN
  UPDATE flow_task SET role_id = 'bbbbbbbb-0000-7000-8000-000000000005' WHERE id = 'aaaaaaaa-0000-7000-8000-0000000000f6';
  RAISE EXCEPTION 'Task mit Rolle eines fremden Mandanten wurde angenommen';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;
SELECT set_config('app.tenant_id', 'bbbbbbbb-0000-7000-8000-000000000001', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM flow;                IF n <> 1 THEN RAISE EXCEPTION 'B: flow sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM flow_task;           IF n <> 0 THEN RAISE EXCEPTION 'B sieht flow_task von A (%)', n; END IF;
  SELECT count(*) INTO n FROM flow_task_execution; IF n <> 0 THEN RAISE EXCEPTION 'B sieht flow_task_execution von A (%)', n; END IF;
  UPDATE flow_task_execution SET status_key = 'blocked'; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'B hat Ausfuehrung von A geaendert'; END IF;
END $$;
SELECT set_config('app.tenant_id', '', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM flow; IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar (flow): %', n; END IF;
  SELECT count(*) INTO n FROM flow_step; IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar (flow_step): %', n; END IF;
END $$;

-- 7) System Details (0018): Sichtbarkeit je Mandant, kein Schreiben in fremde Mandanten
SELECT set_config('app.tenant_id', 'aaaaaaaa-0000-7000-8000-000000000001', true);
INSERT INTO system (id, tenant_id, project_id, system_id, system_name, system_type) VALUES
  ('aaaaaaaa-0000-7000-8000-0000000000b1', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'S4H', 'S/4HANA', 'target');
INSERT INTO system_detail (id, tenant_id, project_id, system_ref_id, sid, client, tier) VALUES
  ('aaaaaaaa-0000-7000-8000-0000000000b2', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'aaaaaaaa-0000-7000-8000-0000000000b1', 'SD4', '130', 'development');
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM system_detail;          IF n <> 1 THEN RAISE EXCEPTION 'A: system_detail sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM v_system_detail_export; IF n <> 1 THEN RAISE EXCEPTION 'A: v_system_detail_export=%, erwartet 1', n; END IF;
END $$;
DO $$ BEGIN
  INSERT INTO system_detail (id, tenant_id, project_id, system_ref_id, sid, client) VALUES
    (gen_random_uuid(), 'bbbbbbbb-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'aaaaaaaa-0000-7000-8000-0000000000b1', 'SQ4', '200');
  RAISE EXCEPTION 'A durfte System Detail in Mandant B schreiben';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
SELECT set_config('app.tenant_id', 'bbbbbbbb-0000-7000-8000-000000000001', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM system_detail;          IF n <> 0 THEN RAISE EXCEPTION 'B sieht system_detail von A (%)', n; END IF;
  SELECT count(*) INTO n FROM v_system_detail_export; IF n <> 0 THEN RAISE EXCEPTION 'B sieht v_system_detail_export von A (%)', n; END IF;
  UPDATE system_detail SET client = '999'; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'B hat System Detail von A geaendert'; END IF;
END $$;
SELECT set_config('app.tenant_id', '', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM system_detail; IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar (system_detail): %', n; END IF;
END $$;

-- 8) Project Deliverables (0019): Sichtbarkeit je Mandant, kein Schreiben in fremde Mandanten
SELECT set_config('app.tenant_id', 'aaaaaaaa-0000-7000-8000-000000000001', true);
INSERT INTO deliverable (id, tenant_id, project_id, deliverable_id, name, area, parent_ref_id) VALUES
  ('aaaaaaaa-0000-7000-8000-0000000000d1', 'aaaaaaaa-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'SHL', 'Stakeholder List', 'data_migration', 'aaaaaaaa-0000-7000-8000-0000000000d1');
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM deliverable;          IF n <> 1 THEN RAISE EXCEPTION 'A: deliverable sichtbar=%, erwartet 1', n; END IF;
  SELECT count(*) INTO n FROM v_deliverable_export; IF n <> 1 THEN RAISE EXCEPTION 'A: v_deliverable_export=%, erwartet 1', n; END IF;
END $$;
DO $$ BEGIN
  INSERT INTO deliverable (id, tenant_id, project_id, deliverable_id, name) VALUES
    (gen_random_uuid(), 'bbbbbbbb-0000-7000-8000-000000000001', 'aaaaaaaa-0000-7000-8000-000000000004', 'DMS', 'Data Migration Strategy');
  RAISE EXCEPTION 'A durfte Deliverable in Mandant B schreiben';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
SELECT set_config('app.tenant_id', 'bbbbbbbb-0000-7000-8000-000000000001', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM deliverable;          IF n <> 0 THEN RAISE EXCEPTION 'B sieht deliverable von A (%)', n; END IF;
  SELECT count(*) INTO n FROM v_deliverable_export; IF n <> 0 THEN RAISE EXCEPTION 'B sieht v_deliverable_export von A (%)', n; END IF;
  UPDATE deliverable SET name = 'x'; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'B hat Deliverable von A geaendert'; END IF;
END $$;
SELECT set_config('app.tenant_id', '', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM deliverable; IF n <> 0 THEN RAISE EXCEPTION 'Ohne Kontext sichtbar (deliverable): %', n; END IF;
END $$;

RESET ROLE;
ROLLBACK;
\echo 'RLS-Tests bestanden.'
