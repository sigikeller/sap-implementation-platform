# Betrieb auf dem Raspberry Pi (pa.4skeller.ch)

Die Plattform läuft auf dem Pi 5 (arm64) als eigenes Compose-Projekt `pa` und ist über den vorhandenen
Cloudflare Tunnel (Container `cloudflare-tunnel`, Netz `docker-compose_default`) erreichbar.

```
Internet ──► Cloudflare Access (Login) ──► Tunnel ──► pa-web (nginx) ──► api ──► db
                                                      └─ Netz tunnel ─┘  └─ nur Netz internal ─┘
```

- Keine Host-Ports: Die anderen Container auf dem Pi (Port 80, 3306, 8082, 8765 …) sind nicht betroffen.
- Datenbank und API sind von aussen nicht erreichbar, nur `pa-web` hängt im Netz des Tunnels.

> **Anmeldung:** Cloudflare Access lässt nur freigegebene E-Mail-Adressen durch. Die API prüft das Access-Token
> selbst (`AUTH_MODE=cf-access`) und ordnet die E-Mail-Adresse einem aktiven Benutzer im Mandanten `AUTH_TENANT_ID` zu.
> Wer in Access freigegeben ist, aber keinen Benutzer in der App hat, bekommt „Kein Zugang“ (403).
> **Access immer vor der Route im Tunnel einrichten.**

## 1. Cloudflare Access (zuerst!)

Zero Trust (https://one.dash.cloudflare.com) → **Access → Applications → Add an application → Self-hosted**

- Application name: `Project Platform`, Domain: `pa.4skeller.ch`
- Policy: Action **Allow**, Include → **Emails** → deine E-Mail-Adresse(n)
- Login-Methode: „One-time PIN“ genügt (Code per E-Mail)

Zwei Werte für die `.env` auf dem Pi notieren:
- **`CF_ACCESS_AUD`:** in der Access-Anwendung unter Overview/Übersicht → „Application Audience (AUD) Tag“
- **`CF_ACCESS_TEAM_DOMAIN`:** Zero Trust → Settings → „Team name and domain“, als `https://<team>.cloudflareaccess.com`

## 2. Auf dem Pi installieren

```bash
cd ~
git clone https://github.com/sigikeller/sap-implementation-platform.git
cd sap-implementation-platform/deploy/pi
cp .env.example .env
sed -i "s/^POSTGRES_OWNER_PASSWORD=.*/POSTGRES_OWNER_PASSWORD=$(openssl rand -hex 24)/; s/^SAP_APP_PASSWORD=.*/SAP_APP_PASSWORD=$(openssl rand -hex 24)/" .env
chmod 600 .env
nano .env                           # CF_ACCESS_TEAM_DOMAIN und CF_ACCESS_AUD eintragen (siehe Schritt 1)

docker compose up -d --build        # erster Build auf dem Pi dauert einige Minuten
docker compose ps                   # db healthy, migrate exited (0), api und web up
docker compose exec -T db psql -U pa_owner -d pa_db -v ON_ERROR_STOP=1 -q -f /db/seed/dev_seed.sql   # Testdaten (einmalig)
```

Ersten Benutzer mit der eigenen Access-E-Mail-Adresse verknüpfen (der Demo-Admin aus dem Seed ist Mandanten-Administrator):

```bash
docker compose exec -T db psql -U pa_owner -d pa_db -v ON_ERROR_STOP=1 \
  -c "UPDATE app_user SET email = 'deine@adresse.ch', display_name = 'Dein Name' WHERE id = '01900000-0000-7000-8000-000000000003'"
```

Weitere Benutzer danach im Konfigurator unter **User Management** anlegen und zusätzlich in der Access-Policy freigeben.

Prüfen, ob der Tunnel-Container `pa-web` erreicht:

```bash
docker run --rm --network docker-compose_default curlimages/curl -s http://pa-web/health
```

## 3. Route im Tunnel

Zero Trust → **Networks → Tunnels** → Tunnel des Pi → **Configure → Public Hostname → Add**

- Subdomain `pa`, Domain `4skeller.ch`, Path leer
- Service: Type **HTTP**, URL **`pa-web:80`**

Cloudflare legt den DNS-Eintrag selbst an. Danach https://pa.4skeller.ch öffnen: zuerst kommt der Access-Login.

(Falls der Tunnel nicht im Dashboard, sondern über eine `config.yml` verwaltet wird: dort unter `ingress`
`- hostname: pa.4skeller.ch` / `service: http://pa-web:80` vor der Abschlussregel eintragen und den Container neu starten.)

## Aktualisieren

```bash
cd ~/sap-implementation-platform && git pull
cd deploy/pi && docker compose up -d --build   # neue Migrationen laufen automatisch (Dienst migrate)
docker image prune -f
```

**Umstieg einer bestehenden Installation auf die Access-Anmeldung** (einmalig): Vor dem `up` die drei Werte
`CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `AUTH_TENANT_ID` in `.env` ergänzen (siehe `.env.example`) und den eigenen
Benutzer wie in Schritt 2 mit der Access-E-Mail-Adresse verknüpfen. Fehlt ein Wert, bricht `docker compose` mit einer Meldung ab.

### Einmalig: Datenbank `sap` → `pa_db`, Besitzer `sap_owner` → `pa_owner`

Nur für Installationen, die noch mit den alten Namen laufen. Die Daten bleiben erhalten, App ca. 1 Minute offline.
Die Anwendungsrolle `sap_app` bleibt (die Migrationen vergeben ihr die Rechte unter diesem Namen).
Postgres erlaubt nicht, den angemeldeten Benutzer selbst umzubenennen, daher kurz eine Hilfsrolle.

```bash
cd ~/sap-implementation-platform/deploy/pi
bash backup.sh                      # Sicherung mit den alten Namen – VOR git pull
git pull
docker compose stop api web
docker compose exec -T db psql -U sap_owner -d postgres -v ON_ERROR_STOP=1 <<'SQL'
ALTER DATABASE sap RENAME TO pa_db;
CREATE ROLE tmp_rename SUPERUSER LOGIN;
SQL
docker compose exec -T db psql -U tmp_rename -d postgres -v ON_ERROR_STOP=1 -v pw="$(grep '^POSTGRES_OWNER_PASSWORD=' .env | cut -d= -f2-)" <<'SQL'
ALTER ROLE sap_owner RENAME TO pa_owner;
ALTER ROLE pa_owner PASSWORD :'pw';
SQL
docker compose exec -T db psql -U pa_owner -d postgres -v ON_ERROR_STOP=1 -c "DROP ROLE tmp_rename"
docker compose up -d
docker compose ps -a                # migrate: Exited (0), api/web up
```

Danach in DBeaver Datenbank `pa_db` und Benutzer `pa_owner` eintragen.

## Backup und Wiederherstellung

```bash
chmod +x ~/sap-implementation-platform/deploy/pi/backup.sh
crontab -e   # Zeile einfügen:
# 15 3 * * * $HOME/sap-implementation-platform/deploy/pi/backup.sh >> $HOME/pa-backup.log 2>&1
```

Sicherungen liegen in `deploy/pi/backups/` (14 Tage). Läuft der Pi von einer SD-Karte, die Dumps zusätzlich
woanders hin kopieren. Wiederherstellen:

```bash
docker compose exec -T db pg_restore -U pa_owner -d pa_db --clean --if-exists < backups/pa-<datum>.dump
```

## Nützliches

```bash
docker compose logs -f api          # Logs der API
docker compose down                 # stoppen (Daten bleiben im Volume pa_pgdata)
docker compose down -v              # ACHTUNG: löscht auch die Datenbank
```
