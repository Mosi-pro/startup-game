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

## 2026-12-11 – Überarbeitung nach Feedback

1. **Design**: vom dunklen „Glow“-Look auf ein helles, sachliches Produktdesign umgestellt (weiße Flächen, feine Linien, Inter, Markenblau #1a56db, keine Verläufe/Leuchteffekte). Anmeldung als zweispaltiges Layout mit Produktbeschreibung. Neues Logo (drei aufsteigende Balken), neues Programmsymbol und Startfenster.
2. **Feste Serveradresse**: `http://62.83.118.174` in `desktop/src/serverConfig.ts`; Serverauswahl entfernt. Getestet: Client zeigt bei nicht erreichbarem Server die Offline-Seite mit automatischem Neuversuch; gegen einen Server über HTTP an einer Netzwerk-IP (nicht localhost) funktionieren Anmeldung und Echtzeit (kein Mixed-Content-Problem, da `app://` nicht als „secure“ registriert ist).
3. **Client-Verteilung über den eigenen Server**: Backend liefert freigegebene EXE-Dateien unter `/downloads` aus; `scripts/fetch-client.sh` holt sie aus dem GitHub-Release (mit Prüfsummen) oder aus einem lokalen Ordner. `install.sh` richtet zusätzlich einen Nginx-Block für die IP ein (nur nach Rückfrage, nur wenn noch keiner existiert, mit `nginx -t`-Absicherung).

## 2026-12-11 – Schlanker Spielserver und Wirtschaftskern

1. **Rollenverteilung neu**: Das Spiel läuft als EXE auf dem PC. Der Server (3 GB RAM, 40 GB Speicher) hält nur, was für das gemeinsame Spiel nötig ist, bleibt aber verbindlich für Geld und Fristen (Anti-Cheat). Weboberfläche und Client-Downloads wurden vom Server entfernt (`fetch-client.sh`, `/downloads` entfallen); die EXE wird als ZIP über GitHub-Releases verteilt.
2. **Ressourcen**: Installation nur der Workspaces `shared` und `backend` (≈ 410 statt 803 MB), systemd-Speicherlimits, 4 DB-Verbindungen, Journal-Grenze, 7 Backups, Monatsverdichtung der Statistik, Löschfristen für Kontobewegungen und Weltereignisse.
3. **Gemeinsame Formeln** in `shared/src/economy`: Einkommensteuer § 32a EStG 2025, Soli, KSt, GewSt mit Hebesätzen und § 35-Anrechnung, Umsatzsteuer, Kleinunternehmer, Fälligkeiten nach § 108 AO, Marktmodell für 30 Branchen in 20 Städten. Server (verbindlich) und PC (Prognose, BWA, Steuervorschau) nutzen dieselben Funktionen.
4. **Behörden und Finanzamt**: Gewerbeamt, Notar, Handelsregister, Transparenzregister, IHK, Fragebogen zur steuerlichen Erfassung; USt-Voranmeldungen, Jahreserklärungen, Bescheide, Vorauszahlungen, Schätzung, Verspätungs- und Säumniszuschläge, Zwangsgeld, Mahnung, Vollstreckung, Kontopfändung, SEPA-Lastschrift, Verrechnung von Guthaben. Regeln: [WIRTSCHAFT.md](WIRTSCHAFT.md).
5. **Oberfläche**: eigene Spieloberfläche mit Cockpit, Gründungsassistent, Betrieb & Preise, Bank, Finanzamt (ELSTER-ähnliche Übermittlung), Behörden, Posteingang, Auswertungen.
6. **Tests**: Unit-Test der Einkommensteuer; Integrationstest über mehr als ein Spieljahr (Gründung e. K., Voranmeldungen, Schätzung, Bescheid, Vorauszahlungen) und UG-Gründung mit Notar, HRB und Transparenzregister-Bußgeld. Eine Probewelt über 135 Spieltage zeigte zu viele Einzelbriefe bei Säumnis und Pfändung → zusammengefasst.
