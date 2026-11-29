-- Prueft das Data Mapping (Migration 0007): Projektgrenzen per Composite-FK, ein aktiver Kopf je Objekt,
-- eindeutige Zeilennummer, Standardrechte, Mandantentrennung. Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/mapping.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES
  ('cccccccc-2000-7000-8000-000000000001', 'M1', 'map-1'), ('dddddddd-2000-7000-8000-000000000001', 'M2', 'map-2');
SELECT set_config('app.tenant_id', 'cccccccc-2000-7000-8000-000000000001', true);
SELECT seed_default_role_permissions('cccccccc-2000-7000-8000-000000000001');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('cccccccc-2000-7000-8000-0000000000b1', 'cccccccc-2000-7000-8000-000000000001', 'M1', 'Projekt 1', 'greenfield'),
  ('cccccccc-2000-7000-8000-0000000000b2', 'cccccccc-2000-7000-8000-000000000001', 'M2', 'Projekt 2', 'greenfield');
INSERT INTO migration_object (id, tenant_id, project_id, object_id, object_name) VALUES
  ('cccccccc-2000-7000-8000-0000000000c1', 'cccccccc-2000-7000-8000-000000000001', 'cccccccc-2000-7000-8000-0000000000b1', 'GLA', 'G/L');
INSERT INTO site (id, tenant_id, project_id, site_id, site_name, country_code) VALUES
  ('cccccccc-2000-7000-8000-0000000000d1', 'cccccccc-2000-7000-8000-000000000001', 'cccccccc-2000-7000-8000-0000000000b1', 'S1', 'Eigener Standort', 'CH'),
  ('cccccccc-2000-7000-8000-0000000000d2', 'cccccccc-2000-7000-8000-000000000001', 'cccccccc-2000-7000-8000-0000000000b2', 'S2', 'Fremder Standort', 'CH');

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'cccccccc-2000-7000-8000-000000000001', true);

DO $$
DECLARE n int;
BEGIN
  -- Standardrechte
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE p.key = 'mapping.write' AND r.key IN ('admin', 'project_manager', 'FDO');
  IF n <> 3 THEN RAISE EXCEPTION 'mapping.write: admin, project_manager und FDO erwartet (%)', n; END IF;
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE p.key = 'mapping.write' AND r.key IN ('BDO', 'viewer');
  IF n <> 0 THEN RAISE EXCEPTION 'BDO/viewer duerfen kein mapping.write haben (%)', n; END IF;

  INSERT INTO mapping_sheet (id, tenant_id, project_id, migration_object_id, title)
    VALUES ('cccccccc-2000-7000-8000-0000000000e1', 'cccccccc-2000-7000-8000-000000000001', 'cccccccc-2000-7000-8000-0000000000b1', 'cccccccc-2000-7000-8000-0000000000c1', 'Kopf');

  -- zweiter aktiver Kopf fuer dasselbe Objekt muss scheitern
  BEGIN
    INSERT INTO mapping_sheet (id, tenant_id, project_id, migration_object_id, title)
      VALUES ('cccccccc-2000-7000-8000-0000000000e2', 'cccccccc-2000-7000-8000-000000000001', 'cccccccc-2000-7000-8000-0000000000b1', 'cccccccc-2000-7000-8000-0000000000c1', 'Doppelt');
    RAISE EXCEPTION 'zweiter aktiver Kopf haette abgelehnt werden muessen';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- eigener Standort: ok
  INSERT INTO mapping_line (id, tenant_id, project_id, mapping_sheet_id, line_no, site_ref_id, target_field)
    VALUES ('cccccccc-2000-7000-8000-0000000000f1', 'cccccccc-2000-7000-8000-000000000001', 'cccccccc-2000-7000-8000-0000000000b1', 'cccccccc-2000-7000-8000-0000000000e1', 1, 'cccccccc-2000-7000-8000-0000000000d1', 'SAKNR');

  -- Standort eines anderen Projekts: Composite-FK muss ablehnen
  BEGIN
    INSERT INTO mapping_line (id, tenant_id, project_id, mapping_sheet_id, line_no, site_ref_id)
      VALUES ('cccccccc-2000-7000-8000-0000000000f2', 'cccccccc-2000-7000-8000-000000000001', 'cccccccc-2000-7000-8000-0000000000b1', 'cccccccc-2000-7000-8000-0000000000e1', 2, 'cccccccc-2000-7000-8000-0000000000d2');
    RAISE EXCEPTION 'Standort aus fremdem Projekt haette abgelehnt werden muessen';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  -- doppelte Zeilennummer
  BEGIN
    INSERT INTO mapping_line (id, tenant_id, project_id, mapping_sheet_id, line_no)
      VALUES ('cccccccc-2000-7000-8000-0000000000f3', 'cccccccc-2000-7000-8000-000000000001', 'cccccccc-2000-7000-8000-0000000000b1', 'cccccccc-2000-7000-8000-0000000000e1', 1);
    RAISE EXCEPTION 'doppelte Zeilennummer haette abgelehnt werden muessen';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- archivierter Kopf gibt das Objekt frei
  UPDATE mapping_sheet SET archived_at = now() WHERE id = 'cccccccc-2000-7000-8000-0000000000e1';
  INSERT INTO mapping_sheet (id, tenant_id, project_id, migration_object_id, title)
    VALUES ('cccccccc-2000-7000-8000-0000000000e3', 'cccccccc-2000-7000-8000-000000000001', 'cccccccc-2000-7000-8000-0000000000b1', 'cccccccc-2000-7000-8000-0000000000c1', 'Neuer Kopf');
END $$;

-- anderer Mandant sieht nichts
SELECT set_config('app.tenant_id', 'dddddddd-2000-7000-8000-000000000001', true);
DO $$
DECLARE n int;
BEGIN
  SELECT (SELECT count(*) FROM mapping_sheet) + (SELECT count(*) FROM mapping_line) INTO n;
  IF n <> 0 THEN RAISE EXCEPTION 'fremder Mandant sieht % Mapping-Zeilen', n; END IF;
END $$;

ROLLBACK;
\echo 'mapping.sql: OK'
