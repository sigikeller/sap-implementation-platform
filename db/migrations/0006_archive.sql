-- Archivieren statt sofort loeschen (Papierkorb): Eintraege bekommen archived_at/archived_by.
-- Archivierte Eintraege sind in den normalen Listen ausgeblendet, behalten ihren fachlichen Schluessel
-- (UNIQUE bleibt bestehen) und lassen sich wiederherstellen. Endgueltiges Loeschen ist nur aus dem Papierkorb moeglich.
-- Keine neue Tabelle, daher keine neue RLS-Policy noetig (bestehende Policies gelten fuer die Spalten).
-- Menschliche Pruefung noetig (Migration).

ALTER TABLE project          ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES app_user(id);
ALTER TABLE wave             ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES app_user(id);
ALTER TABLE migration_object ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES app_user(id);
ALTER TABLE site             ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES app_user(id);
ALTER TABLE system           ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES app_user(id);
ALTER TABLE migration_scope  ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES app_user(id);
