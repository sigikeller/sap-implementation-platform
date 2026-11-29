-- =====================================================================
-- 0004: Wave-ID (fachlicher Schluessel), Mandanten-Einstellungen, Mandanten-Administrator
-- Aenderungen an Rechten (is_tenant_admin) und Mandantentrennung (tenant_setting): menschliche Pruefung noetig.
-- =====================================================================

-- 1) Wave-ID: fachlicher Schluessel je Projekt (z. B. W1, CH_WAVE_1). Das erlaubte Muster ist je Mandant
--    konfigurierbar (tenant_setting 'id_patterns') und wird in der Anwendung geprueft; die Datenbank prueft nur
--    die Grundform. Bestehende Wellen erhalten W<Nr.>.
ALTER TABLE wave ADD COLUMN wave_id varchar(20);

DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);   -- FORCE RLS gilt auch fuer die Besitzerrolle
    UPDATE wave SET wave_id = 'W' || sequence_no WHERE wave_id IS NULL;
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;

ALTER TABLE wave ALTER COLUMN wave_id SET NOT NULL;
ALTER TABLE wave ADD CONSTRAINT wave_wave_id_form CHECK (wave_id <> '' AND wave_id = btrim(wave_id));
ALTER TABLE wave ADD CONSTRAINT wave_project_id_wave_id_key UNIQUE (project_id, wave_id);

-- 2) Mandanten-Administrator: darf den Konfigurator (tenant_setting) aendern. Gaeste nie.
ALTER TABLE app_user ADD COLUMN is_tenant_admin boolean NOT NULL DEFAULT false;
ALTER TABLE app_user ADD CONSTRAINT app_user_admin_not_guest CHECK (NOT (is_tenant_admin AND is_guest));

-- 3) Mandanten-Einstellungen (Konfigurator): je Gruppe ein JSON-Dokument.
--    Gruppen: branding (Titel, Logos als https-URL), defaults (Standardsprache), id_patterns (Regex je fachlichem Schluessel).
--    Logos sind Dateien und gehoeren nicht in die Datenbank; hier steht nur die URL.
CREATE TABLE tenant_setting (
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  key text NOT NULL CHECK (key ~ '^[a-z_]{1,50}$'),
  value jsonb NOT NULL,
  updated_by uuid REFERENCES app_user(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_setting TO sap_app;
ALTER TABLE tenant_setting ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_setting FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_setting
  USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
