# 0002 – Berechtigungsmodell v1

Stand: 2026-11-29 · Status: umgesetzt (Stufe A), menschliche Prüfung offen

## Entscheidung
- **Projektzugriff nur für Mitglieder.** Wer nicht (gültig) in `project_member` steht, sieht das Projekt nicht (API antwortet 404).
  Mandanten-Administratoren (`app_user.is_tenant_admin`) haben in allen Projekten ihres Mandanten alle Rechte.
- **Rechte pro Bereich und Aktion** (`permission`, z. B. `scope.read`, `scope.write`, `members.manage`), gebündelt in Rollen
  (`role_permission`). Standardrollen: admin, project_manager, FDO, BDO, viewer (`seed_default_role_permissions`).
- **Externe** (Organisation nicht `owner`, oder Gast) erhalten nur Rechte aus Rollen mit `external_allowed = true`;
  die API verhindert zusätzlich, ihnen andere Rollen zuzuweisen.
- **Eine Quelle der Wahrheit:** die SQL-Funktion `effective_project_permissions(projekt, benutzer)`. Die API ruft sie über
  `AccessService.require()` auf; Testfälle in `db/tests/permissions.sql`.
- Mitgliedschaften mit Geltungsbereich `wave`/`workstream` vergeben in v1 noch **keine** Rechte.
- Projekte anlegen dürfen Administratoren und interne Benutzer; der Ersteller wird Projektleiter.

## Bewusst noch offen
- Sichtbarkeit je Datensatz (`visibility`) und Informationsbarrieren zwischen Organisationen.
- Rechte je Welle/Workstream.
- Verwaltung von Benutzern, Organisationen und der Rollen-Rechte-Matrix in der Oberfläche (Stufe B).
- Echte Anmeldung (OIDC). Bis dahin gilt der Dev-Modus mit Benutzerumschalter (nur lokal).
- Datenbankseitige Durchsetzung der Mitgliedschaft per RLS (heute: Mandanten-RLS + Prüfung in der API).
