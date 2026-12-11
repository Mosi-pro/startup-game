# STARTUP SIMULATOR

**Your idea. Your company. Your economy. Your future.**

Realistische Multiplayer-Unternehmenssimulation: eigene Geschäftsideen, 30 Branchen, Gründung mit Familienunterstützung, Eigenfinanzierung oder vor einer Investorenjury, doppelte Buchführung und eine gemeinsame, serverseitige Wirtschaft. Spielbar im Browser und als Windows-Programm, beide mit demselben Spielstand.

> **Stand: v0.1.0 – Phase 1 abgeschlossen.** Accounts, Spielwelten (öffentlich/privat), serverseitige Spielzeit, Echtzeit-Multiplayer, Admin-Panel, Web- und Windows-Client, CI/CD, VPS-Installation. Das vollständige Datenbankmodell für alle Phasen ist angelegt. Fahrplan: [docs/ROADMAP.md](docs/ROADMAP.md).

## Inhalt

| Ordner | Inhalt |
|---|---|
| `frontend/` | React-19-Oberfläche (Web **und** Desktop) |
| `backend/` | Node.js-API (Express 5, Socket.IO, Prisma 7/MySQL), Spielzeit-Engine, Tests |
| `shared/` | gemeinsame Typen, Validierung (Zod), Konstanten, 30 Branchen |
| `desktop/` | Electron-Client, Installer-Konfiguration (electron-builder) |
| `scripts/` | `install.sh`, `update.sh` (VPS), Icon-Generator |
| `docs/` | [Architektur](docs/ARCHITEKTUR.md) · [Datenmodell](docs/DATENBANKMODELL.md) · [Roadmap](docs/ROADMAP.md) · [Installation](docs/INSTALLATION.md) · [Desktop](docs/DESKTOP.md) · [Entwicklungsprotokoll](docs/ENTWICKLUNGSPROTOKOLL.md) |
| `tests/` | Teststrategie (Tests liegen in `backend/tests`) |

## Server installieren (Netcup VPS, Debian 13, CloudPanel)

```bash
curl -fsSL https://raw.githubusercontent.com/mosi-pro/startup-game/main/scripts/install.sh -o install.sh
sudo bash install.sh
```

Danach in CloudPanel eine **Node.js Site** mit App-Port `3100` anlegen und SSL aktivieren. Details, Variante mit eigenem Nginx, Updates und Backups: [docs/INSTALLATION.md](docs/INSTALLATION.md).

Update: `sudo bash /opt/startup-simulator/scripts/update.sh`

## Windows-EXE

* **Download:** GitHub → *Releases* → `STARTUP-SIMULATOR-Setup.exe` (Installer) oder `STARTUP-SIMULATOR-Portable.exe`.
* **Selbst bauen (unter Windows):**
  ```bash
  npm ci
  npm run build:windows
  ```
  Ergebnis: `release/STARTUP-SIMULATOR-Setup.exe` und `release/STARTUP-SIMULATOR-Portable.exe`.

Beim ersten Start fragt der Client nach der Serveradresse (z. B. `https://spiel.example.de`), testet die Verbindung und merkt sich die Anmeldung. Mehr: [docs/DESKTOP.md](docs/DESKTOP.md).

## Lokale Entwicklung

Voraussetzungen: Node.js 22, MySQL 8.4 (8.0 genügt lokal).

```bash
npm ci
cp backend/.env.example backend/.env      # DATABASE_URL und JWT_ACCESS_SECRET setzen, NODE_ENV=development
npm run db:migrate                          # Migrationen anwenden
npm run db:seed                             # 30 Branchen
npm run dev:backend                         # http://127.0.0.1:3100
npm run dev:frontend                        # http://localhost:5173
npm run dev:desktop                         # optional: Electron-Fenster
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
| `ci.yml` | jeder Push/PR | Typprüfung, Migrationstest gegen MySQL 8.4, Tests, Produktions-Build, Shellcheck, **Windows-EXE als Artefakt** |
| `release.yml` | Tag `v*` (z. B. `git tag v0.2.0 && git push origin v0.2.0`) | Versionsprüfung, Tests, Setup.exe, Portable.exe, Backend-/Frontend-Pakete, `version.json`, Prüfsummen, Release-Notes → **GitHub Release** |

Optionale Einstellungen (*Settings → Secrets and variables → Actions*):

* Variable `DEFAULT_SERVER_URL`: in die EXE eingetragene Standard-Serveradresse
* Secrets `WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD`: Code-Signing-Zertifikat (ohne wird unsigniert gebaut)

## Lizenz

Proprietär – alle Rechte vorbehalten.
