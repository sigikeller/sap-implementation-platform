-- =====================================================================
-- 0008: Persoenliche Listenvarianten (Spalten, Reihenfolge, Breiten, Sortierung, Filter je Benutzer und Liste)
-- Ein Benutzer sieht nur seine eigenen Varianten: die Policy prueft Mandant UND Benutzer (app.user_id, von DbService.withTenant gesetzt).
-- Menschliche Pruefung noetig (neue Tabelle mit RLS, Migration).
-- =====================================================================
CREATE TABLE user_grid_layout (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenant(id),
  user_id uuid NOT NULL REFERENCES app_user(id),
  grid_key text NOT NULL CHECK (length(grid_key) BETWEEN 1 AND 60),   -- Liste, z. B. 'waves', 'mapping-lines'
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  state jsonb NOT NULL,                                               -- Spaltenstatus, Filter, Suchtext (von der Oberflaeche definiert)
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, grid_key, name)
);
-- je Benutzer und Liste hoechstens eine Standardvariante
CREATE UNIQUE INDEX uq_user_grid_layout_default ON user_grid_layout (user_id, grid_key) WHERE is_default;

GRANT SELECT, INSERT, UPDATE, DELETE ON user_grid_layout TO sap_app;
ALTER TABLE user_grid_layout ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_grid_layout FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON user_grid_layout
  USING (tenant_id = app_current_tenant() AND user_id = nullif(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (tenant_id = app_current_tenant() AND user_id = nullif(current_setting('app.user_id', true), '')::uuid);
