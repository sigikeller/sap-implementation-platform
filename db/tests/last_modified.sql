-- Prueft Migration 0020: jede Tabelle mit tenant_id hat updated_at (timestamptz) und updated_by sowie den Trigger,
-- der beide bei INSERT und UPDATE setzt (Benutzer aus app.user_id; gesendete Werte werden ueberschrieben).
-- Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/last_modified.sql
BEGIN;

DO $$
DECLARE missing text;
BEGIN
  SELECT string_agg(c.table_name, ', ') INTO missing
  FROM information_schema.columns c
  JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
  WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id' AND tb.table_type = 'BASE TABLE'
    AND (NOT EXISTS (SELECT 1 FROM information_schema.columns x WHERE x.table_schema = 'public' AND x.table_name = c.table_name
                       AND x.column_name = 'updated_at' AND x.data_type = 'timestamp with time zone' AND x.is_nullable = 'NO')
      OR NOT EXISTS (SELECT 1 FROM information_schema.columns x WHERE x.table_schema = 'public' AND x.table_name = c.table_name AND x.column_name = 'updated_by')
      OR NOT EXISTS (SELECT 1 FROM pg_trigger tg JOIN pg_class cl ON cl.oid = tg.tgrelid
                     WHERE cl.relname = c.table_name AND tg.tgname = 'trg_touch_record' AND NOT tg.tgisinternal));
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'Ohne updated_at/updated_by/Trigger: %', missing; END IF;
END $$;

INSERT INTO tenant (id, name, slug) VALUES ('cccccccc-a000-7000-8000-000000000001', 'LM', 'lastmod-1');
SELECT set_config('app.tenant_id', 'cccccccc-a000-7000-8000-000000000001', true);
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES ('cccccccc-a000-7000-8000-0000000000a1', 'cccccccc-a000-7000-8000-000000000001', 'Org', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('cccccccc-a000-7000-8000-0000000000e1', 'cccccccc-a000-7000-8000-000000000001', 'cccccccc-a000-7000-8000-0000000000a1', 'a@example.com', 'Anna'),
  ('cccccccc-a000-7000-8000-0000000000e2', 'cccccccc-a000-7000-8000-000000000001', 'cccccccc-a000-7000-8000-0000000000a1', 'b@example.com', 'Ben');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('cccccccc-a000-7000-8000-0000000000b1', 'cccccccc-a000-7000-8000-000000000001', 'LM1', 'Projekt', 'greenfield');

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'cccccccc-a000-7000-8000-000000000001', true);
SELECT set_config('app.user_id', 'cccccccc-a000-7000-8000-0000000000e1', true);

-- Anlegen: Benutzer der Sitzung, auch wenn ein anderer mitgesendet wird
INSERT INTO site (id, tenant_id, project_id, site_id, site_name, country_code, updated_by, updated_at) VALUES
  ('cccccccc-a000-7000-8000-0000000000c1', 'cccccccc-a000-7000-8000-000000000001', 'cccccccc-a000-7000-8000-0000000000b1', 'CH01', 'Zuerich', 'CH',
   'cccccccc-a000-7000-8000-0000000000e2', '2000-01-01');

DO $$
DECLARE r record;
BEGIN
  SELECT updated_by, updated_at, app_user_name(updated_by) AS who INTO r FROM site WHERE id = 'cccccccc-a000-7000-8000-0000000000c1';
  IF r.updated_by <> 'cccccccc-a000-7000-8000-0000000000e1' THEN RAISE EXCEPTION 'INSERT: updated_by %', r.updated_by; END IF;
  IF r.updated_at <> now() THEN RAISE EXCEPTION 'INSERT: updated_at %', r.updated_at; END IF;
  IF r.who <> 'Anna' THEN RAISE EXCEPTION 'app_user_name: %', r.who; END IF;
END $$;

-- Aendern durch einen anderen Benutzer
SELECT set_config('app.user_id', 'cccccccc-a000-7000-8000-0000000000e2', true);
UPDATE site SET site_name = 'Zuerich HQ' WHERE id = 'cccccccc-a000-7000-8000-0000000000c1';
DO $$
DECLARE r record;
BEGIN
  SELECT updated_by, app_user_name(updated_by) AS who INTO r FROM site WHERE id = 'cccccccc-a000-7000-8000-0000000000c1';
  IF r.who <> 'Ben' THEN RAISE EXCEPTION 'UPDATE: geaendert von %, erwartet Ben', r.who; END IF;
END $$;

-- Ohne Benutzer (z. B. Migration): updated_by leer
SELECT set_config('app.user_id', '', true);
UPDATE site SET site_name = 'Zuerich' WHERE id = 'cccccccc-a000-7000-8000-0000000000c1';
DO $$
BEGIN
  IF (SELECT updated_by FROM site WHERE id = 'cccccccc-a000-7000-8000-0000000000c1') IS NOT NULL THEN
    RAISE EXCEPTION 'ohne Benutzer: updated_by gesetzt';
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
\echo 'last_modified.sql: OK'
