-- =====================================================================
-- 0007: Data Mapping - Rechte und Papierkorb
-- Die Tabellen mapping_sheet, mapping_sheet_version und mapping_line (mit RLS) bestehen seit 0001.
-- Neu: Rechte mapping.read / mapping.write, Standardrollen, Archiv-Spalten (Regel 13).
-- Menschliche Pruefung noetig (Autorisierung, Migration).
-- =====================================================================

INSERT INTO permission (key, description) VALUES
  ('mapping.read',  'Data Mapping ansehen'),
  ('mapping.write', 'Data Mapping anlegen und aendern')
ON CONFLICT (key) DO NOTHING;

-- Standardrollen fuer neue Mandanten: wie 0005, zusaetzlich darf die Rolle FDO das Mapping pflegen.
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
  WHERE r.tenant_id = p_tenant AND r.key IN ('admin', 'project_manager', 'FDO', 'BDO', 'viewer')
  ON CONFLICT DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_role_permissions(uuid) FROM PUBLIC;

-- Bestehende Mandanten: nur die neuen Rechte an die Standardrollen geben (vom Administrator
-- geaenderte andere Zuordnungen bleiben unberuehrt). Mandant je Durchlauf setzen (FORCE RLS).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    INSERT INTO role_permission (role_id, permission_id)
    SELECT r.id, p.id
    FROM role r
    JOIN permission p ON p.key IN ('mapping.read', 'mapping.write')
    WHERE r.tenant_id = t.id
      AND ( r.key IN ('admin', 'project_manager')
         OR (r.key IN ('FDO', 'BDO', 'viewer') AND p.key = 'mapping.read')
         OR (r.key = 'FDO' AND p.key = 'mapping.write') )
    ON CONFLICT DO NOTHING;
  END LOOP;
END $$;

-- Papierkorb (Regel 13)
ALTER TABLE mapping_sheet ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES app_user(id);
ALTER TABLE mapping_line  ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES app_user(id);

-- Ein Mapping-Kopf je Migrationsobjekt (aktiv): verhindert doppelte Koepfe; archivierte zaehlen nicht.
CREATE UNIQUE INDEX uq_mapping_sheet_object ON mapping_sheet (migration_object_id) WHERE archived_at IS NULL;
