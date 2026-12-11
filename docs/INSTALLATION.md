# Installation auf dem VPS (Debian 13, CloudPanel, Nginx, MySQL 8.4)

## Kurzfassung

```bash
# 1. Datenbank anlegen (CloudPanel → Databases → Add Database) oder per CLI:
clpctl db:add --domainName=spiel.example.de --databaseName=startup_sim --databaseUserName=startup_sim --databaseUserPassword='SICHERES-PASSWORT'

# 2. Installationsskript holen und starten
curl -fsSL https://raw.githubusercontent.com/mosi-pro/startup-game/main/scripts/install.sh -o install.sh
sudo bash install.sh

# 3. CloudPanel → Sites → Add Site → "Create a Node.js Site" (App Port 3100), danach SSL aktivieren
```

> Für ein **privates** Repository: Deploy-Key oder Token verwenden, z. B.
> `sudo bash install.sh --repo git@github.com:mosi-pro/startup-game.git` (SSH-Deploy-Key unter `/opt/startup-simulator/.ssh` des Dienstbenutzers hinterlegen) oder das Skript aus einem lokalen Klon starten.

## Was `install.sh` macht

| Schritt | Aktion | Überschreibt etwas? |
|---|---|---|
| 1 | Debian-Version prüfen (Warnung + Rückfrage bei ≠ 13), CloudPanel erkennen | nein |
| 2 | Pakete prüfen (git, curl, openssl; mysqldump empfohlen) – Installation nur nach Rückfrage | nein |
| 3 | Node.js ≥ 22 prüfen – NodeSource-Installation nur nach Rückfrage | nein |
| 4 | Systembenutzer `startupsim` und `/opt/startup-simulator` anlegen | bricht ab, wenn Ordner nicht leer |
| 5 | Repository klonen | – |
| 6 | `npm ci` (ohne Electron-Binary) | – |
| 7 | `backend/.env` interaktiv erzeugen, JWT-Secret zufällig, Rechte 600 | **nie** – vorhandene `.env` bleibt |
| 8 | Backend bauen, Datenbankverbindung testen | – |
| 9 | `prisma migrate deploy` + Stammdaten-Seed | – |
| 10–11 | Frontend und Backend bauen | – |
| 12 | systemd-Dienst `startup-simulator` anlegen und starten | nur nach Rückfrage, falls vorhanden |
| 13 | Healthcheck `http://127.0.0.1:3100/api/health` | – |

Anschließend kann direkt ein Administratorkonto angelegt werden. Später jederzeit:

```bash
cd /opt/startup-simulator/backend && sudo -u startupsim npm run admin:create -- admin@example.de admin
```

Nicht-interaktiv (z. B. für Automatisierung):

```bash
sudo DB_PASSWORD='…' DB_NAME=startup_sim DB_USER=startup_sim PUBLIC_URL=https://spiel.example.de bash install.sh --yes
```

## Nginx / CloudPanel

### Variante A – CloudPanel „Node.js Site“ (empfohlen)

1. *Sites → Add Site → Create a Node.js Site*: Domain eintragen, Node.js-Version 22, **App Port 3100**.
2. Der Node-Prozess wird von **systemd** gestartet (nicht zusätzlich in CloudPanel/PM2 starten).
3. Im **Vhost-Editor** prüfen, dass der `location /`-Block WebSockets durchreicht:
   ```nginx
   proxy_http_version 1.1;
   proxy_set_header Upgrade $http_upgrade;
   proxy_set_header Connection "upgrade";
   proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
   proxy_set_header X-Forwarded-Proto $scheme;
   proxy_read_timeout 120s;
   ```
4. *SSL/TLS → Actions → New Let's Encrypt Certificate*.
5. In `backend/.env` muss `CORS_ORIGINS` die öffentliche Adresse enthalten (z. B. `https://spiel.example.de`).

Das Frontend wird dabei vom Node-Prozess ausgeliefert (`SERVE_FRONTEND_DIR=../frontend/dist`).

### Variante B – eigener Nginx-Server-Block

Siehe [`docs/nginx/startup-simulator.conf`](nginx/startup-simulator.conf): Nginx liefert `frontend/dist` statisch aus und leitet `/api` und `/socket.io` an Node weiter. Dann `SERVE_FRONTEND_DIR` in `.env` leer lassen.

## Updates

```bash
sudo bash /opt/startup-simulator/scripts/update.sh              # aktueller Branch
sudo bash /opt/startup-simulator/scripts/update.sh --ref v0.2.0 # bestimmte Version
sudo bash /opt/startup-simulator/scripts/update.sh --rollback   # Code zurück auf den Stand vor dem letzten Update
```

`update.sh`: Stand prüfen (keine lokalen Änderungen) → **mysqldump-Backup** nach `/opt/startup-simulator/backups` (14 werden behalten) → `git fetch` + Fast-Forward → `npm ci` → `prisma migrate status/deploy` → Build → Neustart → Healthcheck. Schlägt ein Schritt vor dem Neustart fehl, läuft der alte Prozess weiter; die Meldung nennt Schritt, Backup-Datei und Rollback-Befehl.

Backup einspielen:

```bash
gunzip -c /opt/startup-simulator/backups/<datei>.sql.gz | mysql -u startup_sim -p startup_sim
```

## Betrieb

```bash
systemctl status startup-simulator
journalctl -u startup-simulator -f
curl -s http://127.0.0.1:3100/api/health
```

Beim Stoppen (`systemctl stop/restart`) sichert der Server den Spielzeitstand; nach dem Start werden verpasste Spieltage (max. `CLOCK_MAX_CATCHUP_DAYS`) nachverarbeitet.

## Sicherheit

* Keine Zugangsdaten im Repository. Für GitHub Actions nur **Secrets** (`WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`) und **Variables** (`DEFAULT_SERVER_URL`).
* `backend/.env` hat die Rechte 600 und gehört dem Dienstbenutzer.
* Der Node-Prozess lauscht nur auf `127.0.0.1`; öffentlich erreichbar ist ausschließlich Nginx.
