# Changelog

## [Unreleased]

### Geändert
- Neues, sachliches Produktdesign (hell, Inter-Schrift, eine Markenfarbe, keine Verläufe); neue Bildmarke, neues Programmsymbol und Startfenster
- Anmeldeseite im zweispaltigen Produkt-Layout
- Desktop-Client verbindet sich fest mit dem offiziellen Spielserver `http://62.83.118.174` – keine Serverauswahl mehr; automatischer Neuversuch bei Ausfall, Hinweis bei veralteter Version

- Spielserver ist schlank: keine Weboberfläche und keine Downloads mehr; Installation nur der Server-Pakete, Speicherlimits im systemd-Dienst, 4 DB-Verbindungen, Journal-Grenze, 7 Backups
- Windows-Client wird als `STARTUP-SIMULATOR-Windows.zip` im GitHub-Release verteilt

### Neu
- **Kundenverhandlungen**: Geschäftskunden (Konzern, Mittelstand, Behörde, Startup, Eilkunde, Händler) schicken Anfragen; Preis, Zahlungsziel und Lieferzeit werden verhandelt (Gegenangebote, Stimmung, Geduld, Abbruch). Bonitätsauskunft (29,75 €), Lieferung aus der eigenen Kapazität, Rechnung mit USt bei Fertigstellung, Vertragsstrafe bei Verspätung, Zahlungsverzug, Mahnung und Forderungsausfall mit USt-Korrektur (§ 17 UStG)
- **TV-Pitch „Kapitalrunde“** (fiktive Gründershow auf „Kanal 8“ mit fünf erfundenen Investoren): Bewerbung und Casting, Vorbereitung (Kapitalbedarf, Anteil, Bewertung), Studio-Pitch mit Fragen (ehrlich, übertreiben, ausweichen), Angebote, Gegenangebot, Due Diligence, Kapitalerhöhung beim Notar; nur UG/GmbH
- **TV-Effekt**: Nach der Ausstrahlung steigt die Nachfrage für vier Wochen, Investoren bringen dauerhafte Vorteile
- Sicherere Offline-Migrationen: Fremdschlüssel-Prüfung nach jeder SQLite-Migration, Spalten werden ergänzt statt Tabellen neu angelegt
- **Zeitraffer**: Spielzeit während des Spielens anhalten oder vorspulen (x1, x50, x100, x360) über die Leiste neben der Spieluhr; nur Besitzer und Welt-Admins, Mitspieler sehen den aktiven Faktor; Änderungen erscheinen im Welt-Ereignisprotokoll
- **Offline-Modus**: Die EXE ist ohne Server spielbar. Moduswahl beim Start (Offline/Online, jederzeit wechselbar), mitgelieferter Spielserver mit SQLite-Spielstand auf dem PC, automatische Anmeldung, Spielzeit pausiert bei geschlossenem Spiel; CI testet zusätzlich gegen SQLite
- Wirtschaftskern: Gründung als e. K., UG oder GmbH mit Gewerbeamt, Notar, Handelsregister, Transparenzregister, IHK und Fragebogen zur steuerlichen Erfassung
- Geschäfts- und Privatkonto mit Kontoauszug, Einlage/Entnahme, Dispozinsen, Lebenshaltung und Krankenversicherung
- Tägliches Geschäft in 30 Branchen und 20 Städten (Preis, Marketing, Ruf, Kapazität, Wettbewerb)
- Finanzamt: USt-Voranmeldung, Jahreserklärungen (USt, GewSt, ESt/KSt), Bescheide, Vorauszahlungen, Schätzung, Zuschläge, Zwangsgeld, Mahnung, Vollstreckung, Kontopfändung, SEPA-Lastschrift
- Posteingang mit Briefen aller Behörden
- Prognosen, Preis-Szenarien, BWA und Steuervorschau werden auf dem PC berechnet
- `install.sh`: richtet die Datenbank selbst ein (installiert bei Bedarf MariaDB, legt Datenbank und Benutzer an), setzt abgebrochene Installationen fort
- `install.sh`: Nginx-Serverblock für die IP (mit Rückfrage und `nginx -t`), journald-Grenze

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
