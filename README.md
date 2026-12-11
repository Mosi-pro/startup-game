# STARTUP SIMULATOR

**Your idea. Your company. Your economy. Your future.**

Realistische Multiplayer-Unternehmenssimulation: eigene Geschäftsideen, 30 Branchen, Gründung mit Familienunterstützung, Eigenfinanzierung oder vor einer Investorenjury, Bank, Finanzamt, Gewerbeamt, Notar, Handelsregister und IHK mit echten deutschen Regeln und eine gemeinsame Wirtschaft im Multiplayer. Gespielt wird als **Windows-Programm** – **offline als Einzelspieler ohne Server** oder online im Multiplayer, wo der Server nur das hält, was die Spieler gemeinsam brauchen.

> **Stand:** Phase 1 (Accounts, Welten, Spielzeit, Multiplayer, Admin-Panel, CI/CD, VPS-Installation) und erster Wirtschaftskern: Gründung als e. K., UG oder GmbH mit allen Behördenwegen, Geschäfts- und Privatkonto, tägliches Geschäft in 30 Branchen, Umsatzsteuer-Voranmeldung, Jahreserklärungen, Bescheide, Vorauszahlungen, Mahnwesen und Pfändung. Regeln: [docs/WIRTSCHAFT.md](docs/WIRTSCHAFT.md) · Fahrplan: [docs/ROADMAP.md](docs/ROADMAP.md).

## Inhalt

| Ordner | Inhalt |
|---|---|
| `frontend/` | React-19-Oberfläche, die in der EXE läuft |
| `backend/` | Spielserver: API (Express 5, Socket.IO, Prisma 7/MySQL), Spielzeit, Tagesabschluss der Wirtschaft, Tests |
| `shared/` | gemeinsame Typen, Validierung (Zod), 30 Branchen, Steuer- und Marktformeln (laufen auf Server **und** PC) |
| `desktop/` | Electron-Client, Installer-Konfiguration (electron-builder) |
| `scripts/` | `install.sh`, `update.sh` (VPS), Icon-Generator |
| `docs/` | [Architektur](docs/ARCHITEKTUR.md) · [Wirtschaft](docs/WIRTSCHAFT.md) · [Datenmodell](docs/DATENBANKMODELL.md) · [Roadmap](docs/ROADMAP.md) · [Installation](docs/INSTALLATION.md) · [Desktop](docs/DESKTOP.md) · [Entwicklungsprotokoll](docs/ENTWICKLUNGSPROTOKOLL.md) |
| `tests/` | Teststrategie (Tests liegen in `backend/tests`) |

## Spielserver

Offizieller Server: **http://62.83.118.174** – fest im Windows-Client hinterlegt; die EXE verbindet sich beim Start automatisch.

Der Server ist bewusst schlank (ausgelegt auf 3 GB RAM und 40 GB Speicher): nur API, Echtzeit und der verbindliche Tagesabschluss. Er liefert keine Weboberfläche und keine Downloads aus. Prognosen, Auswertungen und Steuervorschauen rechnet der PC des Spielers.

Installation auf dem VPS (Debian 13, CloudPanel):

```bash
curl -fsSL https://raw.githubusercontent.com/mosi-pro/startup-game/HEAD/scripts/install.sh -o install.sh
sudo bash install.sh --yes      # vollautomatisch, ohne Rückfragen
```

Das Skript legt die Datenbank selbst auf dem Server an (keine Eingaben nötig), installiert nur Spielserver-Pakete, richtet Dienst (mit Speicherlimit), Datenbankschema, Nginx-Weiterleitung für die IP und eine Protokollgrößen-Grenze ein – jeweils mit Rückfrage. Details, Updates und Backups: [docs/INSTALLATION.md](docs/INSTALLATION.md).

Update: `sudo bash /opt/startup-simulator/scripts/update.sh`

## Windows-EXE

* **Für Spieler:** `STARTUP-SIMULATOR-Windows.zip` aus dem GitHub-Release herunterladen, entpacken, `STARTUP-SIMULATOR-Portable.exe` starten (oder `STARTUP-SIMULATOR-Setup.exe` installieren).
* **Für den Betreiber:** Release erstellen (`git tag v0.1.1 && git push origin v0.1.1`) – GitHub Actions baut EXE und ZIP und hängt beides an das Release. Den Download-Link an die Spieler weitergeben.
* **Selbst bauen (unter Windows):**
  ```bash
  npm ci
  npm run build:windows
  ```
  Ergebnis: `release/STARTUP-SIMULATOR-Setup.exe` und `release/STARTUP-SIMULATOR-Portable.exe` (in CI zusätzlich `STARTUP-SIMULATOR-Windows.zip`).

Beim ersten Start wählt man **Offline spielen** (das ganze Spiel läuft auf dem PC, Spielstand unter `%APPDATA%\STARTUP SIMULATOR\offline`, kein Konto nötig) oder **Online spielen** (offizieller Spielserver, Multiplayer). Der Modus lässt sich jederzeit wechseln. Mehr: [docs/DESKTOP.md](docs/DESKTOP.md).

## Lokale Entwicklung

Voraussetzungen: Node.js 22, MySQL 8.4 (8.0 genügt lokal).

```bash
npm ci
cp backend/.env.example backend/.env      # DATABASE_URL und JWT_ACCESS_SECRET setzen, NODE_ENV=development
npm run db:migrate                          # Migrationen anwenden
npm run db:seed                             # 30 Branchen, Regionen, Städte
npm run dev:backend                         # http://127.0.0.1:3100
npm run dev:frontend                        # http://localhost:5173 (nur Entwicklung; CORS_ORIGINS=http://localhost:5173)
STARTUP_SIM_SERVER=http://127.0.0.1:3100 npm run dev:desktop   # optional: Electron gegen lokalen Server
```

Admin anlegen: `npm run build:backend && npm run admin:create -w backend -- du@example.de admin`

### Qualität

```bash
npm run typecheck   # alle Pakete
npm test            # Unit- und Integrationstests (benötigt DATABASE_URL)
```

## GitHub Actions

| Workflow | Auslöser | Ergebnis |
|---|---|---|
| `ci.yml` | jeder Push/PR | Typprüfung, Migrationstest gegen MySQL 8.4, Tests, Produktions-Build, Shellcheck, **Windows-EXE + ZIP als Artefakt** |
| `release.yml` | Tag `v*` (z. B. `git tag v0.2.0 && git push origin v0.2.0`) | Versionsprüfung, Tests, Setup.exe, Portable.exe, **Windows-ZIP**, Spielserver-Paket, `version.json`, Prüfsummen, Release-Notes → **GitHub Release** |

Optional (*Settings → Secrets and variables → Actions*): Secrets `WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD` für Code-Signing (ohne wird unsigniert gebaut).

## Lizenz

Proprietär – alle Rechte vorbehalten.
