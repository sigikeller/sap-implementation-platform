#!/bin/bash
# Legt die Anwendungsrolle sap_app mit Passwort aus SAP_APP_PASSWORD an (nur beim ersten Start des leeren Volumes).
# Sie umgeht Row-Level-Security NICHT. Rechte vergeben die Migrationen (0003).
set -euo pipefail
: "${SAP_APP_PASSWORD:?SAP_APP_PASSWORD fehlt}"
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v pw="$SAP_APP_PASSWORD" <<'SQL'
CREATE ROLE sap_app LOGIN PASSWORD :'pw' NOSUPERUSER NOBYPASSRLS;
SQL
