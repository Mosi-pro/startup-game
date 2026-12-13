# Entwicklungs-Roadmap

Jede Phase endet mit einem lauffähigen, getesteten Stand (CI grün, Windows-Build erzeugt).

| Phase | Inhalt | Status |
|---|---|---|
| **1** | Projektarchitektur, GitHub, Datenbank, Accounts, Spielwelten | ✅ **abgeschlossen (v0.1.0)** |
| 2 | Weltkarte, Städte, Regionen, Unternehmensstandorte | geplant |
| 3 | Unternehmensgründung, Familienfinanzierung, Eigenfinanzierung, Spielkapital | 🟡 Gründung, Behörden, Bank und Finanzamt fertig; Familie/Investoren offen |
| 4 | Businessplan, Dokumentenwerkstatt, Pitch-System | geplant |
| 5 | Investoren, Jury, Verhandlungen, Finanzierungsverträge | geplant |
| 6 | Wirtschaft, Produkte, Produktion, Personal, Immobilien | geplant |
| 7 | Designstudio, Logo-Editor, Marketing, Vertrieb | geplant |
| 8 | Multiplayer-Ausbau: gemeinsame Gründungen, Handel zwischen Spielern | geplant |
| 9 | 30 Branchen voll ausgestaltet, NPC-Unternehmen, dynamische Wirtschaft | 🟡 Marktmodell für alle 30 Branchen vorhanden |
| 10 | Desktop-EXE-Feinschliff, Auto-Update, automatisches VPS-Deployment | Grundlage steht bereits |
| 11 | Sicherheit, Performance, Lasttests, Release 1.0 | laufend |

## Phase 1 – Lieferumfang (erledigt)

- [x] Monorepo (`frontend`, `backend`, `shared`, `desktop`, `docs`, `scripts`, `tests`) mit npm-Workspaces
- [x] Vollständiges Datenbankmodell (55 Tabellen) inkl. aller Tabellen für Familien-, Eigen- und Investorenfinanzierung, Pitch, Dokumente und Gründungsbibliothek; erste Migration getestet
- [x] Accounts: Registrierung, Login (E-Mail oder Benutzername), rotierende Sitzungen, Passwortänderung, Sitzungsübersicht
- [x] Rollen (Spieler, Moderator, Admin), Sperren mit sofortiger Wirkung
- [x] Spielwelten: öffentlich/privat, Karriere/Sandbox, 4 Schwierigkeitsgrade, 4 Geschwindigkeiten, Zeitraffer (x1–x360) und Pause im Spiel, Spielerlimit
- [x] Beitritt (öffentlich direkt, privat per Einladungscode mit Nutzungs- und Zeitlimit), Verlassen, Entfernen, Welt-Admins
- [x] Serverseitige Spielzeit mit Neustart-Nachholung, Pause/Fortsetzen/Archivieren, Ereignisprotokoll
- [x] Echtzeit über Socket.IO: Spielzeit, Ereignisse, Online-Status
- [x] Admin-Panel: Serverübersicht, Benutzerverwaltung, Weltenverwaltung, Audit-Log
- [x] Web-Client und Electron-Desktop-Client mit fester Serveradresse, Verbindungstest, Versionsprüfung, Fehleranzeige, automatischer Anmeldung
- [x] Windows-Installer (`STARTUP-SIMULATOR-Setup.exe`) und portable Version über electron-builder
- [x] GitHub Actions: CI (MySQL 8.4, Tests, Typprüfung, Build, Windows-EXE) und Release-Pipeline
- [x] `scripts/install.sh` und `scripts/update.sh` für Debian 13 / CloudPanel
- [x] 30 Branchen als Stammdaten

## Wirtschaftskern (vorgezogen, erledigt)

- [x] Gründung e. K./UG/GmbH mit Gewerbeamt, Notar, Handelsregister, Transparenzregister, IHK, Fragebogen
- [x] Geschäfts- und Privatkonto, Einlage/Entnahme, Dispo, Lebenshaltung, Krankenversicherung
- [x] Tagesgeschäft für 30 Branchen in 20 Städten
- [x] Finanzamt komplett: Voranmeldungen, Jahreserklärungen, Bescheide, Vorauszahlungen, Schätzung, Zuschläge, Vollstreckung
- [x] Prognosen und Auswertungen auf dem PC
- [x] Kundenverhandlungen mit Aufträgen, Rechnungen und Forderungsausfall
- [x] TV-Pitch „Kapitalrunde“ mit Investoren, Due Diligence und Kapitalerhöhung
- [x] Team & Personal: Stellenanzeigen, Bewerbungsgespräche, Einstellung, Lohnabrechnung, Betriebsnummer, Berufsgenossenschaft, Kündigung
- [x] Website-Baukasten mit Live-Vorschau, Domain, Hosting, Onlineshop und Abmahnrisiko
- [x] Gewerbeflächen mieten, Handwerkerangebote für Renovierung/Umbau/Erweiterung/Ausstattung, Bauantrag, Bauabnahme
- [x] Einkauf & Lager: Lieferantenvergleich, Bestellungen, Lieferverzug, Eingangsrechnungen, Mahnungen, Nachbestellautomatik, Verderb, Inventur
- [x] Auto-Bremse: Zeitraffer hält bei wichtigen Ereignissen an
- [x] Bankkredit mit Kreditgespräch (Hausbank, KfW, Bürgschaftsbank), Tilgung, Kündigung, SCHUFA
- [x] Fördermittel: Gründungszuschuss, Digitalbonus, Beratungsförderung mit Verwendungsnachweis und Rückforderung
- [x] Zahlungsunfähigkeit, Insolvenzantragspflicht, Insolvenzverfahren mit Plan oder Abwicklung
- [x] Betriebsereignisse mit Entscheidungen, Versicherungen mit Unterversicherung, Saison und Konjunktur, Steuerberater-Mandat

Als Nächstes: Mitarbeiter und Lohnabrechnung (Sozialversicherung, Lohnsteuer), Geschäftsführergehalt und Gewinnausschüttung, Buchung in die doppelte Buchführung, Familie und Investoren. Offen aus der Ideenliste: Marketingkampagnen, Bewertungen, Konkurrenz und B2B zwischen Spielern (Paket D); Filialen, Produktentwicklung, Exit, Ranglisten und Abschlussbericht (Paket E).

## Phase 2 – Weltkarte & Standorte

1. Seed: Regionen (16 Bundesländer + DACH-Erweiterung vorbereitet) und ≥ 60 Städte mit Koordinaten, Einwohnern, Kaufkraft-, Miet- und Lohnindex.
2. `world_city_states` beim Anlegen einer Welt initialisieren; Konjunktur-Tages-Handler.
3. Interaktive Karte (SVG-basiert, offline-fähig – keine externen Kachelserver nötig, damit die EXE ohne Zusatzfreigaben läuft).
4. Immobilienmarkt: generierte Objekte je Stadt (`world_properties`), Suche/Filter, Anmieten (Mietvertrag ab Phase 3 mit Buchung).
5. Tests: Seed-Konsistenz, Weltisolation der Immobilien.

## Phase 3 – Gründung & Gründungsfinanzierung

1. Gründungsassistent: Idee (Bibliothek oder eigene), Branche, Rechtsform, Standort, Gründungsweg (Familie / Eigenfinanzierung / Investoren).
2. Doppelte Buchführung: Kontenrahmen je Unternehmen und Gründer, `postJournalEntry()` mit Soll = Haben-Prüfung und Idempotenz.
3. Familie: Profil und Budget abhängig von Schwierigkeitsgrad (Zufall mit Welt-Seed), Angebotsarten, Nachverhandlung mit Begründung, Rückzahlungen als Tages-Handler.
4. Eigenfinanzierung: Ersparnisse, Nebenjobs (monatliches Einkommen), Freelance-Marktplatz, Vorverkäufe/Anzahlungen, Lebenshaltungskosten.
5. Liquiditätsprüfung und Insolvenzlogik (Grundstufe).

## Qualitätsregeln (gelten für alle Phasen)

Keine Platzhalter-Buttons, keine Frontend-Geldsimulation, keine hartcodierten Ergebnisse, keine ungetesteten Migrationen, keine Abschlüsse ohne Buchung, Adminfunktionen nur serverseitig geschützt.
