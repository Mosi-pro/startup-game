# Installation auf dem Spielserver

Offizieller Spielserver: **http://62.83.118.174** (Netcup VPS, Debian 13, CloudPanel, Nginx, MySQL 8.4).
Diese Adresse ist fest im Windows-Client hinterlegt (`desktop/src/serverConfig.ts`).

## Ablauf für den Betreiber

```
Betreiber                                   Spieler
─────────                                   ───────
1. install.sh auf dem VPS ausführen
2. Release erstellen (Tag v*) → GitHub baut
   STARTUP-SIMULATOR-Windows.zip
3. Download-Link weitergeben
                                            4. ZIP laden, entpacken
                                            5. STARTUP-SIMULATOR starten
                                            6. verbindet sich automatisch
```

Spieler müssen nichts konfigurieren. Auf dem Server läuft nur der Spielserver (API, Echtzeit, Tagesabschluss) – keine Weboberfläche, keine Downloads.

### Ressourcen

Ausgelegt auf einen kleinen VPS (**3 GB RAM, 40 GB Speicher**), auf dem CloudPanel und MySQL mitlaufen:

| Maßnahme | Wert |
|---|---|
| Installierte Pakete | nur `shared` + `backend` (≈ 410 MB) |
| Node-Heap / systemd | `--max-old-space-size=320`, `MemoryHigh=450M`, `MemoryMax=600M` |
| Datenbankverbindungen | `DATABASE_CONNECTION_LIMIT=4` |
| Journal | max. 300 MB (nur nach Rückfrage, nur wenn noch keine Grenze gesetzt ist) |
| Backups | die letzten 7 |
| Spieldaten | Monatswerte statt Tageswerte, alte Kontobewegungen und Ereignisse werden gelöscht |

## 1. Datenbank

Nichts zu tun. Läuft auf dem Server noch keine Datenbank, installiert `install.sh` nach Rückfrage **MariaDB** aus Debian (nur lokal erreichbar; das Spiel ist mit MariaDB 11.8 und MySQL 8 getestet). Anschließend legt es Datenbank `startup_sim` und Benutzer `startup_sim` selbst auf dem MySQL dieses Servers an (Zugang über den root-Socket oder den CloudPanel-Master-Zugang `clpctl db:show:master-credentials`). Das Passwort wird zufällig erzeugt und nur in `backend/.env` (Rechte 600) gespeichert. Nur wenn kein automatischer Zugang möglich ist, fragt das Skript nach den Zugangsdaten.

## 2. Installation

```bash
curl -fsSL https://raw.githubusercontent.com/mosi-pro/startup-game/HEAD/scripts/install.sh -o install.sh
sudo bash install.sh --yes      # vollautomatisch, ohne Rückfragen
```

> **Privates Repository:** `raw.githubusercontent.com` und `git clone` benötigen dann Zugangsdaten. Am einfachsten: Repository einmalig mit einem Deploy-Key/Token klonen und das Skript daraus starten, z. B.
> `sudo bash install.sh --repo https://<TOKEN>@github.com/mosi-pro/startup-game.git`.

| Schritt | Aktion | Überschreibt etwas? |
|---|---|---|
| 1 | Debian-Version prüfen, CloudPanel erkennen | nein |
| 2 | Pakete prüfen (git, curl, openssl; mysqldump empfohlen) – Installation nur nach Rückfrage | nein |
| 3 | Node.js ≥ 22 prüfen – Installation nur nach Rückfrage | nein |
| 4 | Systembenutzer `startupsim`, Ordner `/opt/startup-simulator` | bricht ab, wenn Ordner nicht leer |
| 5–6 | Repository klonen, `npm ci` nur für Spielserver-Pakete | – |
| 7 | Datenbank und Benutzer lokal anlegen, `backend/.env` erzeugen (zufällige Passwörter, Rechte 600) | eine funktionierende `.env` bleibt; eine defekte nur nach Rückfrage |
| 8–11 | DB-Verbindung prüfen, Migrationen, Stammdaten, npm-Cache leeren | – |
| 12–13 | systemd-Dienst `startup-simulator` (mit Speicherlimit) starten, Healthcheck | Unit nur nach Rückfrage |
| 14 | Nginx-Serverblock nur für `62.83.118.174` → `127.0.0.1:3100` (inkl. WebSockets) | nur nach Rückfrage, nur wenn noch keiner existiert; bei fehlgeschlagenem `nginx -t` wird die Datei wieder entfernt |
| 15 | journald auf 300 MB begrenzen | nur nach Rückfrage, nur wenn noch keine Grenze existiert |

Danach optional: Administratorkonto anlegen. Später jederzeit:

```bash
cd /opt/startup-simulator/backend && sudo -u startupsim npm run admin:create -- admin@example.de admin
```

## 3. Windows-Client verteilen

Der Client wird in GitHub Actions gebaut. Ein Tag `v*` erzeugt ein Release mit `STARTUP-SIMULATOR-Windows.zip` (Setup- und portable EXE) sowie Prüfsummen:

```bash
git tag v0.1.1 && git push origin v0.1.1
```

Den Link zum Release an die Spieler weitergeben. Der Spielserver liefert keine Dateien aus.

## 4. Updates

```bash
sudo bash /opt/startup-simulator/scripts/update.sh              # aktueller Branch
sudo bash /opt/startup-simulator/scripts/update.sh --ref v0.2.0 # bestimmte Version
sudo bash /opt/startup-simulator/scripts/update.sh --rollback   # Code zurück auf den Stand vor dem letzten Update
```

Ablauf: Stand prüfen → **mysqldump-Backup** (`/opt/startup-simulator/backups`, 7 werden behalten) → Fast-Forward → `npm ci` (nur Spielserver) → Migrationen → Build → npm-Cache leeren → Neustart → Healthcheck.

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
