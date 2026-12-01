-- =====================================================================
-- 0013: Migrationsobjekt erweitert
--  * Auswahlliste migration_approach: zusaetzliche Werte FILE, MANUAL, CONFIG, PROGRAM (bisherige bleiben aktiv)
--  * Neue Auswahlliste complexity (V, H, M, L); migration_object.complexity enthaelt den Schluessel
--  * Migrationsobjekt verweist auf Workstream, Prozess, Quell- und Zielsystem desselben Projekts (Composite-FK, Regel 4)
--  * Rollen-Spalten: role.object_column legt fest, welche Rollen als Spalte in der Objektliste erscheinen;
--    die Personen stehen in migration_object_assignment (Projektmitglied + Rolle, mehrere je Rolle moeglich)
-- Keine neue Tabelle; RLS gilt bereits fuer alle betroffenen Tabellen.
-- Menschliche Pruefung noetig (Migration).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Auswahllisten
-- ---------------------------------------------------------------------
CREATE FUNCTION seed_object_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO lookup_value (id, tenant_id, list_key, key, label, sort_order) VALUES
    (gen_random_uuid(), p_tenant, 'migration_approach', 'FILE', 'Standard File Upload', 10),
    (gen_random_uuid(), p_tenant, 'migration_approach', 'MANUAL', 'Manual Data Creation', 11),
    (gen_random_uuid(), p_tenant, 'migration_approach', 'CONFIG', 'Configuration', 12),
    (gen_random_uuid(), p_tenant, 'migration_approach', 'PROGRAM', 'Custom Upload Program', 13),
    (gen_random_uuid(), p_tenant, 'complexity', 'V', 'Very High', 1),
    (gen_random_uuid(), p_tenant, 'complexity', 'H', 'High', 2),
    (gen_random_uuid(), p_tenant, 'complexity', 'M', 'Medium', 3),
    (gen_random_uuid(), p_tenant, 'complexity', 'L', 'Low', 4)
  ON CONFLICT (tenant_id, list_key, key) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_object_lookups(uuid) FROM PUBLIC;

ALTER FUNCTION seed_default_lookups(uuid) RENAME TO seed_default_lookups_0012;
REVOKE EXECUTE ON FUNCTION seed_default_lookups_0012(uuid) FROM PUBLIC;
CREATE FUNCTION seed_default_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_default_lookups_0012(p_tenant);
  PERFORM seed_object_lookups(p_tenant);
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_lookups(uuid) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- Migrationsobjekt: Prozess und Verweise innerhalb des Projekts
-- ---------------------------------------------------------------------
ALTER TABLE migration_object ADD COLUMN process_id uuid;   -- Fremdschluessel auf process (UUID); fachlicher Schluessel ist process.process_id
ALTER TABLE migration_object
  DROP CONSTRAINT migration_object_workstream_id_fkey,
  DROP CONSTRAINT migration_object_source_system_id_fkey,
  DROP CONSTRAINT migration_object_target_system_id_fkey,
  ADD CONSTRAINT migration_object_workstream_fk FOREIGN KEY (workstream_id, project_id) REFERENCES workstream (id, project_id),
  ADD CONSTRAINT migration_object_process_fk FOREIGN KEY (process_id, project_id) REFERENCES process (id, project_id),
  ADD CONSTRAINT migration_object_source_system_fk FOREIGN KEY (source_system_id, project_id) REFERENCES system (id, project_id),
  ADD CONSTRAINT migration_object_target_system_fk FOREIGN KEY (target_system_id, project_id) REFERENCES system (id, project_id);

-- Export-View mit allen Spalten (neu: process_id); Muster 0010
DROP VIEW v_migration_object_export;
CREATE VIEW v_migration_object_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM migration_object t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'migration_object' AND cs.entity_id = t.id;

-- ---------------------------------------------------------------------
-- Rollen als Spalten der Objektliste
-- ---------------------------------------------------------------------
ALTER TABLE role ADD COLUMN object_column boolean NOT NULL DEFAULT false;
CREATE INDEX idx_object_assignment_object ON migration_object_assignment (project_id, migration_object_id, role_id);

-- Neue Mandanten: FDO und BDO als Spalten (Funktion wie 0011, am Ende Rollen-Spalten setzen)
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

  UPDATE role SET object_column = true WHERE tenant_id = p_tenant AND key IN ('FDO', 'BDO');
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_role_permissions(uuid) FROM PUBLIC;

-- Bestehende Mandanten: Auswahllisten und Rollen-Spalten (Mandant je Durchlauf, FORCE RLS)
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    PERFORM seed_object_lookups(t.id);
    UPDATE role SET object_column = true WHERE tenant_id = t.id AND key IN ('FDO', 'BDO');
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
