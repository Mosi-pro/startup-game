# Entwicklungsprotokoll

## 2026-12-11 – Phase 1

1. **Umgebungsprüfung**: Repository leer; Container mit Node 22.23. MySQL lokal nachinstalliert (8.0) für Integrationstests; CI nutzt 8.4. Der Ziel-VPS war aus der Entwicklungsumgebung nicht erreichbar, daher keine Änderungen am Server – alle Prüfungen laufen in `install.sh` auf dem VPS.
2. **Architekturentscheidung**: modularer Monolith (Express 5 + Socket.IO), Prisma 7 mit MariaDB/MySQL-Treiberadapter, gemeinsames `shared`-Paket, eine React-Oberfläche für Web und Electron. Begründung in `ARCHITEKTUR.md`.
3. **Datenmodell**: 55 Tabellen in einer Migration (`init`), inkl. aller in der Spezifikation geforderten Tabellen der späteren Phasen, damit Beziehungen (Welt ↔ Benutzer ↔ Unternehmen) von Anfang an stimmen. Geld als BIGINT-Cent, Anteile in Basispunkten.
4. **Spielzeit**: Tick-Engine mit optimistischer Sperre; Tageswechsel inkl. aller Tages-Handler in einer Transaktion; Nachholen verpasster Tage nach Neustart (begrenzt). Durch Test abgesichert (65 s Ausfall → exakt 3 Spieltage, Monatsereignis genau einmal, kein Doppel-Nachholen).
5. **Accounts & Welten**: rotierende Refresh-Tokens (nur Hash gespeichert), DB-Prüfung jeder Anfrage für sofort wirksame Sperren; atomare Einlösung von Einladungscodes per bedingtem SQL-Update.
6. **Clients**: Web-Client und Electron-Client gegen den laufenden Server per Playwright geprüft (Registrierung, Welt erstellen, Live-Spielzeit, Serverauswahl, Verbindungstest; keine Konsolenfehler).
7. **Windows-Build**: Portable EXE im Linux-Container erfolgreich gebaut (PE32+, x64). Setup-EXE scheiterte dort nur an der Wine-Ausführung des NSIS-Uninstaller-Schritts → verbindlicher Build in GitHub Actions auf `windows-latest`.
8. **Deployment**: `install.sh` (13 Schritte) und `update.sh` (Backup, Migrationen, Healthcheck, Rollback) – shellcheck-sauber; überschreiben keine bestehende Konfiguration ohne Rückfrage.
9. **Skripttests im Container** (Ubuntu ohne systemd, `systemctl` durch Test-Stub ersetzt): `install.sh --yes` lief die Schritte 1–11 fehlerfrei durch (Klonen, `npm ci`, `.env`, DB-Check, Migrationen, Seed, Builds); eine zweite Installation in denselben Ordner wird korrekt verweigert. `update.sh` mit neuem Upstream-Commit: Backup (mysqldump), Fast-Forward, Migrationsprüfung, Build, Neustart, Healthcheck – erfolgreich; „bereits aktuell“ und `--rollback` geprüft. Dabei gefundene und behobene Fehler: dotenv-17-Hinweis auf stdout störte das Auslesen der DB-Zugangsdaten; ein Update ohne Änderung überschrieb den Rollback-Punkt.
10. **GitHub Actions**: Erster CI-Lauf grün – Linux-Job (MySQL 8.4, Migrationen, 13 Tests, Build, Shellcheck) und Windows-Job (`STARTUP-SIMULATOR-Setup.exe` + `STARTUP-SIMULATOR-Portable.exe` als Artefakt).
