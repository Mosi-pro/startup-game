# Changelog

## [Unreleased]

### Geändert
- Neues, sachliches Produktdesign (hell, Inter-Schrift, eine Markenfarbe, keine Verläufe); neue Bildmarke, neues Programmsymbol und Startfenster
- Anmeldeseite im zweispaltigen Produkt-Layout
- Desktop-Client verbindet sich fest mit dem offiziellen Spielserver `http://62.83.118.174` – keine Serverauswahl mehr; automatischer Neuversuch bei Ausfall, Hinweis bei veralteter Version

### Neu
- Windows-Client wird auf dem Spielserver bereitgestellt (`/downloads`, `/api/downloads`, `scripts/fetch-client.sh`) und auf der Startseite angeboten
- `install.sh`: Nginx-Serverblock für die IP (mit Rückfrage und `nginx -t`), Bereitstellung der EXE; `update.sh` aktualisiert die Downloads

## [0.1.0] – Phase 1

### Neu
- Monorepo mit `frontend`, `backend`, `shared`, `desktop`, `docs`, `scripts`, `tests`
- Vollständiges Datenbankmodell (55 Tabellen), darunter Familien-, Eigen- und Investorenfinanzierung, Pitch-System, Dokumentenwerkstatt, Gründungsbibliothek und doppelte Buchführung
- Accounts mit rotierenden Sitzungen, Rollen, Sperren, Passwortänderung
- Spielwelten: öffentlich/privat, Karriere/Sandbox, Schwierigkeitsgrade, Einladungscodes
- Serverseitige Spielzeit mit transaktionaler Tagesverarbeitung und Nachholung nach Neustarts
- Echtzeit über Socket.IO (Spielzeit, Ereignisse, Online-Status)
- Admin-Panel (Übersicht, Benutzer, Welten, Audit-Log)
- Windows-Client (Electron) mit Serverauswahl, Verbindungstest und automatischer Anmeldung
- CI/CD mit GitHub Actions, `install.sh` und `update.sh` für Debian 13/CloudPanel
