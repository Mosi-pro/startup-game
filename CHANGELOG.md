# Changelog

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
