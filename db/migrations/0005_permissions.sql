-- =====================================================================
-- 0005: Berechtigungsmodell v1
--  * Rechtekatalog (permission): Bereich.Aktion, global fuer alle Mandanten
--  * Standard-Rechte je Rolle (seed_default_role_permissions) fuer jeden Mandanten
--  * effective_project_permissions(): einzige Quelle der Wahrheit dafuer, was ein Benutzer in einem Projekt darf
-- Menschliche Pruefung noetig (Autorisierung).
--
-- Regeln:
--  - Zugriff auf ein Projekt hat nur, wer dort Mitglied ist (project_member, Geltungsbereich "project", im Gueltigkeitszeitraum).
--    Ausnahme: Mandanten-Administratoren (app_user.is_tenant_admin) haben in allen Projekten des Mandanten alle Rechte.
--  - Externe Benutzer (Organisation nicht vom Typ owner, oder Gast) erhalten nur Rechte aus Rollen mit external_allowed = true.
--  - Mitgliedschaften mit Geltungsbereich wave/workstream vergeben in v1 noch keine Rechte.
-- =====================================================================

INSERT INTO permission (key, description) VALUES
  ('project.read',   'Projekt ansehen'),
  ('project.write',  'Projektdaten aendern'),
  ('members.read',   'Projektmitglieder ansehen'),
  ('members.manage', 'Projektmitglieder und ihre Rollen verwalten'),
  ('waves.read',     'Wellen ansehen'),
  ('waves.write',    'Wellen anlegen und aendern'),
  ('objects.read',   'Migrationsobjekte ansehen'),
  ('objects.write',  'Migrationsobjekte anlegen und aendern'),
  ('sites.read',     'Standorte ansehen'),
  ('sites.write',    'Standorte anlegen und aendern'),
  ('systems.read',   'Systeme ansehen'),
  ('systems.write',  'Systeme anlegen und aendern'),
  ('scope.read',     'Scope-Matrix ansehen'),
  ('scope.write',    'Scope-Matrix bearbeiten und Zeilen erzeugen')
ON CONFLICT (key) DO NOTHING;

-- Standardrollen und ihre Rechte fuer einen Mandanten (mit gesetztem app.tenant_id aufrufen).
-- Vorhandene Rollen bleiben unveraendert; selbst angelegte Rollen und Rechtezuordnungen werden nicht angefasst.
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
     OR (r.key = 'FDO' AND p.key = 'scope.write')
  WHERE r.tenant_id = p_tenant AND r.key IN ('admin', 'project_manager', 'FDO', 'BDO', 'viewer')
  ON CONFLICT DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION seed_default_role_permissions(uuid) FROM PUBLIC;

-- Bestehende Mandanten ausstatten (FORCE RLS gilt auch fuer die Besitzerrolle: Mandant je Durchlauf setzen)
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    PERFORM seed_default_role_permissions(t.id);
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;

-- Was darf der Benutzer p_user im Projekt p_project? Leer = kein Zugriff (das Projekt ist fuer ihn unsichtbar).
-- SECURITY INVOKER: Row-Level-Security des Aufrufers gilt, ein anderer Mandant liefert nie Ergebnisse.
CREATE OR REPLACE FUNCTION effective_project_permissions(p_project uuid, p_user uuid) RETURNS SETOF text
LANGUAGE sql STABLE AS $$
  WITH u AS (
    SELECT au.id, au.is_tenant_admin,
           (o.org_type = 'owner' AND NOT au.is_guest) AS internal
    FROM app_user au
    JOIN organisation o ON o.id = au.organisation_id
    WHERE au.id = p_user AND au.status = 'active'
  )
  SELECT p.key
  FROM permission p, u
  WHERE u.is_tenant_admin AND EXISTS (SELECT 1 FROM project WHERE id = p_project)
  UNION
  SELECT p.key
  FROM u
  JOIN project_member pm ON pm.user_id = u.id AND pm.project_id = p_project AND pm.scope_type = 'project'
       AND (pm.valid_from IS NULL OR pm.valid_from <= current_date)
       AND (pm.valid_to IS NULL OR pm.valid_to >= current_date)
  JOIN role r ON r.id = pm.role_id AND (u.internal OR r.external_allowed)
  JOIN role_permission rp ON rp.role_id = r.id
  JOIN permission p ON p.id = rp.permission_id
$$;
