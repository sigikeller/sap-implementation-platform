-- Prueft die Archiv-Spalten (Migration 0006): Standard NULL, Archivieren/Wiederherstellen, Schluessel bleibt belegt, Mandantentrennung.
-- Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/archive.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES
  ('aaaaaaaa-1000-7000-8000-000000000001', 'A1', 'arch-1'), ('bbbbbbbb-1000-7000-8000-000000000001', 'A2', 'arch-2');
SELECT set_config('app.tenant_id', 'aaaaaaaa-1000-7000-8000-000000000001', true);
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES ('aaaaaaaa-1000-7000-8000-000000000002', 'aaaaaaaa-1000-7000-8000-000000000001', 'Org', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('aaaaaaaa-1000-7000-8000-0000000000a1', 'aaaaaaaa-1000-7000-8000-000000000001', 'aaaaaaaa-1000-7000-8000-000000000002', 'a@x.ch', 'A');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('aaaaaaaa-1000-7000-8000-0000000000b1', 'aaaaaaaa-1000-7000-8000-000000000001', 'AR1', 'Archivtest', 'greenfield');
INSERT INTO wave (id, tenant_id, project_id, sequence_no, name, wave_id) VALUES
  ('aaaaaaaa-1000-7000-8000-0000000000c1', 'aaaaaaaa-1000-7000-8000-000000000001', 'aaaaaaaa-1000-7000-8000-0000000000b1', 1, 'Welle', 'W1');

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'aaaaaaaa-1000-7000-8000-000000000001', true);

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM wave WHERE archived_at IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'neue Welle muss aktiv sein (%)', n; END IF;

  UPDATE wave SET archived_at = now(), archived_by = 'aaaaaaaa-1000-7000-8000-0000000000a1' WHERE wave_id = 'W1';
  SELECT count(*) INTO n FROM wave WHERE archived_at IS NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'archivierte Welle darf nicht aktiv sein (%)', n; END IF;

  -- der fachliche Schluessel bleibt belegt, damit die Wiederherstellung keinen Konflikt ausloest
  BEGIN
    INSERT INTO wave (id, tenant_id, project_id, sequence_no, name, wave_id)
      VALUES ('aaaaaaaa-1000-7000-8000-0000000000c2', 'aaaaaaaa-1000-7000-8000-000000000001', 'aaaaaaaa-1000-7000-8000-0000000000b1', 2, 'Doppelt', 'W1');
    RAISE EXCEPTION 'doppelte Wave-ID haette abgelehnt werden muessen';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  UPDATE wave SET archived_at = NULL, archived_by = NULL WHERE wave_id = 'W1';
  SELECT count(*) INTO n FROM wave WHERE archived_at IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'wiederhergestellte Welle muss aktiv sein (%)', n; END IF;
END $$;

-- anderer Mandant sieht nichts
SELECT set_config('app.tenant_id', 'bbbbbbbb-1000-7000-8000-000000000001', true);
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM wave;
  IF n <> 0 THEN RAISE EXCEPTION 'fremder Mandant sieht % Wellen', n; END IF;
END $$;

ROLLBACK;
\echo 'archive.sql: OK'
