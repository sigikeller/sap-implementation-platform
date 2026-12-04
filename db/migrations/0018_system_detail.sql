-- =====================================================================
-- 0018: System Details (Positionen unter einem System)
--  * system bleibt der Kopf (z. B. S4H "S/4HANA"); Migrationsobjekte, Scope und Mapping verweisen weiter darauf.
--  * system_detail: eine Zeile je SAP-System-ID (SID) und Mandant (Client), z. B. SX4/060 Sandbox,
--    SD4/130 und SD4/150 Development. Tier (Sandbox, Development, Quality, Production) als Auswahlliste system_tier.
--  * SID ist ein fachlicher Schluessel (hoechstens 20 Zeichen, Form ueber das ID-Muster "sid" im Konfigurator);
--    die Spalte heisst sid, weil system_id schon der Schluessel des Kopfes ist. Fremdschluessel auf den Kopf: system_ref_id.
--  * SID + Client je Projekt eindeutig (auch im Papierkorb reserviert); Client dreistellig (000-999).
-- Neue Tabelle mit tenant_id, RLS-Policy und Fall in db/tests/rls.sql (Regel 1), Projektgrenze per Composite-FK (Regel 4),
-- Papierkorb-Spalten (Regel 13), Export-View mit Kommentar-Log (Muster 0010).
-- Menschliche Pruefung noetig (RLS, Migration).
-- =====================================================================

CREATE TABLE system_detail (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  project_id uuid NOT NULL REFERENCES project(id),
  system_ref_id uuid NOT NULL,
  sid varchar(20) NOT NULL CHECK (sid <> '' AND sid = btrim(sid)),
  client varchar(3) NOT NULL CHECK (client ~ '^[0-9]{3}$'),
  tier text,                         -- Schluessel der Auswahlliste system_tier, optional
  description text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  archived_by uuid REFERENCES app_user(id),
  FOREIGN KEY (system_ref_id, project_id) REFERENCES system (id, project_id),
  CONSTRAINT system_detail_project_sid_client_key UNIQUE (project_id, sid, client),
  UNIQUE (id, project_id)            -- Ziel fuer Composite-FK
);
CREATE INDEX idx_system_detail_system ON system_detail (system_ref_id);

-- ---------------------------------------------------------------------
-- RLS (Regel 1)
-- ---------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON system_detail TO sap_app;
ALTER TABLE system_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_detail FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON system_detail
  USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());

-- Export-View mit Schluessel des Kopfes und Kommentar-Log (Muster 0010)
CREATE VIEW v_system_detail_export WITH (security_invoker = true) AS
SELECT t.*, s.system_id AS system_key, s.system_name, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM system_detail t
JOIN system s ON s.id = t.system_ref_id
LEFT JOIN v_comment_summary cs ON cs.entity_type = 'system_detail' AND cs.entity_id = t.id;
GRANT SELECT ON v_system_detail_export TO sap_app;

-- ---------------------------------------------------------------------
-- Auswahlliste system_tier
-- ---------------------------------------------------------------------
CREATE FUNCTION seed_system_tier_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO lookup_value (id, tenant_id, list_key, key, label, sort_order) VALUES
    (gen_random_uuid(), p_tenant, 'system_tier', 'sandbox', 'Sandbox', 1),
    (gen_random_uuid(), p_tenant, 'system_tier', 'development', 'Development', 2),
    (gen_random_uuid(), p_tenant, 'system_tier', 'quality', 'Quality', 3),
    (gen_random_uuid(), p_tenant, 'system_tier', 'production', 'Production', 4)
  ON CONFLICT (tenant_id, list_key, key) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_system_tier_lookups(uuid) FROM PUBLIC;

-- Neue Mandanten: bisherige Standardlisten + system_tier
ALTER FUNCTION seed_default_lookups(uuid) RENAME TO seed_default_lookups_0016;
REVOKE EXECUTE ON FUNCTION seed_default_lookups_0016(uuid) FROM PUBLIC;
CREATE FUNCTION seed_default_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_default_lookups_0016(p_tenant);
  PERFORM seed_system_tier_lookups(p_tenant);
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_lookups(uuid) FROM PUBLIC;

-- Bestehende Mandanten (Mandant je Durchlauf, FORCE RLS)
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    PERFORM seed_system_tier_lookups(t.id);
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
