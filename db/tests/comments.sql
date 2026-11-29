-- Prueft die Kommentare (Migration 0009): Standardrechte, Projektbezug, Mandantentrennung, Log nur anhaengen.
-- Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/comments.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES
  ('cccccccc-3000-7000-8000-000000000001', 'C1', 'cmt-1'), ('dddddddd-3000-7000-8000-000000000001', 'C2', 'cmt-2');
SELECT set_config('app.tenant_id', 'cccccccc-3000-7000-8000-000000000001', true);
SELECT seed_default_role_permissions('cccccccc-3000-7000-8000-000000000001');
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('cccccccc-3000-7000-8000-0000000000a1', 'cccccccc-3000-7000-8000-000000000001', 'Org', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('cccccccc-3000-7000-8000-0000000000a2', 'cccccccc-3000-7000-8000-000000000001', 'cccccccc-3000-7000-8000-0000000000a1', 'c1@example.test', 'Kommentator');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('cccccccc-3000-7000-8000-0000000000b1', 'cccccccc-3000-7000-8000-000000000001', 'C1', 'Projekt', 'greenfield');
SELECT set_config('app.tenant_id', 'dddddddd-3000-7000-8000-000000000001', true);
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('dddddddd-3000-7000-8000-0000000000a1', 'dddddddd-3000-7000-8000-000000000001', 'Org', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('dddddddd-3000-7000-8000-0000000000a2', 'dddddddd-3000-7000-8000-000000000001', 'dddddddd-3000-7000-8000-0000000000a1', 'c2@example.test', 'Fremder');
SELECT set_config('app.tenant_id', 'cccccccc-3000-7000-8000-000000000001', true);

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'cccccccc-3000-7000-8000-000000000001', true);

DO $$
DECLARE n int;
BEGIN
  -- Standardrechte: comments.write fuer admin, project_manager, FDO, BDO; nicht fuer viewer
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE p.key = 'comments.write' AND r.key IN ('admin', 'project_manager', 'FDO', 'BDO');
  IF n <> 4 THEN RAISE EXCEPTION 'comments.write: admin, project_manager, FDO, BDO erwartet (%)', n; END IF;
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE p.key = 'comments.write' AND r.key = 'viewer';
  IF n <> 0 THEN RAISE EXCEPTION 'viewer darf kein comments.write haben (%)', n; END IF;

  -- Anlegen im eigenen Mandanten
  INSERT INTO record_comment (id, tenant_id, project_id, author_user_id, entity_type, entity_id, body)
    VALUES ('cccccccc-3000-7000-8000-0000000000e1', 'cccccccc-3000-7000-8000-000000000001', 'cccccccc-3000-7000-8000-0000000000b1',
            'cccccccc-3000-7000-8000-0000000000a2', 'wave', 'cccccccc-3000-7000-8000-0000000000f1', 'Erster Eintrag');

  -- Projekt aus fremdem Mandanten: Fremdschluessel/RLS verhindern das Anlegen
  BEGIN
    INSERT INTO record_comment (id, tenant_id, project_id, author_user_id, entity_type, entity_id, body)
      VALUES (gen_random_uuid(), 'dddddddd-3000-7000-8000-000000000001', 'cccccccc-3000-7000-8000-0000000000b1',
              'dddddddd-3000-7000-8000-0000000000a2', 'wave', 'cccccccc-3000-7000-8000-0000000000f1', 'Fremd');
    RAISE EXCEPTION 'Anlegen in fremdem Mandanten haette scheitern muessen';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END;

  -- Log: Aendern und Loeschen sind nicht erlaubt
  BEGIN
    UPDATE record_comment SET body = 'geaendert' WHERE id = 'cccccccc-3000-7000-8000-0000000000e1';
    RAISE EXCEPTION 'Aendern haette scheitern muessen';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    DELETE FROM record_comment WHERE id = 'cccccccc-3000-7000-8000-0000000000e1';
    RAISE EXCEPTION 'Loeschen haette scheitern muessen';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- Anderer Mandant sieht nichts; ohne Kontext ebenfalls nichts
SELECT set_config('app.tenant_id', 'dddddddd-3000-7000-8000-000000000001', true);
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM record_comment;
  IF n <> 0 THEN RAISE EXCEPTION 'Mandant 2 sieht % Kommentare', n; END IF;
END $$;
SELECT set_config('app.tenant_id', '', true);
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM record_comment;
  IF n <> 0 THEN RAISE EXCEPTION 'Ohne Mandantenkontext sichtbar: %', n; END IF;
END $$;

ROLLBACK;
\echo comments.sql: OK
