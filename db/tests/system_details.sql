-- Prueft Migration 0018: System Details (SID + Client je Projekt eindeutig, Client dreistellig, Projektgrenze,
-- Kopf nicht loeschbar solange Details bestehen, Auswahlliste system_tier).
-- Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/system_details.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES ('cccccccc-8000-7000-8000-000000000001', 'SD', 'sysdet-1');
SELECT set_config('app.tenant_id', 'cccccccc-8000-7000-8000-000000000001', true);
SELECT seed_default_lookups('cccccccc-8000-7000-8000-000000000001');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('cccccccc-8000-7000-8000-0000000000b1', 'cccccccc-8000-7000-8000-000000000001', 'SD1', 'Projekt 1', 'greenfield'),
  ('cccccccc-8000-7000-8000-0000000000b2', 'cccccccc-8000-7000-8000-000000000001', 'SD2', 'Projekt 2', 'greenfield');
INSERT INTO system (id, tenant_id, project_id, system_id, system_name, system_type) VALUES
  ('cccccccc-8000-7000-8000-0000000000c1', 'cccccccc-8000-7000-8000-000000000001', 'cccccccc-8000-7000-8000-0000000000b1', 'S4H', 'S/4HANA', 'target'),
  ('cccccccc-8000-7000-8000-0000000000c2', 'cccccccc-8000-7000-8000-000000000001', 'cccccccc-8000-7000-8000-0000000000b2', 'S4H', 'S/4HANA (Projekt 2)', 'target');

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'cccccccc-8000-7000-8000-000000000001', true);

-- Beispiel: S4H mit SX4/060 Sandbox, SD4/130 und SD4/150 Development
INSERT INTO system_detail (id, tenant_id, project_id, system_ref_id, sid, client, tier) VALUES
  (gen_random_uuid(), 'cccccccc-8000-7000-8000-000000000001', 'cccccccc-8000-7000-8000-0000000000b1', 'cccccccc-8000-7000-8000-0000000000c1', 'SX4', '060', 'sandbox'),
  (gen_random_uuid(), 'cccccccc-8000-7000-8000-000000000001', 'cccccccc-8000-7000-8000-0000000000b1', 'cccccccc-8000-7000-8000-0000000000c1', 'SD4', '130', 'development'),
  (gen_random_uuid(), 'cccccccc-8000-7000-8000-000000000001', 'cccccccc-8000-7000-8000-0000000000b1', 'cccccccc-8000-7000-8000-0000000000c1', 'SD4', '150', 'development');

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM lookup_value WHERE list_key = 'system_tier' AND key IN ('sandbox', 'development', 'quality', 'production');
  IF n <> 4 THEN RAISE EXCEPTION 'system_tier: % Werte, erwartet 4', n; END IF;
  SELECT count(*) INTO n FROM v_system_detail_export WHERE system_key = 'S4H';
  IF n <> 3 THEN RAISE EXCEPTION 'Export-View: % Zeilen, erwartet 3', n; END IF;

  -- gleiche SID + Client im selben Projekt: abgelehnt
  BEGIN
    INSERT INTO system_detail (id, tenant_id, project_id, system_ref_id, sid, client) VALUES
      (gen_random_uuid(), 'cccccccc-8000-7000-8000-000000000001', 'cccccccc-8000-7000-8000-0000000000b1', 'cccccccc-8000-7000-8000-0000000000c1', 'SD4', '130');
    RAISE EXCEPTION 'doppelte SID/Client wurde angenommen';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  -- Client nicht dreistellig: abgelehnt
  BEGIN
    INSERT INTO system_detail (id, tenant_id, project_id, system_ref_id, sid, client) VALUES
      (gen_random_uuid(), 'cccccccc-8000-7000-8000-000000000001', 'cccccccc-8000-7000-8000-0000000000b1', 'cccccccc-8000-7000-8000-0000000000c1', 'SQ4', '60');
    RAISE EXCEPTION 'Client "60" wurde angenommen';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  -- Kopf aus einem anderen Projekt: abgelehnt (Composite-FK)
  BEGIN
    INSERT INTO system_detail (id, tenant_id, project_id, system_ref_id, sid, client) VALUES
      (gen_random_uuid(), 'cccccccc-8000-7000-8000-000000000001', 'cccccccc-8000-7000-8000-0000000000b1', 'cccccccc-8000-7000-8000-0000000000c2', 'SQ4', '200');
    RAISE EXCEPTION 'System aus anderem Projekt wurde angenommen';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  -- Kopf mit Details nicht loeschbar
  BEGIN
    DELETE FROM system WHERE id = 'cccccccc-8000-7000-8000-0000000000c1';
    RAISE EXCEPTION 'System mit Details wurde geloescht';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  -- gleiche SID + Client in einem anderen Projekt: erlaubt
  INSERT INTO system_detail (id, tenant_id, project_id, system_ref_id, sid, client) VALUES
    (gen_random_uuid(), 'cccccccc-8000-7000-8000-000000000001', 'cccccccc-8000-7000-8000-0000000000b2', 'cccccccc-8000-7000-8000-0000000000c2', 'SD4', '130');
END $$;

RESET ROLE;
ROLLBACK;
\echo 'system_details.sql: OK'
