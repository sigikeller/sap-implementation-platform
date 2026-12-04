-- Prueft Migration 0019: Project Deliverables (Schluessel je Projekt eindeutig, Parent per Composite-FK im selben Projekt,
-- Selbstverweis als Gruppenkopf, Parent mit Kindern nicht loeschbar, Auswahllisten, Rechte der Standardrollen).
-- Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/deliverables.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES ('cccccccc-9000-7000-8000-000000000001', 'DL', 'deliv-1');
SELECT set_config('app.tenant_id', 'cccccccc-9000-7000-8000-000000000001', true);
SELECT seed_default_lookups('cccccccc-9000-7000-8000-000000000001');
SELECT seed_default_role_permissions('cccccccc-9000-7000-8000-000000000001');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('cccccccc-9000-7000-8000-0000000000b1', 'cccccccc-9000-7000-8000-000000000001', 'DL1', 'Projekt 1', 'greenfield'),
  ('cccccccc-9000-7000-8000-0000000000b2', 'cccccccc-9000-7000-8000-000000000001', 'DL2', 'Projekt 2', 'greenfield');

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'cccccccc-9000-7000-8000-000000000001', true);

-- Gruppe SHL: SHL ist Kopf (zeigt auf sich selbst), DMOC gehoert dazu
INSERT INTO deliverable (id, tenant_id, project_id, deliverable_id, name, area, document_type, store_location, formality, parent_ref_id) VALUES
  ('cccccccc-9000-7000-8000-0000000000d1', 'cccccccc-9000-7000-8000-000000000001', 'cccccccc-9000-7000-8000-0000000000b1', 'SHL', 'Stakeholder List', 'data_migration', 'excel', 'sharepoint', 'informal', 'cccccccc-9000-7000-8000-0000000000d1'),
  ('cccccccc-9000-7000-8000-0000000000d2', 'cccccccc-9000-7000-8000-000000000001', 'cccccccc-9000-7000-8000-0000000000b1', 'DMOC', 'DM Organizational Chart', 'data_migration', 'excel', 'sharepoint', 'informal', 'cccccccc-9000-7000-8000-0000000000d1'),
  ('cccccccc-9000-7000-8000-0000000000d3', 'cccccccc-9000-7000-8000-000000000001', 'cccccccc-9000-7000-8000-0000000000b1', 'N/R', 'Not Required', 'general', NULL, NULL, 'informal', NULL),
  ('cccccccc-9000-7000-8000-0000000000d4', 'cccccccc-9000-7000-8000-000000000001', 'cccccccc-9000-7000-8000-0000000000b2', 'SHL', 'Stakeholder List (Projekt 2)', NULL, NULL, NULL, NULL, NULL);

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM lookup_value WHERE list_key IN ('deliverable_area', 'deliverable_document_type', 'store_location', 'deliverable_formality');
  IF n <> 14 THEN RAISE EXCEPTION 'Deliverable-Auswahllisten: % Werte, erwartet 14', n; END IF;
  SELECT count(*) INTO n FROM v_deliverable_export WHERE parent_key = 'SHL';
  IF n <> 2 THEN RAISE EXCEPTION 'Export-View: % Zeilen mit Parent SHL, erwartet 2', n; END IF;

  -- gleicher Schluessel im selben Projekt: abgelehnt
  BEGIN
    INSERT INTO deliverable (id, tenant_id, project_id, deliverable_id, name) VALUES
      (gen_random_uuid(), 'cccccccc-9000-7000-8000-000000000001', 'cccccccc-9000-7000-8000-0000000000b1', 'SHL', 'Doppelt');
    RAISE EXCEPTION 'doppelter Schluessel wurde angenommen';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  -- leerer Name: abgelehnt
  BEGIN
    INSERT INTO deliverable (id, tenant_id, project_id, deliverable_id, name) VALUES
      (gen_random_uuid(), 'cccccccc-9000-7000-8000-000000000001', 'cccccccc-9000-7000-8000-0000000000b1', 'X1', ' ');
    RAISE EXCEPTION 'leerer Name wurde angenommen';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  -- Parent aus einem anderen Projekt: abgelehnt (Composite-FK)
  BEGIN
    INSERT INTO deliverable (id, tenant_id, project_id, deliverable_id, name, parent_ref_id) VALUES
      (gen_random_uuid(), 'cccccccc-9000-7000-8000-000000000001', 'cccccccc-9000-7000-8000-0000000000b1', 'X2', 'Fremd', 'cccccccc-9000-7000-8000-0000000000d4');
    RAISE EXCEPTION 'Parent aus anderem Projekt wurde angenommen';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  -- Parent mit Kindern nicht loeschbar
  BEGIN
    DELETE FROM deliverable WHERE id = 'cccccccc-9000-7000-8000-0000000000d1';
    RAISE EXCEPTION 'Parent mit Kindern wurde geloescht';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  -- Kopf, der nur auf sich selbst zeigt, ist loeschbar
  DELETE FROM deliverable WHERE id = 'cccccccc-9000-7000-8000-0000000000d2';
  DELETE FROM deliverable WHERE id = 'cccccccc-9000-7000-8000-0000000000d1';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Kopf mit Selbstverweis nicht geloescht'; END IF;
END $$;

RESET ROLE;

-- Rechte der Standardrollen: PROJECT_MANAGER liest und schreibt, VIEWER liest nur
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM role_permission rp JOIN role r ON r.id = rp.role_id JOIN permission p ON p.id = rp.permission_id
  WHERE r.tenant_id = 'cccccccc-9000-7000-8000-000000000001' AND r.key = 'PROJECT_MANAGER' AND p.key IN ('deliverables.read', 'deliverables.write');
  IF n <> 2 THEN RAISE EXCEPTION 'PROJECT_MANAGER: % Deliverable-Rechte, erwartet 2', n; END IF;
  SELECT count(*) INTO n FROM role_permission rp JOIN role r ON r.id = rp.role_id JOIN permission p ON p.id = rp.permission_id
  WHERE r.tenant_id = 'cccccccc-9000-7000-8000-000000000001' AND r.key = 'VIEWER' AND p.key LIKE 'deliverables.%';
  IF n <> 1 THEN RAISE EXCEPTION 'VIEWER: % Deliverable-Rechte, erwartet 1 (nur lesen)', n; END IF;
END $$;

ROLLBACK;
\echo 'deliverables.sql: OK'
