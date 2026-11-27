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
  ('01900000-0000-7000-8000-000000000011', '01900000-0000-7000-8000-000000000001', 'admin', 'Administrator', 'Verwaltet Konfiguration und Benutzer', false),
  ('01900000-0000-7000-8000-000000000012', '01900000-0000-7000-8000-000000000001', 'project_manager', 'Projektleiter', 'Steuert Projekt, Wellen und Freigaben', false),
  ('01900000-0000-7000-8000-000000000013', '01900000-0000-7000-8000-000000000001', 'FDO', 'Functional Data Owner', 'Fachlich verantwortlich fuer ein Migrationsobjekt', true),
  ('01900000-0000-7000-8000-000000000014', '01900000-0000-7000-8000-000000000001', 'BDO', 'Business Data Owner', 'Fachbereichsverantwortung fuer die Daten', true)
  ON CONFLICT (id) DO NOTHING;
INSERT INTO programme (id, tenant_id, owner_org_id, code, name) VALUES
  ('01900000-0000-7000-8000-000000000021', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000002', 'DEMO', 'Demo-Programm')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO project (id, tenant_id, programme_id, code, name, landscape_type) VALUES
  ('01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000021', 'S4-DEMO', 'S/4HANA Brownfield (Demo)', 'brownfield')
  ON CONFLICT (id) DO NOTHING;

SELECT seed_default_lookups('01900000-0000-7000-8000-000000000001')
 WHERE NOT EXISTS (SELECT 1 FROM lookup_value);
COMMIT;
