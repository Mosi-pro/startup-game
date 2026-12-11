# Installation auf dem Spielserver

Offizieller Spielserver: **http://62.83.118.174** (Netcup VPS, Debian 13, CloudPanel, Nginx, MySQL 8.4).
Diese Adresse ist fest im Windows-Client hinterlegt (`desktop/src/serverConfig.ts`).

## Ablauf für den Betreiber

```
Betreiber                                   Spieler
─────────                                   ───────
1. install.sh auf dem VPS ausführen         
2. Release erstellen → EXE liegt auf GitHub 
3. fetch-client.sh legt die EXE auf den     
   Server (passiert in install/update auto.)
                                            4. http://62.83.118.174 öffnen
                                            5. „Windows-App“ herunterladen, installieren
                                            6. Spiel starten → verbindet sich automatisch
```

Spieler müssen nichts konfigurieren. Browser und Windows-App verwenden dieselben Konten und Spielstände.

## 1. Datenbank anlegen

CloudPanel → *Databases* → *Add Database* (Name z. B. `startup_sim`, Benutzer `startup_sim`), oder per CLI:

```bash
clpctl db:add --domainName=<eine-bestehende-cloudpanel-site> --databaseName=startup_sim --databaseUserName=startup_sim --databaseUserPassword='SICHERES-PASSWORT'
```

## 2. Installation

```bash
curl -fsSL https://raw.githubusercontent.com/mosi-pro/startup-game/main/scripts/install.sh -o install.sh
sudo bash install.sh
```

> **Privates Repository:** `raw.githubusercontent.com` und `git clone` benötigen dann Zugangsdaten. Am einfachsten: Repository einmalig mit einem Deploy-Key/Token klonen und das Skript daraus starten, z. B.
> `sudo bash install.sh --repo https://<TOKEN>@github.com/mosi-pro/startup-game.git`.
> Für das Herunterladen der EXE aus GitHub-Releases den Token in `/opt/startup-simulator/.github-token` (Rechte 600) ablegen.

| Schritt | Aktion | Überschreibt etwas? |
|---|---|---|
| 1 | Debian-Version prüfen, CloudPanel erkennen | nein |
| 2 | Pakete prüfen (git, curl, openssl; mysqldump empfohlen) – Installation nur nach Rückfrage | nein |
| 3 | Node.js ≥ 22 prüfen – Installation nur nach Rückfrage | nein |
| 4 | Systembenutzer `startupsim`, Ordner `/opt/startup-simulator` | bricht ab, wenn Ordner nicht leer |
| 5–6 | Repository klonen, `npm ci` | – |
| 7 | `backend/.env` erzeugen (DB-Zugang, zufälliges JWT-Secret, Rechte 600) | **nie** – vorhandene `.env` bleibt |
| 8–11 | DB-Verbindung prüfen, Migrationen, Stammdaten, Builds | – |
| 12–13 | systemd-Dienst `startup-simulator` starten, Healthcheck | Unit nur nach Rückfrage |
| 14 | Nginx-Serverblock nur für `62.83.118.174` → `127.0.0.1:3100` (inkl. WebSockets) | nur nach Rückfrage, nur wenn noch keiner existiert; bei fehlgeschlagenem `nginx -t` wird die Datei wieder entfernt |
| 15 | Windows-Client nach `/opt/startup-simulator/downloads` legen | ersetzt nur die beiden EXE-Dateien |

Danach optional: Administratorkonto anlegen. Später jederzeit:

```bash
cd /opt/startup-simulator/backend && sudo -u startupsim npm run admin:create -- admin@example.de admin
```

## 3. Windows-Client bereitstellen

Der Client wird in GitHub Actions gebaut (Tag `v*` → Release mit `STARTUP-SIMULATOR-Setup.exe` und `STARTUP-SIMULATOR-Portable.exe`).

```bash
sudo bash /opt/startup-simulator/scripts/fetch-client.sh                 # neuestes Release
sudo bash /opt/startup-simulator/scripts/fetch-client.sh --tag v0.2.0    # bestimmte Version
sudo bash /opt/startup-simulator/scripts/fetch-client.sh --from-dir /root/upload   # selbst gebaute EXE (z. B. per scp hochgeladen)
```

Die Prüfsummen aus dem Release werden kontrolliert. Die Dateien erscheinen sofort auf der Startseite unter „Windows-App“ (`/api/downloads`, Download über `/downloads/<datei>`). `update.sh` aktualisiert sie automatisch.

## 4. Updates

```bash
sudo bash /opt/startup-simulator/scripts/update.sh              # aktueller Branch
sudo bash /opt/startup-simulator/scripts/update.sh --ref v0.2.0 # bestimmte Version (holt auch die passende EXE)
sudo bash /opt/startup-simulator/scripts/update.sh --rollback   # Code zurück auf den Stand vor dem letzten Update
```

Ablauf: Stand prüfen → **mysqldump-Backup** (`/opt/startup-simulator/backups`, 14 werden behalten) → Fast-Forward → `npm ci` → Migrationen → Build → Neustart → Healthcheck → Windows-Client aktualisieren.

Backup einspielen: `gunzip -c <datei>.sql.gz | mysql -u startup_sim -p startup_sim`

## Betrieb

```bash
systemctl status startup-simulator
journalctl -u startup-simulator -f
curl -s http://127.0.0.1:3100/api/health
```

## Sicherheitshinweis: HTTP über IP-Adresse

Der Server läuft derzeit über **HTTP ohne Verschlüsselung** (eine IP-Adresse kann kein übliches Let's-Encrypt-Zertifikat erhalten). Passwörter und Sitzungstoken werden damit unverschlüsselt übertragen. Empfehlung für den öffentlichen Betrieb: eine Domain auf die IP zeigen lassen, in CloudPanel ein Let's-Encrypt-Zertifikat ausstellen und die Adresse in `desktop/src/serverConfig.ts` auf `https://<domain>` ändern (eine Zeile, danach neues Release).

## Alternative: eigener Nginx mit Domain und TLS

Siehe [`docs/nginx/startup-simulator.conf`](nginx/startup-simulator.conf).
