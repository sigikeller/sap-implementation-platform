-- =====================================================================
-- 0009: Kommentare (Kommentar-Log) an allen Datensaetzen
-- record_comment besteht seit 0001 (polymorph ueber entity_type + entity_id, Regel 6).
-- Neu: project_id (Projektgrenze und Rechtepruefung), Index, Recht comments.write,
-- Kommentare sind ein Log: sap_app darf sie nur anlegen, nicht aendern oder loeschen.
-- Lesen darf, wer den Datensatz lesen darf; externe Benutzer sehen nur visibility = 'all_members' (Regel 7).
-- Menschliche Pruefung noetig (Autorisierung, Migration).
-- =====================================================================

INSERT INTO permission (key, description) VALUES
  ('comments.write', 'Kommentare schreiben')
ON CONFLICT (key) DO NOTHING;

-- Standardrollen fuer neue Mandanten: wie 0007, zusaetzlich duerfen FDO und BDO kommentieren.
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
     OR (r.key IN ('FDO', 'BDO') AND p.key = 'comments.write')
  WHERE r.tenant_id = p_tenant AND r.key IN ('admin', 'project_manager', 'FDO', 'BDO', 'viewer')
  ON CONFLICT DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_role_permissions(uuid) FROM PUBLIC;

-- Bestehende Mandanten: nur das neue Recht an die Standardrollen geben (Mandant je Durchlauf setzen, FORCE RLS).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    INSERT INTO role_permission (role_id, permission_id)
    SELECT r.id, p.id
    FROM role r
    JOIN permission p ON p.key = 'comments.write'
    WHERE r.tenant_id = t.id AND r.key IN ('admin', 'project_manager', 'FDO', 'BDO')
    ON CONFLICT DO NOTHING;
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;

-- Projektbezug. Die Tabelle wurde bisher nicht beschrieben; bei vorhandenen Zeilen bricht die Migration hier bewusst ab.
ALTER TABLE record_comment ADD COLUMN project_id uuid NOT NULL REFERENCES project(id);
CREATE INDEX idx_record_comment_entity ON record_comment (entity_type, entity_id, created_at);
CREATE INDEX idx_record_comment_project ON record_comment (project_id, entity_type);

-- Log: nur anhaengen
REVOKE UPDATE, DELETE ON record_comment FROM sap_app;
