-- =====================================================================
-- 0011: Dokument-Links an allen Datensaetzen (vorerst nur Verweise, keine eigenen Dateien)
-- Nutzt das bestehende Dokumentenmodell aus 0001 (Regel 8):
--   document          = Dokument (Titel, Dokumentart, Sichtbarkeit)
--   document_version  = Version mit Verweis (storage_provider 'url' + external_url, Version als Freitext)
--   document_link     = Verknuepfung Dokument -> Datensatz (polymorph ueber entity_type + entity_id, wie record_comment)
-- Dokumentart ueber lookup_value (Liste document_type, im Konfigurator pflegbar, Regel 5).
-- Neues Recht documents.write; Lesen darf, wer den Datensatz lesen darf. Externe sehen nur visibility = 'all_members' (Regel 7).
-- Keine neue Tabelle: die RLS-Policies aus 0003 gelten bereits fuer document, document_version und document_link.
-- Menschliche Pruefung noetig (Autorisierung, Migration).
-- =====================================================================

-- ---------------------------------------------------------------------
-- document: Dokumentart als Auswahlliste, Ersteller, Papierkorb, Projektgrenze
-- ---------------------------------------------------------------------
ALTER TABLE document
  ADD COLUMN document_type_id uuid REFERENCES lookup_value(id),
  ADD COLUMN created_by uuid REFERENCES app_user(id),
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archived_by uuid REFERENCES app_user(id),
  ALTER COLUMN doc_type DROP NOT NULL,   -- frueheres Freitextfeld; neu document_type_id
  ADD CONSTRAINT document_visibility_check CHECK (visibility IN ('internal', 'all_members')),
  ADD CONSTRAINT document_id_project_key UNIQUE (id, project_id);   -- Ziel fuer Composite-FK (Regel 4)

-- ---------------------------------------------------------------------
-- document_version: externer Verweis statt Datei
-- ---------------------------------------------------------------------
ALTER TABLE document_version DROP CONSTRAINT document_version_storage_provider_check;
ALTER TABLE document_version
  ADD CONSTRAINT document_version_storage_provider_check CHECK (storage_provider IN ('s3', 'sharepoint', 'url')),
  ADD COLUMN external_url text,
  ADD COLUMN version_label text,          -- Version als Freitext, z. B. '1.2', 'v3', 'Final'
  ALTER COLUMN storage_key DROP NOT NULL,
  ALTER COLUMN file_name DROP NOT NULL,
  ALTER COLUMN sha256 DROP NOT NULL,
  -- Verweis: nur http(s)-URL; gespeicherte Datei: Schluessel, Name und Pruefsumme sind Pflicht
  ADD CONSTRAINT document_version_source_check CHECK (
    (storage_provider = 'url' AND external_url ~* '^https?://' AND storage_key IS NULL)
    OR (storage_provider <> 'url' AND storage_key IS NOT NULL AND file_name IS NOT NULL AND sha256 IS NOT NULL)
  );
-- Hoechstens eine aktuelle Version je Dokument
CREATE UNIQUE INDEX uq_document_version_current ON document_version (document_id) WHERE is_current;

-- ---------------------------------------------------------------------
-- document_link: Projektgrenze, Verknuepfungsdatum, Ersteller, Papierkorb
-- Die Tabelle wurde bisher nicht beschrieben; bei vorhandenen Zeilen bricht die Migration hier bewusst ab.
-- ---------------------------------------------------------------------
ALTER TABLE document_link
  ADD COLUMN project_id uuid NOT NULL REFERENCES project(id),
  ADD COLUMN link_date timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN created_by uuid REFERENCES app_user(id),
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archived_by uuid REFERENCES app_user(id),
  ADD CONSTRAINT document_link_document_project_fk FOREIGN KEY (document_id, project_id) REFERENCES document (id, project_id);
CREATE INDEX idx_document_link_project ON document_link (project_id, entity_type, entity_id);
CREATE UNIQUE INDEX uq_document_link_active ON document_link (document_id, entity_type, entity_id) WHERE archived_at IS NULL;

-- ---------------------------------------------------------------------
-- Recht documents.write
-- ---------------------------------------------------------------------
INSERT INTO permission (key, description) VALUES
  ('documents.write', 'Dokument-Links anlegen, aendern und entfernen')
ON CONFLICT (key) DO NOTHING;

-- Standardrollen fuer neue Mandanten: wie 0009, zusaetzlich duerfen FDO und BDO Dokument-Links pflegen.
CREATE OR REPLACE FUNCTION seed_default_role_permissions(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO role (id, tenant_id, key, name, description, external_allowed) VALUES
    (gen_random_uuid(), p_tenant, 'admin',           'Administrator',        'Verwaltet Konfiguration und Benutzer', false),
    (gen_random_uuid(), p_tenant, 'project_manager', 'Projektleiter',        'Steuert Projekt, Wellen und Freigaben', false),
    (gen_random_uuid(), p_tenant, 'FDO',             'Functional Data Owner','Fachlich verantwortlich fuer ein Migrationsobjekt', true),
    (gen_random_uuid(), p_tenant, 'BDO',             'Business Data Owner',  'Fachbereichsverantwortung fuer die Daten', true),
    (gen_random_uuid(), p_tenant, 'viewer',          'Betrachter',           'Nur lesender Zugriff', true)
  ON CONFLICT (tenant_id, key) DO NOTHING;

  INSERT INTO role_permission (role_id, permission_id)
  SELECT r.id, p.id
  FROM role r
  JOIN permission p ON
        r.key IN ('admin', 'project_manager')
     OR (r.key IN ('FDO', 'BDO', 'viewer') AND p.key LIKE '%.read')
     OR (r.key = 'FDO' AND p.key IN ('scope.write', 'mapping.write'))
     OR (r.key IN ('FDO', 'BDO') AND p.key IN ('comments.write', 'documents.write'))
  WHERE r.tenant_id = p_tenant AND r.key IN ('admin', 'project_manager', 'FDO', 'BDO', 'viewer')
  ON CONFLICT DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_role_permissions(uuid) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- Auswahlliste document_type: neue Mandanten ueber seed_default_lookups (bisherige Werte + Dokumentarten)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION seed_document_type_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO lookup_value (id, tenant_id, list_key, key, label, sort_order) VALUES
    (gen_random_uuid(), p_tenant, 'document_type', 'FS',      'Functional Specification', 0),
    (gen_random_uuid(), p_tenant, 'document_type', 'TS',      'Technical Specification', 1),
    (gen_random_uuid(), p_tenant, 'document_type', 'MAPPING', 'Mapping Template', 2),
    (gen_random_uuid(), p_tenant, 'document_type', 'TEST',    'Test Evidence', 3),
    (gen_random_uuid(), p_tenant, 'document_type', 'MINUTES', 'Meeting Minutes', 4),
    (gen_random_uuid(), p_tenant, 'document_type', 'RUNBOOK', 'Runbook', 5),
    (gen_random_uuid(), p_tenant, 'document_type', 'OTHER',   'Other', 6)
  ON CONFLICT (tenant_id, list_key, key) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_document_type_lookups(uuid) FROM PUBLIC;

ALTER FUNCTION seed_default_lookups(uuid) RENAME TO seed_default_lookups_0002;
CREATE FUNCTION seed_default_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_default_lookups_0002(p_tenant);
  PERFORM seed_document_type_lookups(p_tenant);
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_lookups(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION seed_default_lookups_0002(uuid) FROM PUBLIC;

-- Bestehende Mandanten: Recht an die Standardrollen und Dokumentarten anlegen (Mandant je Durchlauf setzen, FORCE RLS).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    INSERT INTO role_permission (role_id, permission_id)
    SELECT r.id, p.id
    FROM role r
    JOIN permission p ON p.key = 'documents.write'
    WHERE r.tenant_id = t.id AND r.key IN ('admin', 'project_manager', 'FDO', 'BDO')
    ON CONFLICT DO NOTHING;
    PERFORM seed_document_type_lookups(t.id);
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
