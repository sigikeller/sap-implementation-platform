# CLAUDE.md – Regeln für dieses Repository

Plattform zur Steuerung von SAP-Implementierungsprojekten (Greenfield, Brownfield, Bluefield, Mischformen).
Erst intern, später als Produkt für mehrere Kunden. Kunden und Partner greifen extern zu; die Daten gehören uns.
Hintergrund und Begründungen: `docs/decisions/0001-architektur-grundentscheidungen.md`, Datenmodell: `docs/datamodel/`.

## Aufbau
- `apps/api` NestJS (TypeScript, strict), modularer Monolith. `apps/web` React + Vite.
- `apps/api/src/<bereich>/` je Fachbereich: `*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.schemas.ts` (+ `.spec.ts`).
- `apps/web/src/`: `lib/` (API-Client, i18n, Settings, UI5-Helfer, XLSX-Writer), `components/` (wiederverwendbar: `grid/`, `comments/`),
  `import/` (Parser, Import-Dialoge, Spalten-Specs), `features/<bereich>/` (Seiten und Reiter: `start`, `project`, `mapping`, `configurator`).
- `deploy/pi/` Betrieb auf dem Raspberry Pi hinter Cloudflare Tunnel + Access (`pa.4skeller.ch`), Anleitung in `deploy/pi/README.md`.
- `db/migrations` SQL-Migrationen (Quelle der Wahrheit für das Schema), `db/tests/rls.sql` Test der Mandantentrennung.
- Sprache: Code und Bezeichner englisch (Tabellen/Spalten wie im Datenmodell), Kommentare und Doku deutsch.

## Befehle
- `npm run db:up && npm run db:migrate && npm run db:seed` Datenbank starten, migrieren, Dev-Daten laden
- `npm run db:test` Mandantentrennung prüfen · `npm run typecheck` · `npm test` · `npm run build`
- `npm run dev:api` (Port 3000) und `npm run dev:web` (Port 5173)

## Unverrückbare Regeln
1. **Mandantentrennung.** Jeder Zugriff auf fachliche Daten läuft über `DbService.withTenant(ctx, …)`. Nie `pool.query()`
   für Mandantendaten, nie als Besitzerrolle verbinden, nie `BYPASSRLS`. Jede neue Tabelle hat `tenant_id` und bekommt
   eine RLS-Policy (neue Migration) sowie einen Fall in `db/tests/rls.sql`.
2. **Migrationen sind unveränderlich.** Angewendete Dateien nie ändern (Prüfsumme), Änderungen immer als neue, fortlaufend
   nummerierte Datei. Daten in Migrationen mit gesetztem `app.tenant_id` schreiben.
3. **IDs:** Primärschlüssel sind UUIDv7, in der Anwendung mit `uuidv7()` erzeugt. Fachliche Schlüssel (`object_id`, `system_id`,
   `site_id`, `code`) sind eigene Spalten. Fremdschlüssel heißen `<tabelle>_id` (z. B. `migration_object_id`); wo der Name mit einem
   fachlichen Schlüssel kollidiert, `source_system_id`, `site_ref_id`, `system_ref_id`.
   Ausnahme: `wave.wave_id`, `workstream.workstream_id`, `process.process_id` und `load_cycle.load_cycle_id` sind fachliche Schlüssel (Regex je Mandant im Konfigurator);
   Fremdschlüssel auf diese Tabellen heißen weiterhin `<tabelle>_id` (UUID). Alle fachlichen Schlüssel haben höchstens 20 Zeichen (Datenbank); die eigentliche Form und Länge legt das ID-Muster im Konfigurator fest (Standard `^(?=.{1,10}$)[A-Z0-9_](?:[A-Z0-9_ -]*[A-Z0-9_])?# CLAUDE.md – Regeln für dieses Repository

Plattform zur Steuerung von SAP-Implementierungsprojekten (Greenfield, Brownfield, Bluefield, Mischformen).
Erst intern, später als Produkt für mehrere Kunden. Kunden und Partner greifen extern zu; die Daten gehören uns.
Hintergrund und Begründungen: `docs/decisions/0001-architektur-grundentscheidungen.md`, Datenmodell: `docs/datamodel/`.

## Aufbau
- `apps/api` NestJS (TypeScript, strict), modularer Monolith. `apps/web` React + Vite.
- `apps/api/src/<bereich>/` je Fachbereich: `*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.schemas.ts` (+ `.spec.ts`).
- `apps/web/src/`: `lib/` (API-Client, i18n, Settings, UI5-Helfer, XLSX-Writer), `components/` (wiederverwendbar: `grid/`, `comments/`),
  `import/` (Parser, Import-Dialoge, Spalten-Specs), `features/<bereich>/` (Seiten und Reiter: `start`, `project`, `mapping`, `configurator`).
- `deploy/pi/` Betrieb auf dem Raspberry Pi hinter Cloudflare Tunnel + Access (`pa.4skeller.ch`), Anleitung in `deploy/pi/README.md`.
- `db/migrations` SQL-Migrationen (Quelle der Wahrheit für das Schema), `db/tests/rls.sql` Test der Mandantentrennung.
- Sprache: Code und Bezeichner englisch (Tabellen/Spalten wie im Datenmodell), Kommentare und Doku deutsch.

## Befehle
- `npm run db:up && npm run db:migrate && npm run db:seed` Datenbank starten, migrieren, Dev-Daten laden
- `npm run db:test` Mandantentrennung prüfen · `npm run typecheck` · `npm test` · `npm run build`
- `npm run dev:api` (Port 3000) und `npm run dev:web` (Port 5173)

## Unverrückbare Regeln
1. **Mandantentrennung.** Jeder Zugriff auf fachliche Daten läuft über `DbService.withTenant(ctx, …)`. Nie `pool.query()`
   für Mandantendaten, nie als Besitzerrolle verbinden, nie `BYPASSRLS`. Jede neue Tabelle hat `tenant_id` und bekommt
   eine RLS-Policy (neue Migration) sowie einen Fall in `db/tests/rls.sql`.
2. **Migrationen sind unveränderlich.** Angewendete Dateien nie ändern (Prüfsumme), Änderungen immer als neue, fortlaufend
   nummerierte Datei. Daten in Migrationen mit gesetztem `app.tenant_id` schreiben.
3. **IDs:** Primärschlüssel sind UUIDv7, in der Anwendung mit `uuidv7()` erzeugt. Fachliche Schlüssel (`object_id`, `system_id`,
   `site_id`, `code`) sind eigene Spalten. Fremdschlüssel heißen `<tabelle>_id` (z. B. `migration_object_id`); wo der Name mit einem
   fachlichen Schlüssel kollidiert, `source_system_id`, `site_ref_id`, `system_ref_id`.
   Ausnahme: `wave.wave_id`, `workstream.workstream_id`, `process.process_id` und `load_cycle.load_cycle_id` sind fachliche Schlüssel (Regex je Mandant im Konfigurator);
   Fremdschlüssel auf diese Tabellen heißen weiterhin `<tabelle>_id` (UUID). , mit Hinweis je Muster als Fehlermeldung); die Oberfläche wandelt IDs in Großbuchstaben. Rollenschlüssel (`role.key`) immer in Grossbuchstaben (ADMIN, PROJECT_MANAGER, FDO, BDO, VIEWER).
4. **Projektgrenzen per Composite-FK:** Verweise innerhalb eines Projekts über `(id, project_id)`, damit Objekt, Welle, Mitglied usw.
   nicht aus verschiedenen Projekten stammen können (Muster: `migration_object_assignment`, `migration_scope`, `mapping_line`).
5. **Konfigurierbar statt hartcodiert:** Status über `status_key` (konfigurierbar), Auswahllisten über `lookup_value`
   (Textspalten mit Schlüssel prüft die API mit `assertLookupKey`, Liste in `KEY_LISTS`; Werte mit Logik in `PROTECTED_KEYS`),
   Zusatzfelder über `custom_field_def`/`custom_field_value` (`custom jsonb` bleibt vorerst). Keine festen Enums für Fachwerte,
   die ein Kunde ändern können soll.
6. **Notizen und Kommentare** immer über `record_note` / `record_comment` (polymorph über `entity_type` + `entity_id`);
   `entity_id` hat keinen Fremdschlüssel, die Anwendung prüft Existenz und Berechtigung.
   Ausnahme: ein einzelnes Langtext-Feld `note` als Spalte an Migrationsobjekt, Mapping-Kopf und -Zeile, Scope, Projektmitglied, Dokument-Link und Standort (Migration 0015).
7. **Externe Sichtbarkeit:** Datensätze, Notizen, Kommentare und Dokumente haben `visibility`. Externe Nutzer sehen nur, was für ihre
   Organisation freigegeben ist. Beim Schreiben von Abfragen immer mitdenken.
8. **Dokumente:** Dateien nie in der Datenbank. Nur Metadaten (`document`, `document_version`); Dateien über `DocumentStorage`
   (S3-kompatibel, SharePoint optional), Zugriff über kurzlebige signierte URLs nach Rechteprüfung.
9. **Prüfregeln in der Anwendung:** Eingaben mit `zod` validieren. Fehlermeldungen ohne interne Details und immer auf Englisch (Hauptsprache).
10. **Konfigurator (`tenant_setting`):** Einstellungen ändern nur Mandanten-Administratoren (`app_user.is_tenant_admin`, in der API geprüft). Logos nur als https-URL, nie als Datei in der Datenbank.
11. **Berechtigungen:** Jeder Zugriff auf Projektdaten prüft ein Recht über `AccessService.require(c, ctx, projectId, '<bereich>.<aktion>')`
    (Quelle: `effective_project_permissions`, siehe `docs/decisions/0002-berechtigungsmodell-v1.md`). Neue Bereiche brauchen einen Eintrag in `permission`
    (neue Migration), in `PERMISSIONS` und in den Standardrollen. Die Oberfläche blendet nur aus; maßgeblich ist immer die API.
12. **Keine Geheimnisse im Code oder Repository.** Konfiguration über Umgebungsvariablen (`.env.example`).
13. **Archivieren statt löschen.** Projekte, Wellen, Objekte, Standorte, Systeme und Scope haben `archived_at`/`archived_by` (Papierkorb). Listen filtern
    `archived_at IS NULL`; endgültiges Löschen nur für archivierte Einträge und nur, wenn sie nirgends verwendet werden (sonst 409). Archivieren, Wiederherstellen und endgültiges Löschen erfordern zusätzlich das Recht `archive.manage` (Standard: nur Rolle ADMIN und Mandanten-Admins). Neue Fachtabellen bekommen dieselben Spalten.

## Menschliche Prüfung erforderlich
Änderungen an Autorisierung, Mandantentrennung (RLS), Anmeldung, SAP-Konnektoren und Migrationen dürfen nicht allein von KI
freigegeben werden. In solchen Pull Requests klar benennen, was sich ändert und wie es getestet wurde.

## Arbeitsweise
- Neue Faktentabelle: Export-View `v_<tabelle>_export` mit Kommentar-Log (Muster in Migration 0010) und Kommentar-Art in `COMMENT_ENTITIES`.
- Neue Liste mit Anlegen-Funktion: Import gleich mitbauen (Regeln wie `structure-import.rules.ts`: alles prüfen, bei Fehler nichts schreiben, `dry_run`, Recht `<bereich>.write`, Spalten in `apps/web/src/import/importSpecs.ts`).
- Kleine, getestete Schritte. Zu jeder Funktion einen Test (Vitest, bzw. SQL-Test für die Datenbank).
- Vor dem Abschluss: `npm run typecheck`, `npm test`, `npm run db:test`.
- Nicht erfinden: Wenn eine Anforderung oder ein SAP-Detail unklar ist, nachfragen statt raten
  (API-Namen und -Verfügbarkeit im SAP Business Accelerator Hub prüfen).

## Stand und nächste Schritte
Vorhanden: Datenmodell v0.7 (75 Tabellen), RLS, Dev-Login, Projektliste, Projektseite mit Wellen (Wave-ID), Migrationsobjekten, Standorten, Systemen und Scope-Matrix, Konfigurator für Administratoren (Branding, Standardsprache, ID-Muster), Berechtigungen v1 (Rechte je Bereich, Projektmitglieder, Benutzerumschalter im Dev-Modus), Benutzer- und Organisationsverwaltung im Konfigurator (`/api/admin/*`, nur Mandanten-Admins), Rollen und Rechte-Matrix im Konfigurator (`/api/admin/roles`), Papierkorb (Archivieren, Wiederherstellen, endgültig Löschen nur unbenutzter Einträge, sonst 409), Data Mapping (Mapping-Kopf je Migrationsobjekt, Zeilen, Detail-Fenster; Rechte `mapping.read`/`mapping.write`), alle Listen als SAP-UI5-Grid-Table (AnalyticalTable, `apps/web/src/components/grid/FioriGrid.tsx`, Bearbeiten per Doppelklick/Enter/F2), persönliche Listenvarianten und Spaltenauswahl für alle Listen (`user_grid_layout`, `/api/layouts`), Kopieren (TSV) und Import CSV/XLSX/Zwischenablage für Mapping-Zeilen sowie Wellen, Objekte, Standorte, Systeme und Scope (eigene Parser `apps/web/src/import/tableImport.ts`, API `POST /api/projects/:id/import/:kind`, Regeln in `structure-import.rules.ts`, Spalten der Oberfläche in `apps/web/src/import/importSpecs.ts`), Kommentar-Log an allen Listen und im Detail-Fenster des Mappings (`record_comment`, `/api/projects/:id/comments`, Recht `comments.write`, nur anhängen, externe sehen nur `all_members`; Export-Views `v_<tabelle>_export` mit `comment_count`/`comment_log` über `v_comment_summary`, Export der Listen enthält das Log), Dokument-Links an allen Listen und im Mapping-Detail (Verweise auf SharePoint o. ä., keine eigenen Dateien; document + document_version mit storage_provider 'url' + document_link, Dokumentart über lookup_value document_type, Version als Freitext, link_date automatisch, Recht documents.write, Entfernen = archivieren; API /api/projects/:id/documents), Auswahllisten im Konfigurator (lookup_value, nur Mandanten-Admins, /api/admin/lookups; pflegbare Listen in CONFIGURABLE_LISTS; auch die früher festen Werte org_type, landscape_type, Status, system_type, unit_level, scope_value, migration_approach, load_cycle_type), Migrationsobjekt mit allen Feldern (Workstream, Prozess, Quell-/Zielsystem per Composite-FK, Vorgehen und Komplexität als Auswahllisten) und Rollen-Spalten (role.object_column im Konfigurator, Personen = Projektmitglieder über migration_object_assignment, mehrere je Rolle), Workstreams (Owner = Projektmitglied, Zuordnung von Projektmitgliedern über workstream_member), Prozesse je Projekt (Standard RTR, PTP, …), Load Cycles, ID-Muster für alle fachlichen Schlüssel im Konfigurator, Datumsfelder mit Kalender, Export CSV und XLSX (eigener Writer `apps/web/src/lib/xlsx.ts`), UUIDv7, Process Flow Designer (Migration 0016: `flow`/`flow_step`/`flow_task`/`flow_link`, Vorlage je Migrationsvorgehen beim Mandanten mit `project_id` NULL, Kopie je Projekt; Team = Projektrolle, Klassifizierung und Status als Auswahllisten `task_classification`/`task_status`; Ausführung je Load Cycle und Objekt in `flow_task_execution`; Rechte `flows.read`/`flows.write`/`flow_tasks.write`; eigene Darstellung im Stil von sap.suite.ui.commons.ProcessFlow in `apps/web/src/components/processflow/`, da SAPUI5 nicht Teil der UI5 Web Components ist).
Als Nächstes: Data Mapping vertiefen (Versionen und Freigabe, Export im Excel-Layout der Vorlage), Rollenzuweisung an Objekten und Scope, OIDC-Anmeldung,
Notizen (`record_note`), Dokumentenspeicher (S3, auf document_version aufbauend), Mapping-Status im Detail-Fenster, Berichte.
