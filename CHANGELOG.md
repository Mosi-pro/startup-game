# Changelog

## [Unreleased]

### Geändert
- Betriebshaftpflicht ist jetzt ein echter Versicherungsvertrag mit risikoabhängigem Beitrag statt einer festen Monatspauschale
- Behoben: Offline-Server startete nach einem Import-Zyklus im Bündel nicht; neuer Test verhindert Zyklen zwischen den Wirtschaftsmodulen
- Neues, sachliches Produktdesign (hell, Inter-Schrift, eine Markenfarbe, keine Verläufe); neue Bildmarke, neues Programmsymbol und Startfenster
- Anmeldeseite im zweispaltigen Produkt-Layout
- Desktop-Client verbindet sich fest mit dem offiziellen Spielserver `http://62.83.118.174` – keine Serverauswahl mehr; automatischer Neuversuch bei Ausfall, Hinweis bei veralteter Version

- Spielserver ist schlank: keine Weboberfläche und keine Downloads mehr; Installation nur der Server-Pakete, Speicherlimits im systemd-Dienst, 4 DB-Verbindungen, Journal-Grenze, 7 Backups
- Windows-Client wird als `STARTUP-SIMULATOR-Windows.zip` im GitHub-Release verteilt

### Neu
- **Betriebsereignisse mit Entscheidungen** (ca. alle 7–8 Wochen, höchstens eins offen, Ankündigung per Brief, Frist mit Standardreaktion): Wasserschaden, Betriebsprüfung durch das Finanzamt (Mehrsteuern mit Zinsen nach § 233a AO), Hackerangriff (Forensik, Lösegeld oder selbst neu aufsetzen; DSGVO-Bußgeld), insolventer Geschäftskunde (USt-Berichtigung nach § 17 UStG, Quote, Eigentumsvorbehalt), insolventer Lieferant (Vorkasse verloren, Liefersperre, Expressbestellung), Lebensmittelkontrolle, Haftpflichtforderung (Regulierung oder Prozess), Presseanfrage
- **Versicherungen**: Betriebshaftpflicht (automatisch), Inhaltsversicherung mit Versicherungssumme und Unterversicherung (Proportionalregel), Cyberversicherung, Firmenrechtsschutz mit Wartezeit; Selbstbehalt wählbar, Beitrag inkl. 19 % Versicherungsteuer, Schadenfreiheit/-belastung, Kündigung zum Monatsende, Kündigung durch den Versicherer bei Beitragsrückstand
- **Saison & Konjunktur**: Nachfrage schwankt je Branche über das Jahr (z. B. Tourismus im Sommer, Einzelhandel und Mode im Dezember) und mit einem welteigenen Konjunkturzyklus (Aufschwung, Hochkonjunktur, Abschwung, Rezession, Erholung); Anzeige auf der neuen Seite
- **Steuerberater**: drei Kanzleien (Gründlichkeit/Preis), Pakete „Laufende Buchhaltung“ und „Rundum-Mandat“; übermittelt fällige Erklärungen automatisch, Pauschalhonorar nach Umsatz und Mitarbeitern, Prüfungsbegleitung, Kündigung zum Quartalsende
- Neue Seite **Risiken & Versicherungen** mit Ereignissen, Versicherungsangeboten (Beitragsvorschau auf dem PC) und Steuerberater; Cockpit-Aufgabe und Zähler im Menü bei offenen Entscheidungen
- **Finanzierung – Bankkredit**: Hausbank-Darlehen, KfW-Gründerkredit StartGeld (80 % Haftungsfreistellung, tilgungsfreies Jahr) und Darlehen mit Ausfallbürgschaft der Bürgschaftsbank. Antrag mit Verwendungszweck, Businessplan, verpfändetem Festgeld und Gesellschafterbürgschaft; Vorab-Einschätzung auf dem PC; Kreditgespräch mit drei Fragen (geschönte Zahlen fallen auf); Rating, risikoabhängiger Zins, Angebot mit Frist, Tilgungsplan mit Annuität. Raten am Monatsersten, Rücklastschrift, Kündigung bei zwei Raten Rückstand, Verwertung der Sicherheiten, persönliche Haftung, SCHUFA-Eintrag; Sondertilgung mit Vorfälligkeitsentschädigung
- **Fördermittel**: Gründungszuschuss (Arbeitsagentur, IHK-Tragfähigkeit, 6 Monate aufs Privatkonto), Digitalbonus des Landes (50 % bis 10.000 €, Ausschluss bei vorzeitigem Maßnahmebeginn, Zweckbindung) und BAFA-Beratungsförderung (Beratungsbericht mit konkreten Hinweisen); Bewilligung, Umsetzungsfrist, Verwendungsnachweis, Auszahlung, Widerruf und Rückforderung
- **Zahlungsunfähigkeit & Insolvenz**: Liquiditätsstatus (10-%-Regel), Warnung und dreiwöchige Antragspflicht für UG/GmbH, Gläubigerantrag nach 60 Tagen, vorläufige Insolvenzverwaltung mit Vollstreckungsverbot, Gutachten (Masse, Kosten, Quote), Abweisung mangels Masse, Eröffnung, Insolvenzplan mit Eigenbeitrag und Gläubigerabstimmung oder Abwicklung; persönliche Haftung des Einzelkaufmanns, Haftung und Strafbefehl bei Insolvenzverschleppung; Neugründung danach möglich
- **Einkauf & Lager** (13 Warenbranchen): vier Lieferanten je Branche (Großhändler, Hersteller, Importeur mit Vorkasse, regionaler Händler) mit Preis, Mindestmenge, Mengenrabatt, Lieferzeit, Zahlungsziel, Zuverlässigkeit und Warenqualität; Bestellungen mit Lieferverzug und Teillieferung, Eingangsrechnung mit Vorsteuer, Lastschrift bei Fälligkeit, Mahnstufen mit Gebühren und Liefersperre; Storno; automatische Nachbestellung mit Meldebestand; Verderb (Gastronomie, Lebensmittel), Inventur zum Jahreswechsel mit Schwund. Verkäufe im Laden, Onlineshop und an Geschäftskunden sind durch den Bestand begrenzt, der Wareneinsatz wird zum Durchschnittspreis gebucht
- **Auto-Bremse im Zeitraffer**: Bei wichtigen Ereignissen (Mahnung, Aufforderung, Warnung, neue Kundenanfrage, neue Bewerbung) springt der Zeitraffer auf x1 und eine Meldung erscheint; in der Zeitleiste abschaltbar
- **Team & Personal**: Stellenanzeigen (Arbeitsagentur kostenlos, Jobportal 495 €, Personalberatung 20 % Jahresgehalt), Bewerbungen mit Lebenslauf und unscharfer Leistungseinschätzung, Vorstellungsgespräche (Fachaufgabe, Motivation, Gehalt, Probetag), Vertragsangebot mit Netto-/Arbeitgeberkosten-Rechner, Gegenforderungen, Kündigungsfristen und Probezeit. Rollen: Fachkraft, Vertrieb, Marketing, Web-Entwicklung, Kundenservice, Verwaltung – jede wirkt anders aufs Geschäft. Vollzeit, Teilzeit, Minijob (556 €)
- **Lohnabrechnung** jeden Monat: Nettolöhne, Sozialversicherung an die Krankenkassen, Minijob-Zentrale, Berufsgenossenschaft, Lohnsteuer-Anmeldung beim Finanzamt; Betriebsnummer (Arbeitsagentur) und BG-Anmeldung als Behördenvorgänge; Krankheit, Stimmung, Eigenkündigungen
- **Website & Onlineshop**: Baukasten mit sechs Vorlagen, Farben, Schrift, Texten, Bereichen und Live-Vorschau im Browserfenster; Domain registrieren, Hosting-Paket wählen, veröffentlichen. Qualitätswert mit Tipps (Design, Inhalt, Technik, SEO mit Google-Vorschau, Vertrauen). Shop mit Zahlungsarten (Gebühren), Versandkosten, Retouren; Abmahnung bei fehlendem Impressum/Datenschutz/Widerrufsbelehrung
- **Standort & Bau**: Gewerbeflächen mieten (Kaution, Makler, Lage, Arbeitsplätze), Umzug und Kündigung; Angebote von bis zu fünf Handwerksbetrieben für Renovierung, Umbau, Erweiterungsbau oder Ausstattung einholen, vergleichen (Preis, Sterne, Bauzeit, Zahlungsplan, Gewährleistung), Nachlass verhandeln, beauftragen. Bauantrag beim Bauamt (mit Nachforderung/Ablehnung), Bauzeit mit Verzögerungen, Abschlagsrechnungen, Bauabnahme mit Mängeln (Nachbesserung, Minderung, fiktive Abnahme), Abschreibung
- Cockpit zeigt neue Bewerbungen, Bauprojekte und fehlende Website als Aufgaben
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
