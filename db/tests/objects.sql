-- Prueft Migration 0013: Auswahllisten complexity/migration_approach, Rollen-Spalten (role.object_column),
-- Projektgrenze fuer Workstream, Prozess und Systeme am Migrationsobjekt, mehrere Personen je Rolle.
-- Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/objects.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES ('cccccccc-6000-7000-8000-000000000001', 'O1', 'obj-1');
SELECT set_config('app.tenant_id', 'cccccccc-6000-7000-8000-000000000001', true);
SELECT seed_default_role_permissions('cccccccc-6000-7000-8000-000000000001');
SELECT seed_default_lookups('cccccccc-6000-7000-8000-000000000001');
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('cccccccc-6000-7000-8000-0000000000a1', 'cccccccc-6000-7000-8000-000000000001', 'Org', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('cccccccc-6000-7000-8000-0000000000a2', 'cccccccc-6000-7000-8000-000000000001', 'cccccccc-6000-7000-8000-0000000000a1', 'o1@example.test', 'Eins'),
  ('cccccccc-6000-7000-8000-0000000000a3', 'cccccccc-6000-7000-8000-000000000001', 'cccccccc-6000-7000-8000-0000000000a1', 'o2@example.test', 'Zwei');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('cccccccc-6000-7000-8000-0000000000b1', 'cccccccc-6000-7000-8000-000000000001', 'O1', 'Projekt 1', 'greenfield'),
  ('cccccccc-6000-7000-8000-0000000000b2', 'cccccccc-6000-7000-8000-000000000001', 'O2', 'Projekt 2', 'greenfield');
INSERT INTO workstream (id, tenant_id, project_id, workstream_id, workstream_name) VALUES
  ('cccccccc-6000-7000-8000-0000000000c1', 'cccccccc-6000-7000-8000-000000000001', 'cccccccc-6000-7000-8000-0000000000b2', 'FIN', 'Finance (Projekt 2)');
INSERT INTO project_member (id, tenant_id, project_id, user_id, role_id) VALUES
  ('cccccccc-6000-7000-8000-0000000000d1', 'cccccccc-6000-7000-8000-000000000001', 'cccccccc-6000-7000-8000-0000000000b1', 'cccccccc-6000-7000-8000-0000000000a2',
   (SELECT id FROM role WHERE key = 'VIEWER' AND tenant_id = 'cccccccc-6000-7000-8000-000000000001')),
  ('cccccccc-6000-7000-8000-0000000000d2', 'cccccccc-6000-7000-8000-000000000001', 'cccccccc-6000-7000-8000-0000000000b1', 'cccccccc-6000-7000-8000-0000000000a3',
   (SELECT id FROM role WHERE key = 'VIEWER' AND tenant_id = 'cccccccc-6000-7000-8000-000000000001'));
INSERT INTO migration_object (id, tenant_id, project_id, object_id, object_name, complexity, approach) VALUES
  ('cccccccc-6000-7000-8000-0000000000e1', 'cccccccc-6000-7000-8000-000000000001', 'cccccccc-6000-7000-8000-0000000000b1', 'GLA', 'G/L Accounts', 'H', 'FILE');

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'cccccccc-6000-7000-8000-000000000001', true);

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM lookup_value WHERE list_key = 'complexity' AND key IN ('V', 'H', 'M', 'L');
  IF n <> 4 THEN RAISE EXCEPTION 'complexity: % Werte, erwartet 4', n; END IF;
  SELECT count(*) INTO n FROM lookup_value WHERE list_key = 'migration_approach' AND key IN ('FILE', 'MANUAL', 'CONFIG', 'PROGRAM', 'cockpit_staging') AND is_active;
  IF n <> 5 THEN RAISE EXCEPTION 'migration_approach: % aktive Werte, erwartet 5 (neue + bisherige)', n; END IF;
  SELECT count(*) INTO n FROM role WHERE object_column;
  IF n <> 2 THEN RAISE EXCEPTION 'Rollen-Spalten: %, erwartet 2 (FDO, BDO)', n; END IF;
END $$;

-- Projektgrenze: Workstream aus Projekt 2 am Objekt aus Projekt 1
DO $$ BEGIN
  UPDATE migration_object SET workstream_id = 'cccccccc-6000-7000-8000-0000000000c1' WHERE id = 'cccccccc-6000-7000-8000-0000000000e1';
  RAISE EXCEPTION 'Workstream ueber die Projektgrenze wurde angenommen';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;

-- Mehrere Personen je Rolle
INSERT INTO migration_object_assignment (id, tenant_id, project_id, migration_object_id, project_member_id, role_id)
SELECT gen_random_uuid(), 'cccccccc-6000-7000-8000-000000000001', 'cccccccc-6000-7000-8000-0000000000b1', 'cccccccc-6000-7000-8000-0000000000e1', m.id, r.id
FROM project_member m, role r WHERE m.project_id = 'cccccccc-6000-7000-8000-0000000000b1' AND r.key = 'FDO';
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM migration_object_assignment WHERE migration_object_id = 'cccccccc-6000-7000-8000-0000000000e1';
  IF n <> 2 THEN RAISE EXCEPTION 'Zuordnungen: %, erwartet 2', n; END IF;
END $$;

-- 0014: Rollenschluessel in Grossbuchstaben, archive.manage nur fuer ADMIN, Scope-Wert N/A
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM role WHERE key <> upper(key); IF n <> 0 THEN RAISE EXCEPTION 'Rollenschluessel nicht in Grossbuchstaben (%)', n; END IF;
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id WHERE p.key = 'archive.manage';
  IF n <> 1 THEN RAISE EXCEPTION 'archive.manage bei % Standardrollen, erwartet 1 (ADMIN)', n; END IF;
  SELECT count(*) INTO n FROM lookup_value WHERE list_key = 'scope_value' AND key = 'na'; IF n <> 1 THEN RAISE EXCEPTION 'Scope-Wert N/A fehlt'; END IF;
END $$;
DO $$ BEGIN
  INSERT INTO role (id, tenant_id, key, name) VALUES (gen_random_uuid(), 'cccccccc-6000-7000-8000-000000000001', 'klein', 'x');
  RAISE EXCEPTION 'Rollenschluessel in Kleinbuchstaben wurde angenommen';
EXCEPTION WHEN check_violation THEN NULL; END $$;

-- 0015: Schluessel bis 20 Zeichen (Laenge 10 prueft das Standard-Muster in der Anwendung), Notizfeld note
UPDATE migration_object SET object_id = 'ABCDEFGHIJKLMNOPQRST', note = E'Zeile 1
Zeile 2' WHERE id = 'cccccccc-6000-7000-8000-0000000000e1';
DO $$ BEGIN
  UPDATE migration_object SET object_id = 'ABCDEFGHIJKLMNOPQRSTU' WHERE id = 'cccccccc-6000-7000-8000-0000000000e1';
  RAISE EXCEPTION 'Schluessel mit 21 Zeichen wurde angenommen';
EXCEPTION WHEN string_data_right_truncation THEN NULL; END $$;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns
  WHERE column_name = 'note' AND table_schema = 'public'
    AND table_name IN ('migration_object', 'mapping_sheet', 'mapping_line', 'migration_scope', 'project_member', 'document_link', 'site');
  IF n <> 7 THEN RAISE EXCEPTION 'Notizfelder: %, erwartet 7', n; END IF;
  SELECT count(*) INTO n FROM information_schema.columns
  WHERE table_schema = 'public' AND character_maximum_length = 20
    AND (table_name, column_name) IN (('migration_object', 'object_id'), ('site', 'site_id'), ('system', 'system_id'), ('workstream', 'workstream_id'),
                                      ('process', 'process_id'), ('load_cycle', 'load_cycle_id'), ('wave', 'wave_id'));
  IF n <> 7 THEN RAISE EXCEPTION 'Schluessel mit 20 Zeichen: %, erwartet 7', n; END IF;
  SELECT count(*) INTO n FROM v_migration_object_export WHERE id = 'cccccccc-6000-7000-8000-0000000000e1' AND note LIKE 'Zeile 1%';
  IF n <> 1 THEN RAISE EXCEPTION 'Export-View ohne Notiz'; END IF;
END $$;

RESET ROLE;
ROLLBACK;
\echo 'objects.sql: OK'
