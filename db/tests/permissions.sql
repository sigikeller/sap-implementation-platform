-- Prueft effective_project_permissions() als Anwendungsrolle: Mitgliedschaft, Zeitraum, externe Rollen, Administrator, Mandantentrennung.
-- Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/permissions.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES
  ('dddddddd-0000-7000-8000-000000000001', 'P1', 'perm-1'), ('eeeeeeee-0000-7000-8000-000000000001', 'P2', 'perm-2');

SELECT set_config('app.tenant_id', 'dddddddd-0000-7000-8000-000000000001', true);
SELECT seed_default_role_permissions('dddddddd-0000-7000-8000-000000000001');
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('dddddddd-0000-7000-8000-000000000002', 'dddddddd-0000-7000-8000-000000000001', 'Eigentuemer', 'owner'),
  ('dddddddd-0000-7000-8000-000000000003', 'dddddddd-0000-7000-8000-000000000001', 'Kunde', 'customer');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name, is_tenant_admin) VALUES
  ('dddddddd-0000-7000-8000-0000000000a1', 'dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-000000000002', 'admin@x.ch', 'Admin', true),
  ('dddddddd-0000-7000-8000-0000000000a2', 'dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-000000000002', 'pm@x.ch', 'PM', false),
  ('dddddddd-0000-7000-8000-0000000000a3', 'dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-000000000003', 'ext-viewer@x.ch', 'Ext Viewer', false),
  ('dddddddd-0000-7000-8000-0000000000a4', 'dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-000000000003', 'ext-pm@x.ch', 'Ext mit internem Recht', false),
  ('dddddddd-0000-7000-8000-0000000000a5', 'dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-000000000002', 'abgelaufen@x.ch', 'Abgelaufen', false),
  ('dddddddd-0000-7000-8000-0000000000a6', 'dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-000000000002', 'ohne@x.ch', 'Ohne Projekt', false);
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('dddddddd-0000-7000-8000-0000000000b1', 'dddddddd-0000-7000-8000-000000000001', 'P1', 'Projekt 1', 'greenfield'),
  ('dddddddd-0000-7000-8000-0000000000b2', 'dddddddd-0000-7000-8000-000000000001', 'P2', 'Projekt 2', 'greenfield');
INSERT INTO project_member (tenant_id, project_id, user_id, role_id, valid_from, valid_to) VALUES
  ('dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-0000000000b1', 'dddddddd-0000-7000-8000-0000000000a2', (SELECT id FROM role WHERE key = 'PROJECT_MANAGER' AND tenant_id = 'dddddddd-0000-7000-8000-000000000001'), NULL, NULL),
  ('dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-0000000000b1', 'dddddddd-0000-7000-8000-0000000000a3', (SELECT id FROM role WHERE key = 'VIEWER' AND tenant_id = 'dddddddd-0000-7000-8000-000000000001'), NULL, NULL),
  -- externer Benutzer mit Rolle ohne external_allowed: darf nichts erhalten
  ('dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-0000000000b1', 'dddddddd-0000-7000-8000-0000000000a4', (SELECT id FROM role WHERE key = 'PROJECT_MANAGER' AND tenant_id = 'dddddddd-0000-7000-8000-000000000001'), NULL, NULL),
  -- abgelaufene Mitgliedschaft
  ('dddddddd-0000-7000-8000-000000000001', 'dddddddd-0000-7000-8000-0000000000b1', 'dddddddd-0000-7000-8000-0000000000a5', (SELECT id FROM role WHERE key = 'PROJECT_MANAGER' AND tenant_id = 'dddddddd-0000-7000-8000-000000000001'), '2020-01-01', '2020-12-31');

SELECT set_config('app.tenant_id', 'eeeeeeee-0000-7000-8000-000000000001', true);
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES ('eeeeeeee-0000-7000-8000-000000000002', 'eeeeeeee-0000-7000-8000-000000000001', 'Fremd', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name, is_tenant_admin) VALUES
  ('eeeeeeee-0000-7000-8000-0000000000a1', 'eeeeeeee-0000-7000-8000-000000000001', 'eeeeeeee-0000-7000-8000-000000000002', 'admin@y.ch', 'Admin Y', true);

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'dddddddd-0000-7000-8000-000000000001', true);

DO $$
DECLARE
  p1 constant uuid := 'dddddddd-0000-7000-8000-0000000000b1';
  p2 constant uuid := 'dddddddd-0000-7000-8000-0000000000b2';
  n int; total int;
BEGIN
  SELECT count(*) INTO total FROM permission;

  -- Administrator: alle Rechte in jedem Projekt des Mandanten
  SELECT count(*) INTO n FROM effective_project_permissions(p1, 'dddddddd-0000-7000-8000-0000000000a1'); IF n <> total THEN RAISE EXCEPTION 'Admin P1: %, erwartet %', n, total; END IF;
  SELECT count(*) INTO n FROM effective_project_permissions(p2, 'dddddddd-0000-7000-8000-0000000000a1'); IF n <> total THEN RAISE EXCEPTION 'Admin P2: %, erwartet %', n, total; END IF;

  -- Projektleiter: alle Rechte in P1, nichts in P2 (kein Mitglied)
  -- Projektleiter: alle Rechte ausser archive.manage (Papierkorb nur fuer Administratoren)
  SELECT count(*) INTO n FROM effective_project_permissions(p1, 'dddddddd-0000-7000-8000-0000000000a2'); IF n <> total - 1 THEN RAISE EXCEPTION 'PM P1: %', n; END IF;
  SELECT count(*) INTO n FROM effective_project_permissions(p1, 'dddddddd-0000-7000-8000-0000000000a2') k WHERE k = 'archive.manage'; IF n <> 0 THEN RAISE EXCEPTION 'Projektleiter darf archivieren'; END IF;
  SELECT count(*) INTO n FROM effective_project_permissions(p2, 'dddddddd-0000-7000-8000-0000000000a2'); IF n <> 0 THEN RAISE EXCEPTION 'PM sieht P2 (%)', n; END IF;

  -- externer Betrachter: nur Leserechte, kein Schreiben
  SELECT count(*) INTO n FROM effective_project_permissions(p1, 'dddddddd-0000-7000-8000-0000000000a3') k WHERE k LIKE '%.read'; IF n = 0 THEN RAISE EXCEPTION 'Betrachter ohne Leserechte'; END IF;
  SELECT count(*) INTO n FROM effective_project_permissions(p1, 'dddddddd-0000-7000-8000-0000000000a3') k WHERE k NOT LIKE '%.read'; IF n <> 0 THEN RAISE EXCEPTION 'Betrachter hat Schreibrechte (%)', n; END IF;

  -- Externer mit interner Rolle: Rolle wirkt nicht
  SELECT count(*) INTO n FROM effective_project_permissions(p1, 'dddddddd-0000-7000-8000-0000000000a4'); IF n <> 0 THEN RAISE EXCEPTION 'Externer erhielt interne Rolle (%)', n; END IF;

  -- abgelaufene Mitgliedschaft und Benutzer ohne Projekt
  SELECT count(*) INTO n FROM effective_project_permissions(p1, 'dddddddd-0000-7000-8000-0000000000a5'); IF n <> 0 THEN RAISE EXCEPTION 'Abgelaufene Mitgliedschaft wirkt (%)', n; END IF;
  SELECT count(*) INTO n FROM effective_project_permissions(p1, 'dddddddd-0000-7000-8000-0000000000a6'); IF n <> 0 THEN RAISE EXCEPTION 'Benutzer ohne Projekt hat Rechte (%)', n; END IF;
END $$;

-- Mandantentrennung: Admin eines anderen Mandanten hat im fremden Projekt keine Rechte
SELECT set_config('app.tenant_id', 'eeeeeeee-0000-7000-8000-000000000001', true);
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM effective_project_permissions('dddddddd-0000-7000-8000-0000000000b1', 'eeeeeeee-0000-7000-8000-0000000000a1');
  IF n <> 0 THEN RAISE EXCEPTION 'Fremder Admin sieht Projekt (%)', n; END IF;
END $$;

RESET ROLE;
ROLLBACK;
\echo 'Berechtigungs-Tests bestanden.'
