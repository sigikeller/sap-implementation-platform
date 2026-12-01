-- Entwicklungsdaten: ein Demo-Mandant mit Organisation, Benutzer, Rollen, Programm und Projekt.
-- Feste UUIDs, damit die Web-App im Dev-Modus ohne Login arbeiten kann (siehe .env.example).
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/seed/dev_seed.sql
BEGIN;
SELECT set_config('app.tenant_id', '01900000-0000-7000-8000-000000000001', true);

INSERT INTO tenant (id, name, slug) VALUES ('01900000-0000-7000-8000-000000000001', 'Demo Mandant', 'demo')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('01900000-0000-7000-8000-000000000002', '01900000-0000-7000-8000-000000000001', 'Eigene Organisation', 'owner')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('01900000-0000-7000-8000-000000000003', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000002', 'dev@example.com', 'Dev User')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO role (id, tenant_id, key, name, description, external_allowed) VALUES
  ('01900000-0000-7000-8000-000000000011', '01900000-0000-7000-8000-000000000001', 'ADMIN', 'Administrator', 'Verwaltet Konfiguration und Benutzer', false),
  ('01900000-0000-7000-8000-000000000012', '01900000-0000-7000-8000-000000000001', 'PROJECT_MANAGER', 'Projektleiter', 'Steuert Projekt, Wellen und Freigaben', false),
  ('01900000-0000-7000-8000-000000000013', '01900000-0000-7000-8000-000000000001', 'FDO', 'Functional Data Owner', 'Fachlich verantwortlich fuer ein Migrationsobjekt', true),
  ('01900000-0000-7000-8000-000000000014', '01900000-0000-7000-8000-000000000001', 'BDO', 'Business Data Owner', 'Fachbereichsverantwortung fuer die Daten', true)
  ON CONFLICT (id) DO NOTHING;
INSERT INTO programme (id, tenant_id, owner_org_id, code, name) VALUES
  ('01900000-0000-7000-8000-000000000021', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000002', 'DEMO', 'Demo-Programm')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO project (id, tenant_id, programme_id, code, name, landscape_type) VALUES
  ('01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000021', 'S4-DEMO', 'S/4HANA Brownfield (Demo)', 'brownfield')
  ON CONFLICT (id) DO NOTHING;

-- Demo-Stammdaten fuer das Projekt S4-DEMO (Wellen, Objekte, Standorte, Systeme, Scope)
INSERT INTO wave (id, tenant_id, project_id, wave_id, sequence_no, name, planned_golive) VALUES
  ('01900000-0000-7000-8000-000000000101', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'W1', 1, 'Welle 1 Schweiz', '2027-04-01'),
  ('01900000-0000-7000-8000-000000000102', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'W2', 2, 'Welle 2 Europa', '2027-10-01')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO migration_object (id, tenant_id, project_id, object_id, object_name, object_description) VALUES
  ('01900000-0000-7000-8000-000000000111', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'GLA', 'G/L Account', 'Sachkonten'),
  ('01900000-0000-7000-8000-000000000112', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'CUS', 'Customer', 'Debitorenstamm'),
  ('01900000-0000-7000-8000-000000000113', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'VEN', 'Vendor', 'Kreditorenstamm'),
  ('01900000-0000-7000-8000-000000000114', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'MAT', 'Material', 'Materialstamm')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO site (id, tenant_id, project_id, site_id, site_name, country_code) VALUES
  ('01900000-0000-7000-8000-000000000121', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'CH01', 'Zuerich', 'CH'),
  ('01900000-0000-7000-8000-000000000122', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'DE01', 'Muenchen', 'DE'),
  ('01900000-0000-7000-8000-000000000123', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'FR01', 'Lyon', 'FR')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO system (id, tenant_id, project_id, system_id, system_name, system_type) VALUES
  ('01900000-0000-7000-8000-000000000131', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'ECC100', 'ECC Produktion', 'source'),
  ('01900000-0000-7000-8000-000000000132', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', 'S4P', 'S/4HANA Ziel', 'target')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO migration_scope (id, tenant_id, project_id, wave_id, migration_object_id, site_ref_id, source_system_id, scope, volume) VALUES
  ('01900000-0000-7000-8000-000000000141', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000101', '01900000-0000-7000-8000-000000000111', '01900000-0000-7000-8000-000000000121', '01900000-0000-7000-8000-000000000131', 'yes', 1200),
  ('01900000-0000-7000-8000-000000000142', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000101', '01900000-0000-7000-8000-000000000112', '01900000-0000-7000-8000-000000000121', '01900000-0000-7000-8000-000000000131', 'yes', 8400),
  ('01900000-0000-7000-8000-000000000143', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000101', '01900000-0000-7000-8000-000000000114', '01900000-0000-7000-8000-000000000121', '01900000-0000-7000-8000-000000000131', 'tbd', NULL)
  ON CONFLICT (id) DO NOTHING;

-- Dev-Benutzer ist Mandanten-Administrator (darf den Konfigurator aendern)
UPDATE app_user SET is_tenant_admin = true WHERE id = '01900000-0000-7000-8000-000000000003';

-- Rollenrechte (Standard) und Demo-Benutzer fuer Berechtigungstests (Benutzerumschalter in der Web-App)
SELECT seed_default_role_permissions('01900000-0000-7000-8000-000000000001');

INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('01900000-0000-7000-8000-000000000051', '01900000-0000-7000-8000-000000000001', 'Kunde AG', 'customer'),
  ('01900000-0000-7000-8000-000000000052', '01900000-0000-7000-8000-000000000001', 'SI Partner GmbH', 'si_partner')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('01900000-0000-7000-8000-000000000061', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000002', 'anna.manager@example.com', 'Anna Manager (intern, Projektleiter)'),
  ('01900000-0000-7000-8000-000000000062', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000051', 'carl.kunde@example.com', 'Carl Kunde (extern, Betrachter)'),
  ('01900000-0000-7000-8000-000000000063', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000052', 'pia.partner@example.com', 'Pia Partner (extern, FDO)'),
  ('01900000-0000-7000-8000-000000000064', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000002', 'otto.ohne@example.com', 'Otto Ohne (intern, kein Projekt)')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO project_organisation (project_id, organisation_id, tenant_id, project_role) VALUES
  ('01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000051', '01900000-0000-7000-8000-000000000001', 'customer'),
  ('01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000052', '01900000-0000-7000-8000-000000000001', 'lead_si')
  ON CONFLICT DO NOTHING;
INSERT INTO project_member (id, tenant_id, project_id, user_id, role_id) VALUES
  ('01900000-0000-7000-8000-000000000071', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000061', '01900000-0000-7000-8000-000000000012'),
  ('01900000-0000-7000-8000-000000000072', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000062', (SELECT id FROM role WHERE key = 'VIEWER' AND tenant_id = '01900000-0000-7000-8000-000000000001')),
  ('01900000-0000-7000-8000-000000000073', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000063', '01900000-0000-7000-8000-000000000013')
  ON CONFLICT (id) DO NOTHING;

SELECT seed_default_lookups('01900000-0000-7000-8000-000000000001')
 WHERE NOT EXISTS (SELECT 1 FROM lookup_value);
-- Process-Flow-Vorlage Standard (FILE); tut nichts, wenn es sie schon gibt
SELECT seed_default_flow_templates('01900000-0000-7000-8000-000000000001');
-- Demo-Mapping: ein Mapping-Kopf fuer das Objekt GLA mit drei Zeilen
INSERT INTO mapping_sheet (id, tenant_id, project_id, migration_object_id, ricefw_id, title, tcode, status_key) VALUES
  ('01900000-0000-7000-8000-000000000151', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000111', 'MIG-GLA-001', 'G/L Account Mapping', 'FS00', 'draft')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO mapping_line (id, tenant_id, project_id, mapping_sheet_id, line_no, target_section, source_system_id, source_table, source_field, source_field_name,
                          transformation_type_id, mapping_rule_id, target_system_id, target_table, target_field, target_field_name, field_usage_id, business_required)
SELECT v.id::uuid, '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000151', v.line_no, v.section,
       '01900000-0000-7000-8000-000000000131', v.stab, v.sfield, v.sname,
       (SELECT id FROM lookup_value WHERE list_key = 'transformation_type' AND key = v.ttype AND tenant_id = '01900000-0000-7000-8000-000000000001'),
       (SELECT id FROM lookup_value WHERE list_key = 'mapping_rule' AND key = v.rule AND tenant_id = '01900000-0000-7000-8000-000000000001'),
       '01900000-0000-7000-8000-000000000132', v.ttab, v.tfield, v.tname,
       (SELECT id FROM lookup_value WHERE list_key = 'field_usage' AND key = v.usage AND tenant_id = '01900000-0000-7000-8000-000000000001'),
       v.req
FROM (VALUES
  ('01900000-0000-7000-8000-000000000161', 1, 'BASIC DATA', 'SKA1', 'SAKNR', 'G/L Account Number', '1:1',       'R1', 'SKA1', 'SAKNR', 'G/L Account',  'R', true),
  ('01900000-0000-7000-8000-000000000162', 2, 'BASIC DATA', 'SKA1', 'KTOKS', 'Account Group',      'Mapping',   'R2', 'SKA1', 'KTOKS', 'Account Group', 'R', true),
  ('01900000-0000-7000-8000-000000000163', 3, 'CHART OF ACCOUNTS', 'SKAT', 'TXT50', 'G/L Long Text', 'Constant', 'R2', 'SKAT', 'TXT50', 'G/L Long Text', 'O', false)
) AS v(id, line_no, section, stab, sfield, sname, ttype, rule, ttab, tfield, tname, usage, req)
ON CONFLICT (id) DO NOTHING;
COMMIT;
