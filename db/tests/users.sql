-- Prueft Migration 0017: Zusatzfelder am Benutzer, User-ID (user_code) je Mandant eindeutig, Mandantentrennung.
-- Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/users.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES
  ('cccccccc-7000-7000-8000-000000000001', 'U1', 'usr-1'),
  ('cccccccc-7000-7000-8000-000000000002', 'U2', 'usr-2');
SELECT set_config('app.tenant_id', 'cccccccc-7000-7000-8000-000000000001', true);
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('cccccccc-7000-7000-8000-0000000000a1', 'cccccccc-7000-7000-8000-000000000001', 'Org 1', 'owner');
SELECT set_config('app.tenant_id', 'cccccccc-7000-7000-8000-000000000002', true);
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('cccccccc-7000-7000-8000-0000000000a2', 'cccccccc-7000-7000-8000-000000000002', 'Org 2', 'owner');

SET LOCAL ROLE sap_app;

-- Mandant 1: Benutzer mit allen neuen Feldern
SELECT set_config('app.tenant_id', 'cccccccc-7000-7000-8000-000000000001', true);
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name, nickname, email_2, user_code) VALUES
  ('cccccccc-7000-7000-8000-0000000000b1', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000a1',
   'u1@example.test', 'Eva Muster', 'Evi', 'eva.private@example.test', 'EMU'),
  ('cccccccc-7000-7000-8000-0000000000b2', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000a1',
   'u2@example.test', 'Ohne Code', NULL, NULL, NULL),
  ('cccccccc-7000-7000-8000-0000000000b3', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000a1',
   'u3@example.test', 'Auch ohne Code', NULL, NULL, NULL);

DO $$
BEGIN
  -- gleiche User-ID im selben Mandanten: abgelehnt
  BEGIN
    INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name, user_code) VALUES
      ('cccccccc-7000-7000-8000-0000000000b4', 'cccccccc-7000-7000-8000-000000000001', 'cccccccc-7000-7000-8000-0000000000a1', 'u4@example.test', 'Doppelt', 'EMU');
    RAISE EXCEPTION 'doppelte User-ID wurde angenommen';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  -- mehr als 20 Zeichen: abgelehnt
  BEGIN
    UPDATE app_user SET user_code = repeat('X', 21) WHERE id = 'cccccccc-7000-7000-8000-0000000000b2';
    RAISE EXCEPTION 'User-ID mit 21 Zeichen wurde angenommen';
  EXCEPTION WHEN string_data_right_truncation THEN NULL;
  END;
END $$;

-- Mandant 2: dieselbe User-ID ist erlaubt, Mandant 1 ist unsichtbar
SELECT set_config('app.tenant_id', 'cccccccc-7000-7000-8000-000000000002', true);
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name, user_code) VALUES
  ('cccccccc-7000-7000-8000-0000000000c1', 'cccccccc-7000-7000-8000-000000000002', 'cccccccc-7000-7000-8000-0000000000a2', 'u1@example.test', 'Andere Eva', 'EMU');
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM app_user WHERE nickname = 'Evi' OR email_2 IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'Mandant 2 sieht Zusatzfelder von Mandant 1 (% Zeilen)', n; END IF;
END $$;

ROLLBACK;
\echo 'users.sql: OK'
