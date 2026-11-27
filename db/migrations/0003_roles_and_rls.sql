-- =====================================================================
-- Anwendungsrolle, Rechte und Row-Level-Security (Mandantentrennung)
-- Prinzip: Die API verbindet sich als sap_app und setzt je Transaktion app.tenant_id.
-- Ohne gesetzten Mandanten sieht und aendert sie nichts (fail closed).
-- Migrationen laufen mit der Besitzerrolle; mit FORCE RLS gilt die Policy auch dort,
-- Seeds/Datenmigrationen setzen daher ebenfalls app.tenant_id (Superuser umgehen RLS).
-- =====================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sap_app') THEN
    CREATE ROLE sap_app NOLOGIN NOSUPERUSER NOBYPASSRLS;   -- Login/Passwort setzt der Betrieb
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS uuid
LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;

GRANT USAGE ON SCHEMA public TO sap_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sap_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sap_app;
GRANT EXECUTE ON FUNCTION app_current_tenant() TO sap_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sap_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sap_app;

-- Systemtabellen: nicht durch die Anwendung aenderbar
REVOKE INSERT, UPDATE, DELETE ON tenant FROM sap_app;       -- Mandanten legt eine Admin-Funktion an
REVOKE INSERT, UPDATE, DELETE ON permission FROM sap_app;   -- globaler Berechtigungskatalog
REVOKE UPDATE, DELETE ON audit_log FROM sap_app;            -- append-only
REVOKE EXECUTE ON FUNCTION seed_default_lookups(uuid) FROM PUBLIC;

-- Policy je Tabelle mit tenant_id
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
    WHERE c.relkind = 'r'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.relname);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', r.relname);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', r.relname);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant())', r.relname);
  END LOOP;
END $$;

-- tenant: nur der eigene Mandant ist lesbar (ohne FORCE: die Besitzerrolle darf Mandanten anlegen)
ALTER TABLE tenant ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_self ON tenant FOR SELECT USING (id = app_current_tenant());

-- role_permission hat keine tenant_id: Zugriff folgt der (bereits gefilterten) Rolle
ALTER TABLE role_permission ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permission FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON role_permission
  USING (EXISTS (SELECT 1 FROM role r WHERE r.id = role_permission.role_id))
  WITH CHECK (EXISTS (SELECT 1 FROM role r WHERE r.id = role_permission.role_id));

-- Views arbeiten mit den Rechten des Aufrufers (PostgreSQL 15+), sonst gilt die Policy des Besitzers
DO $$
DECLARE v record;
BEGIN
  IF current_setting('server_version_num')::int >= 150000 THEN
    FOR v IN SELECT viewname FROM pg_views WHERE schemaname = 'public' LOOP
      EXECUTE format('ALTER VIEW %I SET (security_invoker = true)', v.viewname);
    END LOOP;
  END IF;
END $$;
