-- Prueft Migration 0012: Auswahllisten fuer feste Werte, Standardrechte der neuen Bereiche, Standardprozesse,
-- Laenge der Wave-ID, Projektgrenze bei Workstream-Zuordnungen, Load-Cycle-Schluessel. Laeuft in einer Transaktion.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/masterdata.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES ('cccccccc-5000-7000-8000-000000000001', 'M1', 'md-1');
SELECT set_config('app.tenant_id', 'cccccccc-5000-7000-8000-000000000001', true);
SELECT seed_default_role_permissions('cccccccc-5000-7000-8000-000000000001');
SELECT seed_default_lookups('cccccccc-5000-7000-8000-000000000001');
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('cccccccc-5000-7000-8000-0000000000a1', 'cccccccc-5000-7000-8000-000000000001', 'Org', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('cccccccc-5000-7000-8000-0000000000a2', 'cccccccc-5000-7000-8000-000000000001', 'cccccccc-5000-7000-8000-0000000000a1', 'm1@example.test', 'Mitglied');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('cccccccc-5000-7000-8000-0000000000b1', 'cccccccc-5000-7000-8000-000000000001', 'M1', 'Projekt 1', 'greenfield'),
  ('cccccccc-5000-7000-8000-0000000000b2', 'cccccccc-5000-7000-8000-000000000001', 'M2', 'Projekt 2', 'greenfield');
SELECT seed_default_processes('cccccccc-5000-7000-8000-000000000001', 'cccccccc-5000-7000-8000-0000000000b1');
INSERT INTO project_member (id, tenant_id, project_id, user_id, role_id) VALUES
  ('cccccccc-5000-7000-8000-0000000000c1', 'cccccccc-5000-7000-8000-000000000001', 'cccccccc-5000-7000-8000-0000000000b1', 'cccccccc-5000-7000-8000-0000000000a2',
   (SELECT id FROM role WHERE key = 'FDO' AND tenant_id = 'cccccccc-5000-7000-8000-000000000001'));
INSERT INTO workstream (id, tenant_id, project_id, workstream_id, workstream_name, owner_user_id) VALUES
  ('cccccccc-5000-7000-8000-0000000000d1', 'cccccccc-5000-7000-8000-000000000001', 'cccccccc-5000-7000-8000-0000000000b2', 'FIN', 'Finance', 'cccccccc-5000-7000-8000-0000000000a2');

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'cccccccc-5000-7000-8000-000000000001', true);

DO $$
DECLARE n int;
BEGIN
  -- Auswahllisten fuer die bisher festen Werte
  SELECT count(DISTINCT list_key) INTO n FROM lookup_value
   WHERE list_key IN ('org_type', 'landscape_type', 'project_status', 'wave_status', 'object_status', 'mapping_status', 'load_cycle_status',
                      'load_cycle_type', 'system_type', 'unit_level', 'scope_value', 'migration_approach');
  IF n <> 12 THEN RAISE EXCEPTION 'Auswahllisten fuer feste Werte: %, erwartet 12', n; END IF;
  SELECT count(*) INTO n FROM lookup_value WHERE list_key = 'org_type' AND key = 'owner';
  IF n <> 1 THEN RAISE EXCEPTION 'org_type owner fehlt'; END IF;

  -- Standardrechte: viewer liest, schreibt aber nicht
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE r.key = 'VIEWER' AND p.key IN ('workstreams.read', 'processes.read', 'load_cycles.read');
  IF n <> 3 THEN RAISE EXCEPTION 'viewer: Leserechte der neuen Bereiche=%, erwartet 3', n; END IF;
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE r.key = 'VIEWER' AND p.key IN ('workstreams.write', 'processes.write', 'load_cycles.write');
  IF n <> 0 THEN RAISE EXCEPTION 'viewer darf neue Bereiche schreiben'; END IF;
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE r.key = 'PROJECT_MANAGER' AND p.key IN ('workstreams.write', 'processes.write', 'load_cycles.write');
  IF n <> 3 THEN RAISE EXCEPTION 'project_manager: Schreibrechte der neuen Bereiche=%, erwartet 3', n; END IF;

  -- Standardprozesse
  SELECT count(*) INTO n FROM process WHERE project_id = 'cccccccc-5000-7000-8000-0000000000b1';
  IF n <> 8 THEN RAISE EXCEPTION 'Standardprozesse=%, erwartet 8', n; END IF;
END $$;

-- Wave-ID hoechstens 20 Zeichen (0015; die Laenge 10 prueft das Standard-Muster in der Anwendung)
DO $$ BEGIN
  INSERT INTO wave (id, tenant_id, project_id, wave_id, sequence_no, name) VALUES
    (gen_random_uuid(), 'cccccccc-5000-7000-8000-000000000001', 'cccccccc-5000-7000-8000-0000000000b1', 'W12345678901234567890', 1, 'zu lang');
  RAISE EXCEPTION 'Wave-ID mit 21 Zeichen wurde angenommen';
EXCEPTION WHEN check_violation OR string_data_right_truncation THEN NULL; END $$;

-- Prozess-ID eindeutig je Projekt
DO $$ BEGIN
  INSERT INTO process (id, tenant_id, project_id, process_id, process_name) VALUES
    (gen_random_uuid(), 'cccccccc-5000-7000-8000-000000000001', 'cccccccc-5000-7000-8000-0000000000b1', 'RTR', 'doppelt');
  RAISE EXCEPTION 'doppelte Prozess-ID wurde angenommen';
EXCEPTION WHEN unique_violation THEN NULL; END $$;

-- Projektgrenze: Workstream aus Projekt 2, Mitglied aus Projekt 1
DO $$ BEGIN
  INSERT INTO workstream_member (id, tenant_id, project_id, workstream_id, project_member_id) VALUES
    (gen_random_uuid(), 'cccccccc-5000-7000-8000-000000000001', 'cccccccc-5000-7000-8000-0000000000b2', 'cccccccc-5000-7000-8000-0000000000d1', 'cccccccc-5000-7000-8000-0000000000c1');
  RAISE EXCEPTION 'Zuordnung ueber die Projektgrenze wurde angenommen';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;

-- Load Cycle: Schluessel Pflicht, Typ optional, Ende nicht vor Start
INSERT INTO load_cycle (id, tenant_id, project_id, load_cycle_id, name, sort_order) VALUES
  (gen_random_uuid(), 'cccccccc-5000-7000-8000-000000000001', 'cccccccc-5000-7000-8000-0000000000b1', 'MOCK1', 'Mock 1', 1);
DO $$ BEGIN
  INSERT INTO load_cycle (id, tenant_id, project_id, load_cycle_id, name, planned_start, planned_end) VALUES
    (gen_random_uuid(), 'cccccccc-5000-7000-8000-000000000001', 'cccccccc-5000-7000-8000-0000000000b1', 'MOCK2', 'Mock 2', '2027-02-01', '2027-01-01');
  RAISE EXCEPTION 'Ende vor Start wurde angenommen';
EXCEPTION WHEN check_violation THEN NULL; END $$;

RESET ROLE;
ROLLBACK;
\echo 'masterdata.sql: OK'
