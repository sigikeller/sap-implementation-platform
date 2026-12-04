-- =====================================================================
-- 0020: Letzte Aenderung je Datensatz (updated_at mit Zeitzone, updated_by)
--  * Jede Tabelle mit tenant_id bekommt updated_at timestamptz NOT NULL und updated_by (-> app_user), sofern noch nicht vorhanden.
--  * Ein Trigger setzt beide Spalten bei jedem INSERT und UPDATE: updated_at = now() (Transaktionszeit, mit Zeitzone),
--    updated_by = Benutzer der Sitzung (app.user_id, von DbService.withTenant gesetzt; ohne Benutzer NULL, z. B. Migrationen).
--    Die Anwendung muss nichts mitsenden; gesendete Werte werden ueberschrieben (nicht faelschbar).
--  * Bestehende Zeilen: updated_at = created_at, wo es die Spalte gibt, sonst Zeitpunkt dieser Migration; updated_by leer.
--  * app_user_name(uuid): Anzeigename eines Benutzers (fuer die Spalte "Last changed by" der Listen).
-- Neue Tabellen mit tenant_id muessen dieselben Spalten und den Trigger bekommen (Test db/tests/last_modified.sql prueft das).
-- Menschliche Pruefung noetig (Migration, Trigger auf allen Mandantentabellen).
-- =====================================================================

CREATE FUNCTION app_touch_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := nullif(current_setting('app.user_id', true), '')::uuid;
  RETURN NEW;
END $$;

-- Anzeigename (Nickname, sonst Name, sonst E-Mail); RLS von app_user gilt (nur Benutzer des eigenen Mandanten)
CREATE FUNCTION app_user_name(p_user uuid) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(btrim(au.nickname), ''), au.display_name, au.email) FROM app_user au WHERE au.id = p_user
$$;
GRANT EXECUTE ON FUNCTION app_user_name(uuid) TO sap_app;

DO $$
DECLARE
  r record;
  t record;
BEGIN
  -- Spalten
  FOR r IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id' AND tb.table_type = 'BASE TABLE'
    ORDER BY c.table_name
  LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()', r.table_name);
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES app_user(id)', r.table_name);
  END LOOP;

  -- Bestehende Zeilen: Zeitpunkt der Anlage, wo bekannt (FORCE RLS: Mandant je Durchlauf)
  FOR t IN SELECT id FROM tenant LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    FOR r IN
      SELECT c.table_name FROM information_schema.columns c
      JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
      WHERE c.table_schema = 'public' AND c.column_name = 'created_at' AND tb.table_type = 'BASE TABLE'
        AND EXISTS (SELECT 1 FROM information_schema.columns x WHERE x.table_schema = 'public' AND x.table_name = c.table_name AND x.column_name = 'tenant_id')
        AND c.table_name NOT IN ('record_note', 'tenant_setting', 'user_grid_layout', 'flow_task_execution')  -- hatten schon updated_at
    LOOP
      EXECUTE format('UPDATE %I SET updated_at = created_at WHERE created_at IS NOT NULL', r.table_name);
    END LOOP;
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);

  -- Trigger (nach dem Nachtragen, damit created_at erhalten bleibt)
  FOR r IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id' AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('CREATE TRIGGER trg_touch_record BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION app_touch_record()', r.table_name);
  END LOOP;
END $$;
