#!/usr/bin/env bash
# Wendet db/migrations/*.sql der Reihe nach an (je Datei eine Transaktion) und merkt sich Version + Pruefsumme.
# Bereits angewendete Dateien duerfen nicht veraendert werden (Pruefsumme) - Aenderungen immer als neue Migration.
# Aufruf: DATABASE_URL_OWNER=postgres://owner:pw@host:5432/db ./db/migrate.sh
set -euo pipefail
: "${DATABASE_URL_OWNER:?DATABASE_URL_OWNER fehlt (Verbindung als Besitzerrolle)}"
DIR="$(cd "$(dirname "$0")" && pwd)/migrations"
PSQL=(psql "$DATABASE_URL_OWNER" -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" -c "CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())"

for f in $(ls "$DIR"/*.sql | sort); do
  v="$(basename "$f" .sql)"
  sum="$(sha256sum "$f" | cut -d' ' -f1)"
  applied="$("${PSQL[@]}" -At -c "SELECT checksum FROM schema_migrations WHERE version = '$v'")"
  if [ -n "$applied" ]; then
    [ "$applied" = "$sum" ] || { echo "FEHLER: Migration $v wurde nach dem Anwenden veraendert." >&2; exit 1; }
    echo "uebersprungen: $v"
    continue
  fi
  echo "wende an: $v"
  "${PSQL[@]}" --single-transaction -f "$f" \
    -c "INSERT INTO schema_migrations (version, checksum) VALUES ('$v', '$sum')"
done
echo "Migrationen abgeschlossen."
