# Windows-Desktop-Client

Der Desktop-Client ist eine Electron-Hülle um **dieselbe** React-Oberfläche wie die Web-Version. Er enthält keine eigene Spielmechanik. Alle Spielstände liegen auf dem Server.

## Funktionen

* Eigenes Startfenster (Splash), Programmname „STARTUP SIMULATOR“, eigenes Symbol
* **Feste Serveradresse `http://62.83.118.174`** (`desktop/src/serverConfig.ts`) – Spieler müssen nichts einstellen; beim Start wird automatisch verbunden
* Verbindungstest beim Start, Versionsprüfung gegen den Server (veraltete Clients werden zum Download der neuen Version aufgefordert)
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

Der Build ist für **Windows** gedacht (lokal oder GitHub Actions `windows-latest`). Unter Linux lässt sich die portable EXE bauen; der Setup-Installer benötigt dort Wine (32 Bit).

### Serveradresse ändern

Die Adresse steht an genau einer Stelle: `desktop/src/serverConfig.ts` (`OFFICIAL_SERVER_URL`). Nach einer Änderung ein neues Release erstellen. Nur für Entwicklung/Tests kann sie per Umgebungsvariable `STARTUP_SIM_SERVER` überschrieben werden.

### Verteilung an Spieler

Die EXE wird auf dem Spielserver bereitgestellt (`scripts/fetch-client.sh`, siehe [INSTALLATION.md](INSTALLATION.md)). Spieler laden sie unter http://62.83.118.174 herunter.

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
