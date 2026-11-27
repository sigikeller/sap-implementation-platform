# SAP Projektplattform

Plattform zur Steuerung von SAP-Implementierungsprojekten: Projekte, Wellen, Scope, Migrationsobjekte, Data Mapping,
Tests, Cutover, Bereitschaft und Berichte. Mandantenfähig, konfigurierbar, mit externem Zugriff für Kunden und Partner.

## Voraussetzungen
- Node.js 22 (`.nvmrc`), Docker Desktop (für PostgreSQL)

## Schnellstart (Entwicklung)
```bash
cp .env.example .env
npm install
npm run db:up          # PostgreSQL 16 starten
npm run db:migrate     # Schema, Funktionen, Rollen und Row-Level-Security anlegen
npm run db:seed        # Demo-Mandant, Benutzer, Rollen, Projekt
npm run db:test        # Mandantentrennung prüfen
npm run dev:api        # API auf http://localhost:3000  (Health: /health)
npm run dev:web        # Web auf http://localhost:5173
```
Beim ersten `npm install` entsteht `package-lock.json`; bitte einchecken (danach in der CI `npm ci` verwenden).

Alles in Containern: `docker compose --profile app up --build` (Web auf http://localhost:8080).

## Dev-Login
Lokal liest die API Mandant und Benutzer aus den Headern `x-tenant-id` und `x-user-id`; die Web-App sendet die Werte des Dev-Seeds.
In Produktion ist dieser Modus verboten (`AUTH_MODE=oidc`, Anmeldung noch zu implementieren).

## Struktur
| Pfad | Inhalt |
|---|---|
| `apps/api` | NestJS-API (Mandantenkontext, Projekte, UUIDv7, Document-Schnittstelle) |
| `apps/web` | React-Oberfläche (Projektliste und Anlegen) |
| `db/migrations` | `0001` Schema (74 Tabellen, Views) · `0002` Hilfsfunktionen · `0003` Rollen und RLS |
| `db/tests/rls.sql` | Test der Mandantentrennung als Anwendungsrolle |
| `docs/datamodel` | `schema.dbml` (Import in drawDB) und ER-Diagramm |
| `docs/decisions` | Architekturentscheidungen |
| `CLAUDE.md` | Regeln für Claude Code und Mitwirkende |

## Datenbank
- Migrationen mit Prüfsumme: angewendete Dateien nicht ändern, Änderungen als neue Datei `000N_beschreibung.sql`.
- Zwei Rollen: `sap_owner` (Migrationen) und `sap_app` (API, unterliegt Row-Level-Security).
- Standard-Auswahllisten eines Mandanten: `SELECT seed_default_lookups('<tenant-uuid>')`.
- Neu starten mit leerer Datenbank: `npm run db:reset`, dann migrieren und seeden.

## Nächste Schritte
Siehe `CLAUDE.md` (Abschnitt „Stand und nächste Schritte“) und `docs/decisions`.
