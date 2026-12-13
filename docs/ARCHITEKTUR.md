# Architekturbericht – STARTUP SIMULATOR

Stand: Phase 1 + Wirtschaftskern

## 1. Prüfung der Entwicklungs- und Serverumgebung

| Bereich | Befund | Konsequenz |
|---|---|---|
| Repository | `mosi-pro/startup-game` war leer (kein Commit) | Struktur vollständig neu angelegt |
| Entwicklungsumgebung | Linux-Container, Node.js 22.23, npm 10.9 | Zielversion Node.js 22 LTS (`engines`) |
| Datenbank (Entwicklung) | Keine MySQL vorhanden → MySQL 8.0 lokal für Tests installiert | CI testet gegen **MySQL 8.4** (Zielversion) |
| Windows-Build | Ein Linux-Container kann den Windows-Installer nur eingeschränkt bauen (NSIS-Schritt benötigt Wine; in der Sandbox abgestürzt). Die portable EXE ließ sich lokal bauen. | Der verbindliche Build läuft in GitHub Actions auf `windows-latest` |
| Ziel-VPS (Netcup, Debian 13, CloudPanel) | **Aus der Entwicklungsumgebung nicht erreichbar** (keine Zugangsdaten). Es wurde nichts am Server verändert. | `scripts/install.sh` prüft Debian-Version, CloudPanel, Node.js, MySQL und Pakete direkt auf dem VPS und fragt vor jeder Änderung nach |

## 2. Gesamtarchitektur

```
┌──────────────────────────────────────────────────────────┐
│ Desktop-Client (EXE, Electron + React) – Hauptlast       │
│  komplette Oberfläche, Prognosen, Szenarien, BWA,        │
│  Steuervorschau (Formeln aus shared/src/economy)         │
└──────────────────────────┬───────────────────────────────┘
                           │ HTTP (REST /api) + WebSocket (Socket.IO)
                           ▼
              Nginx (nur Weiterleitung für 62.83.118.174)
                              ▼
┌──────────────────────────────────────────────────────────────┐
│ Node.js-Backend – modularer Monolith (Express 5, Socket.IO)  │
│  modules/auth     Accounts, Sitzungen, Rollen                │
│  modules/worlds   Spielwelten, Mitgliedschaft, Einladungen   │
│  modules/admin    Admin-Panel-API (rollengeschützt)          │
│  modules/meta     Health, Version, Stammdaten                │
│  game/clock       Serverseitige Spielzeit aller Welten       │
│  modules/game     Firma, Bank, Finanzamt, Behörden, Post     │
│  game/economy     Tagesabschluss: Verkäufe, Steuern, Fristen │
│  realtime/        Socket.IO, Anwesenheit, Ereignisbus        │
└──────────────────────────────┬───────────────────────────────┘
                               ▼ Prisma 7 (Treiberadapter MariaDB/MySQL)
                        MySQL 8.4 (CloudPanel)
```

### Grundsätze

0. **Offline-Modus.** Die EXE enthält denselben Servercode als Bündel und startet ihn bei Bedarf lokal (Electron-`utilityProcess`, `127.0.0.1`, SQLite über `node:sqlite`). Damit ist das Spiel ohne Server und ohne Internet spielbar; online gelten unverändert die folgenden Punkte.
1. **Das Spiel läuft auf dem PC.** Electron lädt den Frontend-Build über ein eigenes Protokoll (`app://startup-simulator`). Die Serveradresse `http://62.83.118.174` ist fest eingebaut (`desktop/src/serverConfig.ts`). Verteilt wird die EXE als ZIP über GitHub-Releases; der Server liefert weder Weboberfläche noch Downloads aus.
2. **Schlanker, verbindlicher Server.** Geld, Spielzeit und Fristen werden serverseitig festgelegt (Anti-Cheat, gemeinsamer Markt). Der Server rechnet dafür nur den Tagesabschluss – höchstens zwei Kontobuchungen und eine Monatsstatistik je Firma und Tag.
3. **Hauptlast beim Spieler.** Alles, was nur angezeigt oder durchgespielt wird (Marktpotenzial, Preis-Szenarien, BWA, Steuervorschau), rechnet der PC mit denselben deterministischen Funktionen aus `shared/src/economy`. Der Server liefert dafür nur Rohdaten (Monatswerte, Katalog).
4. **Modularer Monolith.** Ein Node-Prozess mit klar getrennten Modulen. Keine Microservices. Neue Phasen kommen als weitere Module unter `backend/src/modules/` hinzu.
5. **Gemeinsamer Vertrag.** `shared/` enthält Typen, Zod-Validierungsschemas, Konstanten (30 Branchen, Städte, Rechtsformen) und die reinen Funktionen der Spielzeit, des Markts und des Steuerrechts. Frontend und Backend validieren mit denselben Schemas.
6. **Isolierte Welten.** Jede spielrelevante Tabelle hängt an `worldId`. Welten teilen nur globale Stammdaten (Branchen, Städte, Vorlagen).

## 3. Spielzeit-System (Kern der Simulation)

* Je Welt: `gameStartDate`, `currentGameDay`, `dayProgressMs`, `msPerGameDay`, `timeScale`, `lastTickAt`, `clockVersion`.
* Zeitraffer (`timeScale` 1/50/100/360): Vergangene Echtzeit wird mit dem Faktor multipliziert. Höchstens 10 Spieltage je Tick, damit die Verarbeitung nie hinterherläuft. Setzen über `PATCH /api/worlds/:id/time-scale` (Besitzer/Welt-Admin).
* `WorldClockEngine` tickt jede Sekunde und rechnet Echtzeit in Spieltage um (`advanceClock` in `shared/src/gameTime.ts`, Unit-getestet).
* **Tageswechsel = eine Datenbanktransaktion**: Uhrzeit-Update + alle registrierten Tages-Handler (später Gehälter, Mieten, Produktion, Zinsen, NPC-Wirtschaft …). Entweder wird ein Spieltag vollständig verarbeitet oder gar nicht.
* **Optimistische Sperre** (`clockVersion`): ein Spieltag kann nie doppelt verarbeitet werden, auch nicht bei versehentlich zwei laufenden Prozessen.
* **Neustart-sicher:** Fortschritt wird alle 30 s (`CLOCK_PERSIST_MS`) und beim kontrollierten Herunterfahren gesichert. Nach einem Neustart werden verpasste Spieltage nachverarbeitet (begrenzt durch `CLOCK_MAX_CATCHUP_DAYS`), in Blöcken à 5 Tagen je Transaktion.
* Pausierte Welten laufen nicht; beim Fortsetzen wird die Pausenzeit nicht nachgeholt.

## 4. Sicherheit

* Passwörter: bcrypt (Kosten 12). Zeitkonstanter Login (Dummy-Hash bei unbekanntem Benutzer).
* Access-Token: JWT, 15 Minuten. Refresh-Token: 48 Byte Zufall, **nur als SHA-256-Hash** in `sessions` gespeichert, rotierend, mit bedingtem Update gegen parallele Einlösung.
* Jede Anfrage prüft Sitzung und Benutzerstatus in der DB → Logout, Sperre und Rollenwechsel wirken sofort (auch auf Socket-Verbindungen).
* Admin-Endpunkte: serverseitig `requireRole('MODERATOR')` (lesen) bzw. `ADMIN` (schreiben). Admins können sich nicht selbst sperren/herabstufen.
* Rate-Limiting auf Auth-Endpunkten, Helmet-Header, CORS-Whitelist (+ Desktop-Origin), JSON-Limit 1 MB.
* Private Welten sind für Nicht-Mitglieder unsichtbar (404). Einladungscodes werden atomar per SQL-Bedingung eingelöst (`uses < maxUses`).
* Transport: Der Server läuft vorerst über HTTP an einer IP-Adresse – ohne TLS. Für den öffentlichen Betrieb wird eine Domain mit Let's-Encrypt-Zertifikat empfohlen (Umstellung = eine Zeile in `serverConfig.ts`). Das `app://`-Protokoll ist deshalb bewusst nicht als „secure“ registriert, damit HTTP-Anfragen nicht als Mixed Content blockiert werden.
* Desktop: `contextIsolation`, `sandbox`, kein Node im Renderer, minimale Preload-Brücke, Navigation gesperrt, Refresh-Token über `safeStorage` (Windows DPAPI) verschlüsselt.
* Geld später ausschließlich als `BIGINT`-Cent-Beträge; Buchungen mit `idempotencyKey` (eindeutig) gegen doppelte Transaktionen.
* Audit-Log für sicherheitsrelevante Aktionen.

## 5. Technologie-Entscheidungen

| Thema | Entscheidung | Begründung |
|---|---|---|
| Laufzeit | Node.js 22 LTS | Vorgabe, LTS bis 2027 |
| HTTP | Express 5 | Async-Fehlerbehandlung eingebaut, stabil |
| Echtzeit | Socket.IO 4 | Vorgabe; Räume je Welt, Reconnect |
| ORM | Prisma 7 + `@prisma/adapter-mariadb` | Vorgabe; Prisma 7 ohne Rust-Engine, typsicher, Migrationen |
| Validierung | Zod 4 in `shared` | identische Regeln in Client und Server |
| Frontend | React 19 + Vite 7, HashRouter | läuft unter `app://` in der EXE |
| Desktop | Electron 45 + electron-builder 26 | Vorgabe; NSIS-Installer + Portable |
| Prozess | systemd-Dienst | robust, ohne Zusatzsoftware, kompatibel mit CloudPanel |
| Auslieferung Client | ZIP im GitHub-Release | entlastet den kleinen VPS |

## 6. Verzeichnisstruktur

```
frontend/   React-Oberfläche (Web + Desktop)
backend/    API, Spielzeit, Prisma-Schema und Migrationen, Tests
shared/     gemeinsame Typen, Schemas, Konstanten, Spielzeitfunktionen
desktop/    Electron-Hülle, Installer-Konfiguration, Programmsymbol
docs/       Architektur, Datenmodell, Roadmap, Installation, Entwicklungsprotokoll
scripts/    install.sh, update.sh, Icon-Generator
tests/      Hinweise zu Test-Ebenen (Tests liegen modulnah in backend/tests)
.github/    CI- und Release-Pipelines
```

## 7. Skalierung und Betrieb

* Zielsystem: 3 GB RAM, 40 GB Speicher. Der Dienst läuft mit `--max-old-space-size=320`, `MemoryHigh=450M`, `MemoryMax=600M`; Datenbankverbindungen sind auf 4 begrenzt, das Journal auf 300 MB, Backups auf 7.
* Auf dem Server werden nur `shared` und `backend` installiert (rund 410 MB statt 800 MB `node_modules`).
* Datenwachstum begrenzt: Tageswerte als Monatssummen, Kontobewegungen älter als 400 Spieltage und alte Weltereignisse werden gelöscht.
* Ein Prozess genügt für mehrere hundert gleichzeitige Spieler. Die Spielzeit-Engine muss in **genau einem** Prozess laufen (`CLOCK_ENABLED=false` für weitere API-Instanzen). Für mehrere API-Instanzen wäre der Socket.IO-Redis-Adapter nachzurüsten.
* Der Dienst fährt bei `SIGTERM` kontrolliert herunter und sichert den Spielzeitstand.
