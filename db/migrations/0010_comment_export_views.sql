-- =====================================================================
-- 0010: Kommentare in den Export-Views der Faktentabellen
--  * app_user_is_internal(): ist der Benutzer der aktuellen Sitzung (app.user_id) intern? Interne sehen alle Kommentare,
--    Externe nur visibility = 'all_members' (Regel 7).
--  * v_comment_summary: je Datensatz Anzahl, letzter Zeitpunkt und Log als Text (aelteste zuerst), nur sichtbare Kommentare.
--  * v_<tabelle>_export: Faktentabelle + comment_count, last_comment_at, comment_log.
--  * v_data_mapping_export: Spalte comments beachtet jetzt ebenfalls die Sichtbarkeit.
-- Alle Views mit security_invoker: Row-Level-Security und Benutzerkontext des Aufrufers gelten.
-- Menschliche Pruefung noetig (Sichtbarkeit fuer Externe, Migration).
-- =====================================================================

CREATE FUNCTION app_user_is_internal() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    (SELECT o.org_type = 'owner' AND NOT au.is_guest
     FROM app_user au JOIN organisation o ON o.id = au.organisation_id
     WHERE au.id = nullif(current_setting('app.user_id', true), '')::uuid),
    false)
$$;

-- Nur Kommentare, die der Benutzer der Sitzung sehen darf
CREATE VIEW v_comment_visible WITH (security_invoker = true) AS
SELECT c.id, c.tenant_id, c.project_id, c.entity_type, c.entity_id, c.visibility, c.created_at,
       u.display_name AS author, c.body
FROM record_comment c
JOIN app_user u ON u.id = c.author_user_id
WHERE app_user_is_internal() OR c.visibility = 'all_members';

CREATE VIEW v_comment_summary WITH (security_invoker = true) AS
SELECT tenant_id, project_id, entity_type, entity_id,
       count(*)::int AS comment_count,
       max(created_at) AS last_comment_at,
       string_agg(to_char(created_at, 'YYYY-MM-DD HH24:MI') || ' ' || author || ': ' || body, E'\n' ORDER BY created_at, id) AS comment_log
FROM v_comment_visible
GROUP BY tenant_id, project_id, entity_type, entity_id;

CREATE VIEW v_project_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM project t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'project' AND cs.entity_id = t.id;

CREATE VIEW v_wave_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM wave t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'wave' AND cs.entity_id = t.id;

CREATE VIEW v_migration_object_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM migration_object t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'migration_object' AND cs.entity_id = t.id;

CREATE VIEW v_site_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM site t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'site' AND cs.entity_id = t.id;

CREATE VIEW v_system_export WITH (security_invoker = true) AS
SELECT t.*, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM system t LEFT JOIN v_comment_summary cs ON cs.entity_type = 'system' AND cs.entity_id = t.id;

CREATE VIEW v_project_member_export WITH (security_invoker = true) AS
SELECT t.*, au.display_name, au.email, r.key AS role_key, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM project_member t
JOIN app_user au ON au.id = t.user_id
JOIN role r ON r.id = t.role_id
LEFT JOIN v_comment_summary cs ON cs.entity_type = 'project_member' AND cs.entity_id = t.id;

-- Scope mit lesbaren Schluesseln (Welle, Objekt, Standort, Quellsystem)
CREATE VIEW v_migration_scope_export WITH (security_invoker = true) AS
SELECT t.id, t.tenant_id, t.project_id, w.wave_id AS wave_key, mo.object_id, st.site_id, sy.system_id AS source_system,
       t.scope, t.volume, t.archived_at, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM migration_scope t
JOIN wave w ON w.id = t.wave_id
JOIN migration_object mo ON mo.id = t.migration_object_id
JOIN site st ON st.id = t.site_ref_id
JOIN system sy ON sy.id = t.source_system_id
LEFT JOIN v_comment_summary cs ON cs.entity_type = 'migration_scope' AND cs.entity_id = t.id;

CREATE VIEW v_mapping_sheet_export WITH (security_invoker = true) AS
SELECT t.*, mo.object_id, mo.object_name, cs.comment_count, cs.last_comment_at, cs.comment_log
FROM mapping_sheet t
JOIN migration_object mo ON mo.id = t.migration_object_id
LEFT JOIN v_comment_summary cs ON cs.entity_type = 'mapping_sheet' AND cs.entity_id = t.id;

-- Data-Mapping-Export im Layout der Vorlage: Spalte comments nur mit sichtbaren Kommentaren
CREATE OR REPLACE VIEW v_data_mapping_export AS
SELECT t.slug AS tenant_id, pg.code AS programm_id, mo.object_id, st.site_id,
       ssy.system_id AS source_system, l.source_table, l.source_field, l.source_field_name, l.source_data_type,
       l.source_field_length, l.source_field_decimals, l.extraction_rule, l.source_sample,
       tt.label AS transformation_type, l.transformation_logic, mr.key AS mapping_rule, mr.label AS mapping_rule_text,
       l.validation_rule,
       tsy.system_id AS target_system, l.target_table, l.target_field, l.target_field_name, l.target_data_type,
       l.target_field_length, l.target_field_decimals, fu.label AS field_usage, l.business_required,
       l.organization_level, dc.label AS data_classification, l.sample_value, l.technical_table, l.technical_field,
       l.assumption, l.dependency, n.body AS notes, cm.comment_log AS comments,
       l.target_section, l.line_no, l.mapping_sheet_id, l.project_id, l.tenant_id AS tenant_uuid
FROM mapping_line l
JOIN mapping_sheet ms ON ms.id = l.mapping_sheet_id
JOIN migration_object mo ON mo.id = ms.migration_object_id
JOIN project p ON p.id = l.project_id
JOIN tenant t ON t.id = l.tenant_id
LEFT JOIN programme pg ON pg.id = p.programme_id
LEFT JOIN site st ON st.id = l.site_ref_id
LEFT JOIN system ssy ON ssy.id = l.source_system_id
LEFT JOIN system tsy ON tsy.id = l.target_system_id
LEFT JOIN lookup_value tt ON tt.id = l.transformation_type_id
LEFT JOIN lookup_value mr ON mr.id = l.mapping_rule_id
LEFT JOIN lookup_value fu ON fu.id = l.field_usage_id
LEFT JOIN lookup_value dc ON dc.id = l.data_classification_id
LEFT JOIN record_note n ON n.entity_type = 'mapping_line' AND n.entity_id = l.id
LEFT JOIN v_comment_summary cm ON cm.entity_type = 'mapping_line' AND cm.entity_id = l.id;
