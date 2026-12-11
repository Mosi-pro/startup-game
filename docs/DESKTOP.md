# Windows-Desktop-Client

Der Desktop-Client ist das eigentliche Spiel: die komplette Oberfläche läuft lokal in Electron, im Offline-Modus zusätzlich der komplette Spielserver. Online liegen verbindliche Spielstände (Konten, Firmen, Steuerkonto) auf dem Spielserver; alle rechenintensiven Ansichten – Marktprognose, Preis-Szenarien, BWA, Steuervorschau – rechnet der PC mit denselben Formeln wie der Server (`shared/src/economy`).

## Spielmodi

| Modus | Was läuft wo | Spielstand |
|---|---|---|
| **Offline** (Einzelspieler) | Der mitgelieferte Spielserver startet als Hilfsprozess der App auf `127.0.0.1` (zufälliger Port). Keine Internetverbindung, kein Konto – Anmeldung automatisch. Die Spielzeit läuft nur, solange das Spiel geöffnet ist. | `%APPDATA%\STARTUP SIMULATOR\offline\spielstand.db` (SQLite) |
| **Online** (Multiplayer) | Offizieller Spielserver `http://62.83.118.174` | auf dem Server (MySQL/MariaDB) |

Die Wahl erscheint beim ersten Start und lässt sich über „Modus“ (unten links) jederzeit ändern. Ist der Online-Server nicht erreichbar, bietet die App direkt „Offline spielen“ an.

Technik des Offline-Modus: Derselbe Servercode wie online wird beim Build mit esbuild zu `local-server/server.mjs` gebündelt und neben `app.asar` entpackt ausgeliefert. Als Datenbank dient das in Electron eingebaute `node:sqlite` über einen Prisma-Treiberadapter (`backend/vendor/sqlite-adapter`) – ohne native Module. Spielstände werden beim Start automatisch auf die neueste Version migriert (`prisma/sqlite/migrations`).

## Funktionen

* Eigenes Startfenster (Splash), Programmname „STARTUP SIMULATOR“, eigenes Symbol
* **Feste Serveradresse `http://62.83.118.174`** (`desktop/src/serverConfig.ts`) – Spieler müssen nichts einstellen; beim Start wird automatisch verbunden
* Verbindungstest beim Start, Versionsprüfung gegen den Server (veraltete Clients werden aufgefordert, die neue Version aus dem Release zu laden)
* Fehleranzeige bei Serverausfall mit automatischem Neuversuch alle 15 Sekunden
* Automatische Anmeldung: das Refresh-Token wird mit `safeStorage` (Windows DPAPI, an das Windows-Benutzerkonto gebunden) verschlüsselt gespeichert. Ist keine Betriebssystem-Verschlüsselung verfügbar, wird es nur im Arbeitsspeicher gehalten.
* Sicherheit: `contextIsolation`, `sandbox`, kein Node.js im Renderer, Navigation auf die App beschränkt, externe Links im Standardbrowser

## Build

```bash
npm ci
npm run build:windows
```

Ergebnis in `release/`:

| Datei | Beschreibung |
|---|---|
| `STARTUP-SIMULATOR-Setup.exe` | x64-Installer (NSIS), Installationsordner wählbar, Desktop- und Startmenü-Verknüpfung |
| `STARTUP-SIMULATOR-Portable.exe` | portable Version ohne Installation |
| `win-unpacked/` | entpackte Anwendung (zum Testen) |
| `STARTUP-SIMULATOR-Windows.zip` | beide EXE-Dateien als ZIP (wird in GitHub Actions erzeugt) |

Der Build ist für **Windows** gedacht (lokal oder GitHub Actions `windows-latest`). Unter Linux lässt sich die portable EXE bauen; der Setup-Installer benötigt dort Wine (32 Bit).

### Serveradresse ändern

Die Adresse steht an genau einer Stelle: `desktop/src/serverConfig.ts` (`OFFICIAL_SERVER_URL`). Nach einer Änderung ein neues Release erstellen. Nur für Entwicklung/Tests kann sie per Umgebungsvariable `STARTUP_SIM_SERVER` überschrieben werden.

### Verteilung an Spieler

Jedes Release (Tag `v*`) enthält `STARTUP-SIMULATOR-Windows.zip` mit Setup- und portabler EXE. Spieler laden das ZIP herunter, entpacken es und starten das Spiel. Der Spielserver selbst liefert bewusst keine Dateien aus, um Speicher und Bandbreite zu sparen.

### Code-Signing (optional)

Ohne Zertifikat wird unsigniert gebaut (Windows SmartScreen zeigt dann beim ersten Start eine Warnung). Mit Zertifikat:

* lokal: `CSC_LINK=<pfad-oder-base64.pfx>` und `CSC_KEY_PASSWORD=…` setzen
* GitHub: Secrets `WIN_CSC_LINK` (Base64 der .pfx) und `WIN_CSC_KEY_PASSWORD`

### Programmsymbol neu erzeugen

```bash
python3 scripts/assets/generate-icons.py   # benötigt Pillow
```

## Entwicklung

```bash
npm run dev:backend     # API auf :3100
npm run dev:frontend    # Vite auf :5173
STARTUP_SIM_SERVER=http://127.0.0.1:3100 npm run dev:desktop   # Electron gegen lokalen Server
```

Lokale Einstellungen des Clients: `%APPDATA%\STARTUP SIMULATOR\config.json` (Fensterposition) und `secure.json` (verschlüsseltes Token).
