-- =====================================================================
-- 0015: Fachliche Schluessel bis 20 Zeichen, neues Standard-Muster, Notizfelder
--  * object_id, site_id, system_id, workstream_id, process_id, load_cycle_id: varchar(10) -> varchar(20);
--    wave_id (varchar(20)): Pruefung <= 10 entfaellt, neu <= 20.
--    Die eigentliche Laenge (Standard: 10) legt das ID-Muster des Mandanten fest (Konfigurator).
--  * Gespeicherte ID-Muster, die dem bisherigen Standard entsprechen, erhalten den neuen Standard mit Laenge:
--    ^(?=.{1,10}$)[A-Z0-9_](?:[A-Z0-9_ -]*[A-Z0-9_])?$
--  * Notizfeld note (Langtext) an Migrationsobjekt, Mapping-Kopf (mapping_sheet), Mapping-Zeile, Scope,
--    Projektmitglied, Dokument-Link und Standort.
-- Views, die die Schluesselspalten verwenden, werden mit unveraenderter Definition neu angelegt
-- (PostgreSQL erlaubt keine Typaenderung an Spalten, die eine View nutzt).
-- Menschliche Pruefung noetig (Migration).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Notizfelder
-- ---------------------------------------------------------------------
ALTER TABLE migration_object ADD COLUMN note text;
ALTER TABLE mapping_sheet    ADD COLUMN note text;
ALTER TABLE mapping_line     ADD COLUMN note text;
ALTER TABLE migration_scope  ADD COLUMN note text;
ALTER TABLE project_member   ADD COLUMN note text;
ALTER TABLE document_link    ADD COLUMN note text;
ALTER TABLE site             ADD COLUMN note text;

-- ---------------------------------------------------------------------
-- Abhaengige Views sichern und entfernen (auch Views auf diesen Views)
-- ---------------------------------------------------------------------
CREATE TEMP TABLE _saved_views AS
WITH RECURSIVE dep AS (
  SELECT DISTINCT r.ev_class AS oid, 1 AS lvl
  FROM pg_depend d
  JOIN pg_rewrite r ON r.oid = d.objid
  WHERE d.refobjid IN ('migration_object'::regclass, 'site'::regclass, 'system'::regclass, 'workstream'::regclass,
                       'process'::regclass, 'load_cycle'::regclass, 'wave'::regclass)
    AND r.ev_class NOT IN ('migration_object'::regclass, 'site'::regclass, 'system'::regclass, 'workstream'::regclass,
                           'process'::regclass, 'load_cycle'::regclass, 'wave'::regclass)
  UNION ALL
  SELECT r.ev_class, dep.lvl + 1
  FROM dep
  JOIN pg_depend d ON d.refobjid = dep.oid
  JOIN pg_rewrite r ON r.oid = d.objid
  WHERE r.ev_class <> dep.oid AND dep.lvl < 10
)
SELECT c.relname::text AS name, pg_get_viewdef(c.oid) AS def, c.reloptions AS opts, max(dep.lvl) AS lvl
FROM dep JOIN pg_class c ON c.oid = dep.oid
WHERE c.relkind = 'v'
GROUP BY c.oid, c.relname, c.reloptions;

DO $$
DECLARE v record;
BEGIN
  FOR v IN SELECT name FROM _saved_views ORDER BY lvl DESC LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I', v.name);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- Schluessel bis 20 Zeichen
-- ---------------------------------------------------------------------
ALTER TABLE migration_object ALTER COLUMN object_id TYPE varchar(20);
ALTER TABLE site             ALTER COLUMN site_id TYPE varchar(20);
ALTER TABLE system           ALTER COLUMN system_id TYPE varchar(20);
ALTER TABLE workstream       ALTER COLUMN workstream_id TYPE varchar(20);
ALTER TABLE process          ALTER COLUMN process_id TYPE varchar(20);
ALTER TABLE load_cycle       ALTER COLUMN load_cycle_id TYPE varchar(20);
ALTER TABLE wave DROP CONSTRAINT wave_wave_id_length;
ALTER TABLE wave ADD CONSTRAINT wave_wave_id_length CHECK (char_length(wave_id) <= 20);

-- ---------------------------------------------------------------------
-- Views mit bisheriger Definition wieder anlegen (Optionen wie security_invoker bleiben erhalten)
-- ---------------------------------------------------------------------
DO $$
DECLARE v record;
BEGIN
  FOR v IN SELECT * FROM _saved_views ORDER BY lvl LOOP
    IF v.opts IS NULL THEN
      EXECUTE format('CREATE VIEW %I AS %s', v.name, v.def);
    ELSE
      EXECUTE format('CREATE VIEW %I WITH (%s) AS %s', v.name, array_to_string(v.opts, ', '), v.def);
    END IF;
  END LOOP;
END $$;
DROP TABLE _saved_views;

-- ---------------------------------------------------------------------
-- Export-Views mit Notiz (Muster 0010)
-- ---------------------------------------------------------------------
DROP VIEW v_migration_object_export;
CREATE VIEW v_migration_object_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM migration_object t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'migration_object' AND cs.entity_id = t.id;

DROP VIEW v_site_export;
CREATE VIEW v_site_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM site t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'site' AND cs.entity_id = t.id;

DROP VIEW v_project_member_export;
CREATE VIEW v_project_member_export WITH (security_invoker = true) AS
SELECT t.*, au.display_name, au.email, r.key AS role_key, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM project_member t
JOIN app_user au ON au.id = t.user_id
JOIN role r ON r.id = t.role_id
LEFT JOIN v_comment_summary cs ON cs.entity_type = 'project_member' AND cs.entity_id = t.id;

DROP VIEW v_migration_scope_export;
CREATE VIEW v_migration_scope_export WITH (security_invoker = true) AS
SELECT t.id, t.tenant_id, t.project_id, w.wave_id AS wave_key, mo.object_id, st.site_id, sy.system_id AS source_system,
       t.scope, t.volume, t.note, t.archived_at, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM migration_scope t
JOIN wave w ON w.id = t.wave_id
JOIN migration_object mo ON mo.id = t.migration_object_id
JOIN site st ON st.id = t.site_ref_id
JOIN system sy ON sy.id = t.source_system_id
LEFT JOIN v_comment_summary cs ON cs.entity_type = 'migration_scope' AND cs.entity_id = t.id;

DROP VIEW v_mapping_sheet_export;
CREATE VIEW v_mapping_sheet_export WITH (security_invoker = true) AS
SELECT t.*, mo.object_id, mo.object_name, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM mapping_sheet t
JOIN migration_object mo ON mo.id = t.migration_object_id
LEFT JOIN v_comment_summary cs ON cs.entity_type = 'mapping_sheet' AND cs.entity_id = t.id;

-- ---------------------------------------------------------------------
-- Gespeicherte Standard-Muster auf den neuen Standard (mit Laenge 10) umstellen (Mandant je Durchlauf, FORCE RLS)
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t record;
  old_default constant text := '^[A-Z0-9_](?:[A-Z0-9_ -]*[A-Z0-9_])?$';
  new_default constant text := '^(?=.{1,10}$)[A-Z0-9_](?:[A-Z0-9_ -]*[A-Z0-9_])?$';
BEGIN
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    UPDATE tenant_setting s
    SET value = (
      SELECT jsonb_object_agg(e.key, CASE WHEN e.value = to_jsonb(old_default) THEN to_jsonb(new_default) ELSE e.value END)
      FROM jsonb_each(s.value) e
    )
    WHERE s.tenant_id = t.id AND s.key = 'id_patterns' AND s.value <> '{}'::jsonb;
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
