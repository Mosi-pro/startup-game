# Windows-Desktop-Client

Der Desktop-Client ist eine Electron-Hülle um **dieselbe** React-Oberfläche wie die Web-Version. Er enthält keine eigene Spielmechanik. Alle Spielstände liegen auf dem Server.

## Funktionen

* Eigenes Startfenster (Splash), Programmname „STARTUP SIMULATOR“, eigenes Symbol
* Serverauswahl mit Verbindungstest (Antwortzeit, Datenbankstatus, Serverversion) und Liste zuletzt genutzter Server
* Versionsanzeige (Client, Desktop, Electron) und Protokoll-Versionsprüfung gegen den Server
* Fehleranzeige bei Serverausfall, automatischer Wiederaufbau der Echtzeitverbindung
* Automatische Anmeldung: das Refresh-Token wird mit `safeStorage` (Windows DPAPI, an das Windows-Benutzerkonto gebunden) verschlüsselt gespeichert, getrennt je Server. Ist keine Betriebssystem-Verschlüsselung verfügbar, wird es nur im Arbeitsspeicher gehalten.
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

### Standard-Server vorbelegen

`desktop/config/default-server.json`:

```json
{ "serverUrl": "https://spiel.example.de" }
```

In GitHub Actions wird die Datei automatisch aus der Repository-Variable `DEFAULT_SERVER_URL` befüllt (*Settings → Secrets and variables → Actions → Variables*). Alternativ beim Start: Umgebungsvariable `STARTUP_SIM_SERVER`.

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
npm run dev:desktop     # Electron lädt die Vite-Oberfläche (STARTUP_SIM_DEV_URL)
```

Lokale Einstellungen des Clients: `%APPDATA%\STARTUP SIMULATOR\config.json` (Serveradresse, Fensterposition) und `secure.json` (verschlüsseltes Token).
