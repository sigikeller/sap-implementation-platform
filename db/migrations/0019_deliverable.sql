-- =====================================================================
-- 0019: Project Deliverables (Liste der Projektergebnisse je Projekt)
--  * deliverable (Tabelle aus 0001, hier erweitert): eine Zeile je Deliverable, z. B. DMS "Data Migration Strategy" (Word/pdf, eDMS, Formal).
--  * deliverable_id ist ein fachlicher Schluessel (hoechstens 20 Zeichen, Form ueber das ID-Muster "deliverable_id"
--    im Konfigurator; Standard erlaubt zusaetzlich "/", z. B. N/R).
--  * Area, Document Type, Store Location und Formality sind Auswahllisten (deliverable_area, deliverable_document_type,
--    store_location, deliverable_formality), im Konfigurator pflegbar.
--  * Parent: Verweis auf ein Deliverable desselben Projekts (Composite-FK); ein Deliverable darf auf sich selbst zeigen
--    (Kopf einer Gruppe, z. B. SHL -> SHL, DMOC -> SHL). Fremdschluessel parent_ref_id (deliverable_id ist der fachliche Schluessel).
--  * Template: Freitext (Name der Vorlage oder Link).
-- Tabelle mit tenant_id, RLS-Policy und Fall in db/tests/rls.sql (Regel 1), Projektgrenze per Composite-FK (Regel 4),
-- Papierkorb-Spalten (Regel 13), Export-View mit Kommentar-Log (Muster 0010), Rechte deliverables.read/.write (Regel 11).
-- Menschliche Pruefung noetig (RLS, Rechte, Migration).
-- =====================================================================

-- Die Tabelle deliverable gibt es seit 0001 (Datenmodell v0.7, bisher ohne Oberflaeche und ohne Daten).
-- Sie wird hier erweitert: code -> deliverable_id (fachlicher Schluessel wie wave_id), title -> name, neue Spalten.
-- Bestehende Spalten (wave_id, workstream_id, phase_id, owner_*, due_date, status_key, visibility, custom) bleiben fuer spaeter.
ALTER TABLE deliverable RENAME COLUMN code TO deliverable_id;
ALTER TABLE deliverable RENAME COLUMN title TO name;
ALTER TABLE deliverable
  ALTER COLUMN id DROP DEFAULT,      -- IDs erzeugt die Anwendung (UUIDv7, Regel 3)
  ALTER COLUMN deliverable_id TYPE varchar(20),
  ALTER COLUMN deliverable_id SET NOT NULL,
  ADD CONSTRAINT deliverable_id_check CHECK (deliverable_id <> '' AND deliverable_id = btrim(deliverable_id)),
  ADD CONSTRAINT deliverable_name_check CHECK (btrim(name) <> ''),
  ADD COLUMN description text,
  ADD COLUMN area text,              -- Schluessel der Auswahlliste deliverable_area
  ADD COLUMN document_type text,     -- Schluessel der Auswahlliste deliverable_document_type
  ADD COLUMN store_location text,    -- Schluessel der Auswahlliste store_location
  ADD COLUMN parent_ref_id uuid,     -- Deliverable desselben Projekts (auch sich selbst = Kopf einer Gruppe)
  ADD COLUMN template text,
  ADD COLUMN formality text,         -- Schluessel der Auswahlliste deliverable_formality
  ADD COLUMN note text,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archived_by uuid REFERENCES app_user(id),
  ADD CONSTRAINT deliverable_project_key UNIQUE (project_id, deliverable_id),
  ADD CONSTRAINT deliverable_id_project_id_key UNIQUE (id, project_id),   -- Ziel fuer Composite-FK
  ADD CONSTRAINT deliverable_parent_fkey FOREIGN KEY (parent_ref_id, project_id) REFERENCES deliverable (id, project_id);
CREATE INDEX idx_deliverable_parent ON deliverable (parent_ref_id);

-- ---------------------------------------------------------------------
-- RLS (Regel 1): Policy besteht seit 0003; FORCE sicherstellen
-- ---------------------------------------------------------------------
ALTER TABLE deliverable ENABLE ROW LEVEL SECURITY;
ALTER TABLE deliverable FORCE ROW LEVEL SECURITY;

-- Export-View mit Schluessel des Parents und Kommentar-Log (Muster 0010)
CREATE VIEW v_deliverable_export WITH (security_invoker = true) AS
SELECT t.*, p.deliverable_id AS parent_key, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM deliverable t
LEFT JOIN deliverable p ON p.id = t.parent_ref_id
LEFT JOIN v_comment_summary cs ON cs.entity_type = 'deliverable' AND cs.entity_id = t.id;
GRANT SELECT ON v_deliverable_export TO sap_app;

-- ---------------------------------------------------------------------
-- Rechte (Regel 11)
-- ---------------------------------------------------------------------
INSERT INTO permission (key, description) VALUES
  ('deliverables.read',  'Project Deliverables ansehen'),
  ('deliverables.write', 'Project Deliverables anlegen, aendern und importieren')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------
-- Auswahllisten: deliverable_area, deliverable_document_type, store_location, deliverable_formality
-- ---------------------------------------------------------------------
CREATE FUNCTION seed_deliverable_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO lookup_value (id, tenant_id, list_key, key, label, sort_order) VALUES
    (gen_random_uuid(), p_tenant, 'deliverable_area', 'general', 'General', 1),
    (gen_random_uuid(), p_tenant, 'deliverable_area', 'data_migration', 'Data Migration', 2),
    (gen_random_uuid(), p_tenant, 'deliverable_area', 'testing', 'Testing', 3),
    (gen_random_uuid(), p_tenant, 'deliverable_area', 'compliance', 'Compliance', 4),
    (gen_random_uuid(), p_tenant, 'deliverable_area', 'cutover', 'Cutover', 5),
    (gen_random_uuid(), p_tenant, 'deliverable_document_type', 'word_pdf', 'Word/pdf', 1),
    (gen_random_uuid(), p_tenant, 'deliverable_document_type', 'word', 'Word', 2),
    (gen_random_uuid(), p_tenant, 'deliverable_document_type', 'excel', 'Excel', 3),
    (gen_random_uuid(), p_tenant, 'deliverable_document_type', 'report', 'Report', 4),
    (gen_random_uuid(), p_tenant, 'store_location', 'edms', 'eDMS', 1),
    (gen_random_uuid(), p_tenant, 'store_location', 'sharepoint', 'SharePoint', 2),
    (gen_random_uuid(), p_tenant, 'store_location', 'cloud_alm', 'Cloud ALM', 3),
    (gen_random_uuid(), p_tenant, 'deliverable_formality', 'formal', 'Formal', 1),
    (gen_random_uuid(), p_tenant, 'deliverable_formality', 'informal', 'Informal', 2)
  ON CONFLICT (tenant_id, list_key, key) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_deliverable_lookups(uuid) FROM PUBLIC;

-- Neue Mandanten: bisherige Standardlisten + Deliverable-Listen
ALTER FUNCTION seed_default_lookups(uuid) RENAME TO seed_default_lookups_0018;
REVOKE EXECUTE ON FUNCTION seed_default_lookups_0018(uuid) FROM PUBLIC;
CREATE FUNCTION seed_default_lookups(p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_default_lookups_0018(p_tenant);
  PERFORM seed_deliverable_lookups(p_tenant);
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_lookups(uuid) FROM PUBLIC;

-- Bestehende Mandanten (Mandant je Durchlauf, FORCE RLS): Auswahllisten und Rechte der Standardrollen
-- (neue Mandanten bekommen die Rechte ueber seed_default_role_permissions, das alle Rechte aus permission liest)
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    PERFORM seed_deliverable_lookups(t.id);
    INSERT INTO role_permission (role_id, permission_id)
    SELECT r.id, p.id FROM role r JOIN permission p ON
          (r.key IN ('ADMIN', 'PROJECT_MANAGER') AND p.key IN ('deliverables.read', 'deliverables.write'))
       OR (r.key IN ('FDO', 'BDO', 'VIEWER', 'ETL_TEAM', 'IT', 'DDML') AND p.key = 'deliverables.read')
    WHERE r.tenant_id = t.id
    ON CONFLICT DO NOTHING;
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
