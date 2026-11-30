#!/bin/bash
# Sichert die Datenbank nach deploy/pi/backups/pa-<datum>.dump (pg_dump, custom format) und behaelt die letzten 14 Tage.
# Cron (taeglich 03:15):  15 3 * * * /home/<user>/sap-implementation-platform/deploy/pi/backup.sh >> /home/<user>/pa-backup.log 2>&1
# Wiederherstellen: siehe README.md
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backups
file="backups/pa-$(date +%F_%H%M).dump"
docker compose exec -T db pg_dump -U pa_owner -d pa_db -Fc > "$file.tmp"
mv "$file.tmp" "$file"
find backups -name 'pa-*.dump' -mtime +14 -delete
echo "$(date '+%F %T') Backup ok: $file ($(du -h "$file" | cut -f1))"
