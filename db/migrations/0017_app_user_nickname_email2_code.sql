-- =====================================================================
-- 0017: Zusatzfelder am Benutzer (app_user)
--  * nickname   Rufname (optional)
--  * email_2    zweite E-Mail-Adresse (optional, nicht zur Anmeldung)
--  * user_code  User-ID: fachlicher Schluessel, optional, je Mandant eindeutig, hoechstens 20 Zeichen;
--               Form legt das ID-Muster im Konfigurator fest (Art user_code).
--               Nicht "user_id": so heissen die Fremdschluessel auf app_user (z. B. project_member.user_id),
--               eine gleichnamige Spalte machte Abfragen ueber beide Tabellen mehrdeutig.
-- Keine neue Tabelle: RLS von app_user gilt unveraendert.
-- Menschliche Pruefung noetig (Migration).
-- =====================================================================

ALTER TABLE app_user
  ADD COLUMN nickname  text CHECK (char_length(nickname) <= 100),
  ADD COLUMN email_2   text CHECK (char_length(email_2) <= 254),
  ADD COLUMN user_code varchar(20) CHECK (char_length(user_code) >= 1);

CREATE UNIQUE INDEX app_user_tenant_user_code_key ON app_user (tenant_id, user_code) WHERE user_code IS NOT NULL;
