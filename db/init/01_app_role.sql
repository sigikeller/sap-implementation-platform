-- Nur fuer die lokale Entwicklung (Docker): Anwendungsrolle mit Login. Sie umgeht Row-Level-Security NICHT.
-- In Cloud-Umgebungen legt der Betrieb diese Rolle mit eigenem Passwort an (Secret-Store).
CREATE ROLE sap_app LOGIN PASSWORD 'sap_app_dev' NOSUPERUSER NOBYPASSRLS;
