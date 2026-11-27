# ADR 0001: Architektur-Grundentscheidungen

Status: angenommen (Stand 2026-11-27)

## Kontext
Plattform zur Steuerung von SAP-Implementierungsprojekten (Greenfield, Brownfield, Bluefield, Mischformen),
zuerst intern, spaeter als Produkt fuer mehrere Kunden. Kunden und Partner greifen extern zu; die Daten gehoeren uns.
Phase 1 laeuft bei Infomaniak (Schweiz), Phase 2 bei Azure; Kunden koennen weitere Clouds verlangen.

## Entscheidungen
1. **Modularer Monolith** (NestJS) statt Microservices; Modulgrenzen sauber halten, spaeter trennbar.
2. **PostgreSQL** als System of Record, **SQL-first**: Schema liegt als Migrationen in `db/migrations`.
3. **IDs sind UUIDv7**, von der Anwendung erzeugt (`uuidv7()`); `gen_random_uuid()` in der Datenbank ist nur Rueckfall.
   Fachliche Schluessel (`object_id`, `system_id`, `site_id`, `code`) sind eigene Spalten, nie Primaerschluessel.
4. **Mandantentrennung in der Datenbank**: `tenant_id` in jeder Tabelle, Row-Level-Security mit `app.tenant_id`,
   Anwendungsrolle `sap_app` ohne `BYPASSRLS`. Ohne Mandantenkontext sieht die API nichts (fail closed).
5. **Externe Nutzer sind Gaeste einer Organisation**; Sichtbarkeit je Datensatz (`visibility`, `visibility_grant`).
6. **Dokumente**: Datenbank = Metadaten, Dateien hinter `DocumentStorage` (S3-kompatibel Standard, SharePoint optional).
7. **Konfigurierbar statt hartcodiert**: Status (`status_def`), Auswahllisten (`lookup_value`), Zusatzfelder
   (`custom_field_def` + `custom_field_value`), Workflows und Regeln als Daten.
8. **Cloud-agnostisch**: Container, PostgreSQL, S3-API, OIDC; Cloud-Spezifisches hinter Schnittstellen. Infrastruktur mit Terraform/Helm.
9. **Hochriskanter Code wird von Menschen geprueft**: Autorisierung, Mandantentrennung, SAP-Konnektoren.

## Offen
- Berechtigungsmatrix (intern/Kunde/Partner) und Umsetzung in API + RLS
- OIDC-Anmeldung (Entra ID, Keycloak/Zitadel je Organisation)
- Workflow-Engine (zunaechst einfacher Zustandsautomat), Berichtsschicht (Power BI / eingebettet)
- Kubernetes-Deployment (Helm) und Terraform-Module fuer Infomaniak
