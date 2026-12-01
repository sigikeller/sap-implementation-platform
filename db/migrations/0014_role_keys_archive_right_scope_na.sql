-- =====================================================================
-- 0014: Rollenschluessel in Grossbuchstaben, Recht archive.manage, Scope-Wert N/A
--  * role.key immer in Grossbuchstaben (ADMIN, PROJECT_MANAGER, FDO, BDO, VIEWER); bestehende Schluessel werden umgestellt.
--    Bricht ab, falls ein Mandant zwei Rollen hat, die sich nur in der Schreibweise unterscheiden.
--  * Neues Recht archive.manage: Archivieren, Wiederherstellen und endgueltig Loeschen (Papierkorb) in allen Bereichen.
--    Standardrollen: nur ADMIN; Mandanten-Administratoren haben ohnehin alle Rechte (effective_project_permissions).
--  * Auswahlliste scope_value: Wert na (N/A), in der Scope-Matrix grau.
-- Menschliche Pruefung noetig (Autorisierung, Migration).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Rollenschluessel in Grossbuchstaben
-- ---------------------------------------------------------------------
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    UPDATE role SET key = upper(key) WHERE tenant_id = t.id AND key <> upper(key);
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
ALTER TABLE role ADD CONSTRAINT role_key_upper CHECK (key = upper(key));

-- ---------------------------------------------------------------------
-- Recht archive.manage
-- ---------------------------------------------------------------------
INSERT INTO permission (key, description) VALUES
  ('archive.manage', 'Archivieren, Wiederherstellen und endgueltig Loeschen (Papierkorb)')
ON CONFLICT (key) DO NOTHING;

-- Standardrollen neuer Mandanten: Schluessel in Grossbuchstaben; archive.manage nur fuer ADMIN; FDO/BDO als Objekt-Spalten (wie 0013)
CREATE OR REPLACE FUNCTION seed_default_role_permissions(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO role (id, tenant_id, key, name, description, external_allowed) VALUES
    (gen_random_uuid(), p_tenant, 'ADMIN',           'Administrator',        'Verwaltet Konfiguration und Benutzer', false),
    (gen_random_uuid(), p_tenant, 'PROJECT_MANAGER', 'Projektleiter',        'Steuert Projekt, Wellen und Freigaben', false),
    (gen_random_uuid(), p_tenant, 'FDO',             'Functional Data Owner','Fachlich verantwortlich fuer ein Migrationsobjekt', true),
    (gen_random_uuid(), p_tenant, 'BDO',             'Business Data Owner',  'Fachbereichsverantwortung fuer die Daten', true),
    (gen_random_uuid(), p_tenant, 'VIEWER',          'Betrachter',           'Nur lesender Zugriff', true)
  ON CONFLICT (tenant_id, key) DO NOTHING;

  INSERT INTO role_permission (role_id, permission_id)
  SELECT r.id, p.id
  FROM role r
  JOIN permission p ON
        r.key = 'ADMIN'
     OR (r.key = 'PROJECT_MANAGER' AND p.key <> 'archive.manage')
     OR (r.key IN ('FDO', 'BDO', 'VIEWER') AND p.key LIKE '%.read')
     OR (r.key = 'FDO' AND p.key IN ('scope.write', 'mapping.write'))
     OR (r.key IN ('FDO', 'BDO') AND p.key IN ('comments.write', 'documents.write'))
  WHERE r.tenant_id = p_tenant AND r.key IN ('ADMIN', 'PROJECT_MANAGER', 'FDO', 'BDO', 'VIEWER')
  ON CONFLICT DO NOTHING;

  UPDATE role SET object_column = true WHERE tenant_id = p_tenant AND key IN ('FDO', 'BDO');
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_role_permissions(uuid) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- Scope-Wert N/A
-- ---------------------------------------------------------------------
CREATE FUNCTION seed_scope_na_lookup(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO lookup_value (id, tenant_id, list_key, key, label, sort_order) VALUES
    (gen_random_uuid(), p_tenant, 'scope_value', 'na', 'N/A', 3)
  ON CONFLICT (tenant_id, list_key, key) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_scope_na_lookup(uuid) FROM PUBLIC;

ALTER FUNCTION seed_default_lookups(uuid) RENAME TO seed_default_lookups_0013;
REVOKE EXECUTE ON FUNCTION seed_default_lookups_0013(uuid) FROM PUBLIC;
CREATE FUNCTION seed_default_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_default_lookups_0013(p_tenant);
  PERFORM seed_scope_na_lookup(p_tenant);
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_lookups(uuid) FROM PUBLIC;

-- Bestehende Mandanten: archive.manage nur an ADMIN, N/A anlegen (Mandant je Durchlauf, FORCE RLS)
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    INSERT INTO role_permission (role_id, permission_id)
    SELECT r.id, p.id FROM role r JOIN permission p ON p.key = 'archive.manage'
    WHERE r.tenant_id = t.id AND r.key = 'ADMIN'
    ON CONFLICT DO NOTHING;
    PERFORM seed_scope_na_lookup(t.id);
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
