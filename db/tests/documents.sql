-- Prueft die Dokument-Links (Migration 0011): Standardrechte, Dokumentarten, nur http(s)-Verweise, Projektgrenze,
-- eine aktuelle Version je Dokument und Mandantentrennung. Laeuft in einer Transaktion, schreibt nichts dauerhaft.
-- Aufruf als Besitzerrolle:  psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -f db/tests/documents.sql
BEGIN;

INSERT INTO tenant (id, name, slug) VALUES
  ('cccccccc-4000-7000-8000-000000000001', 'D1', 'doc-1'), ('dddddddd-4000-7000-8000-000000000001', 'D2', 'doc-2');

SELECT set_config('app.tenant_id', 'cccccccc-4000-7000-8000-000000000001', true);
SELECT seed_default_role_permissions('cccccccc-4000-7000-8000-000000000001');
SELECT seed_default_lookups('cccccccc-4000-7000-8000-000000000001');
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('cccccccc-4000-7000-8000-0000000000a1', 'cccccccc-4000-7000-8000-000000000001', 'Org', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('cccccccc-4000-7000-8000-0000000000a2', 'cccccccc-4000-7000-8000-000000000001', 'cccccccc-4000-7000-8000-0000000000a1', 'd1@example.test', 'Autor');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('cccccccc-4000-7000-8000-0000000000b1', 'cccccccc-4000-7000-8000-000000000001', 'D1', 'Projekt 1', 'greenfield'),
  ('cccccccc-4000-7000-8000-0000000000b2', 'cccccccc-4000-7000-8000-000000000001', 'D2', 'Projekt 2', 'greenfield');

SELECT set_config('app.tenant_id', 'dddddddd-4000-7000-8000-000000000001', true);
INSERT INTO organisation (id, tenant_id, name, org_type) VALUES
  ('dddddddd-4000-7000-8000-0000000000a1', 'dddddddd-4000-7000-8000-000000000001', 'Org', 'owner');
INSERT INTO app_user (id, tenant_id, organisation_id, email, display_name) VALUES
  ('dddddddd-4000-7000-8000-0000000000a2', 'dddddddd-4000-7000-8000-000000000001', 'dddddddd-4000-7000-8000-0000000000a1', 'd2@example.test', 'Fremder');
INSERT INTO project (id, tenant_id, code, name, landscape_type) VALUES
  ('dddddddd-4000-7000-8000-0000000000b1', 'dddddddd-4000-7000-8000-000000000001', 'X1', 'Fremdes Projekt', 'greenfield');
INSERT INTO document (id, tenant_id, project_id, title, visibility) VALUES
  ('dddddddd-4000-7000-8000-0000000000c1', 'dddddddd-4000-7000-8000-000000000001', 'dddddddd-4000-7000-8000-0000000000b1', 'Fremdes Dokument', 'internal');
INSERT INTO document_link (id, tenant_id, project_id, document_id, entity_type, entity_id) VALUES
  ('dddddddd-4000-7000-8000-0000000000d1', 'dddddddd-4000-7000-8000-000000000001', 'dddddddd-4000-7000-8000-0000000000b1', 'dddddddd-4000-7000-8000-0000000000c1', 'project', 'dddddddd-4000-7000-8000-0000000000b1');

SET LOCAL ROLE sap_app;
SELECT set_config('app.tenant_id', 'cccccccc-4000-7000-8000-000000000001', true);

DO $$
DECLARE n int;
BEGIN
  -- Standardrechte: documents.write fuer admin, project_manager, FDO, BDO; nicht fuer viewer
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE p.key = 'documents.write';
  IF n <> 4 THEN RAISE EXCEPTION 'documents.write bei % Standardrollen, erwartet 4', n; END IF;
  SELECT count(*) INTO n FROM role r JOIN role_permission rp ON rp.role_id = r.id JOIN permission p ON p.id = rp.permission_id
   WHERE p.key = 'documents.write' AND r.key = 'viewer';
  IF n <> 0 THEN RAISE EXCEPTION 'viewer darf Dokument-Links pflegen'; END IF;

  -- Dokumentarten fuer neue Mandanten
  SELECT count(*) INTO n FROM lookup_value WHERE list_key = 'document_type';
  IF n < 1 THEN RAISE EXCEPTION 'keine Dokumentarten angelegt'; END IF;

  -- Mandantentrennung: Dokument und Link von D2 sind unsichtbar
  SELECT count(*) INTO n FROM document;      IF n <> 0 THEN RAISE EXCEPTION 'D1 sieht fremde Dokumente (%)', n; END IF;
  SELECT count(*) INTO n FROM document_link; IF n <> 0 THEN RAISE EXCEPTION 'D1 sieht fremde Links (%)', n; END IF;
END $$;

-- Verweis mit Version anlegen
INSERT INTO document (id, tenant_id, project_id, title, document_type_id, visibility, created_by) VALUES
  ('cccccccc-4000-7000-8000-0000000000c1', 'cccccccc-4000-7000-8000-000000000001', 'cccccccc-4000-7000-8000-0000000000b1', 'Spezifikation',
   (SELECT id FROM lookup_value WHERE list_key = 'document_type' AND key = 'FS'), 'internal', 'cccccccc-4000-7000-8000-0000000000a2');
INSERT INTO document_version (id, tenant_id, document_id, version_no, storage_provider, external_url, version_label) VALUES
  (gen_random_uuid(), 'cccccccc-4000-7000-8000-000000000001', 'cccccccc-4000-7000-8000-0000000000c1', 1, 'url', 'https://example.sharepoint.com/sites/p/spec.docx', '1.0');
INSERT INTO document_link (id, tenant_id, project_id, document_id, entity_type, entity_id) VALUES
  (gen_random_uuid(), 'cccccccc-4000-7000-8000-000000000001', 'cccccccc-4000-7000-8000-0000000000b1', 'cccccccc-4000-7000-8000-0000000000c1', 'project', 'cccccccc-4000-7000-8000-0000000000b1');

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM document_link WHERE link_date IS NOT NULL; IF n <> 1 THEN RAISE EXCEPTION 'link_date nicht automatisch gesetzt'; END IF;
END $$;

-- Nur http(s)-Verweise (kein javascript: o. ae.)
DO $$ BEGIN
  INSERT INTO document_version (id, tenant_id, document_id, version_no, storage_provider, external_url, is_current) VALUES
    (gen_random_uuid(), 'cccccccc-4000-7000-8000-000000000001', 'cccccccc-4000-7000-8000-0000000000c1', 2, 'url', 'javascript:alert(1)', false);
  RAISE EXCEPTION 'unsicherer Verweis wurde angenommen';
EXCEPTION WHEN check_violation THEN NULL; END $$;

-- Hoechstens eine aktuelle Version
DO $$ BEGIN
  INSERT INTO document_version (id, tenant_id, document_id, version_no, storage_provider, external_url) VALUES
    (gen_random_uuid(), 'cccccccc-4000-7000-8000-000000000001', 'cccccccc-4000-7000-8000-0000000000c1', 2, 'url', 'https://example.com/v2');
  RAISE EXCEPTION 'zweite aktuelle Version wurde angenommen';
EXCEPTION WHEN unique_violation THEN NULL; END $$;

-- Projektgrenze: Link in Projekt 2 auf Dokument aus Projekt 1 ist verboten
DO $$ BEGIN
  INSERT INTO document_link (id, tenant_id, project_id, document_id, entity_type, entity_id) VALUES
    (gen_random_uuid(), 'cccccccc-4000-7000-8000-000000000001', 'cccccccc-4000-7000-8000-0000000000b2', 'cccccccc-4000-7000-8000-0000000000c1', 'project', 'cccccccc-4000-7000-8000-0000000000b2');
  RAISE EXCEPTION 'Link ueber die Projektgrenze wurde angenommen';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;

-- Schreiben in fremden Mandanten ist verboten
DO $$ BEGIN
  INSERT INTO document (id, tenant_id, project_id, title) VALUES
    (gen_random_uuid(), 'dddddddd-4000-7000-8000-000000000001', 'dddddddd-4000-7000-8000-0000000000b1', 'X');
  RAISE EXCEPTION 'D1 durfte in Mandant D2 schreiben';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;

RESET ROLE;
ROLLBACK;
\echo 'documents.sql: OK'
