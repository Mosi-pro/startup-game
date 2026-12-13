# Wirtschaft, Bank und Behörden – Spielregeln

Alle Beträge in Euro, intern als Cent (`BIGINT`). Die Regeln sind als reine Funktionen in
`shared/src/economy/` umgesetzt. Der **Server** wendet sie verbindlich an (Tagesverarbeitung,
Anti-Cheat). Der **Client auf dem PC** nutzt dieselben Funktionen für Prognosen, Szenarien,
BWA und Steuervorschau, damit der Spielserver nicht zusätzlich belastet wird.

## Aufgabenteilung Server ↔ PC

| Läuft auf dem Spielserver (verbindlich) | Läuft auf dem PC des Spielers |
|---|---|
| Spielzeit, Tagesabschluss je Welt | Marktpotenzial im Gründungsassistenten |
| Verkäufe des Tages (deterministischer Zufall je Welt/Firma/Tag) | Preis-Szenarien und Auslastungsprognose |
| Kontobewegungen, Steuerkonto, Mahnwesen | BWA, Monatsvergleich, Diagramme |
| Behördenvorgänge und Fristen | Steuervorschau (ESt/KSt, GewSt, USt) |
| Bescheide, Vorauszahlungen, Pfändung | Vorschau einer Erklärung vor dem Absenden |

Speicher: Tageswerte werden zu Monatswerten (`company_month_stats`) verdichtet; je Firma und
Tag entstehen höchstens zwei Kontobuchungen. Kontobewegungen älter als 400 Spieltage und
Weltereignisse über `WORLD_EVENT_RETENTION` werden automatisch gelöscht.

## Startkapital (Privatkonto)

| Schwierigkeit | Ersparnisse |
|---|---|
| Leicht | 60.000 € |
| Normal | 25.000 € |
| Realistisch | 18.000 € |
| Schwer | 12.000 € |

Lebenshaltung 1.100 €/Monat; Krankenversicherung freiwillig gesetzlich (Mindest- bzw.
gewinnabhängige Bemessung nach dem Einkommensteuerbescheid). Dispo privat 12 %, geschäftlich 13 % p. a.

## Gründung

| Rechtsform | Ablauf | Kosten |
|---|---|---|
| Einzelunternehmen (e. K.) | Gewerbeanmeldung → Fragebogen zur steuerlichen Erfassung → IHK | Gewerbeanmeldung je Stadt (20–45 €) |
| UG (haftungsbeschränkt) | Notar → Einzahlung Stammkapital → Handelsregister (HRB) → Transparenzregister → Gewerbe → Fragebogen → IHK | Notar 380 €, Register 150 € |
| GmbH | wie UG, Stammkapital ≥ 25.000 € | Notar 1.050 €, Register 150 € |

Behörden bearbeiten Vorgänge mit realistischer Dauer. Ohne Steuernummer keine Umsatzsteuer-
Voranmeldung. Versäumte Transparenzregister-Meldung: Bußgeld 500 €. IHK-Beitrag mit
Existenzgründer-Befreiung für Einzelunternehmen unter der Gewinngrenze.

## Steuern (Rechtsstand 2025)

* **Einkommensteuer** nach § 32a EStG (Grundtabelle), Solidaritätszuschlag mit Freigrenze
* **Körperschaftsteuer** 15 % + Soli für UG/GmbH
* **Gewerbesteuer**: Messzahl 3,5 %, Hebesatz der Stadt (z. B. Hamburg 470 %, München 490 %),
  Freibetrag 24.500 € für Personenunternehmen, Anrechnung nach § 35 EStG
* **Umsatzsteuer**: 19 % / 7 % / steuerfrei je Branche; Kleinunternehmerregelung (25.000 € Vorjahr,
  100.000 € laufendes Jahr – bei Überschreiten sofort regelbesteuert); Voranmeldung monatlich
  (> 9.000 € Zahllast) oder vierteljährlich (> 2.000 €), im Gründungsjahr monatlich
* **Fristen**: USt-VA am 10. des Folgemonats, Jahreserklärungen bis 31.07. des Folgejahres;
  Wochenende verschiebt nach § 108 AO
* **Vorauszahlungen**: ESt/KSt 10.03./10.06./10.09./10.12., GewSt 15.02./15.05./15.08./15.11.,
  festgesetzt mit jedem Bescheid
* **Verlustvortrag** für ESt/KSt und Gewerbesteuer

## Verspätung und Vollstreckung

| Ereignis | Folge |
|---|---|
| Erklärung nicht abgegeben | Erinnerung, danach **Schätzung** (§ 162 AO) mit Aufschlag; Erklärung kann nachgereicht werden |
| Verspätete Abgabe | Verspätungszuschlag |
| Jahreserklärung fehlt weiter | Zwangsgeld 250 € |
| Zahlung überfällig | Säumniszuschlag 1 % je angefangenem Monat (auf 50 € abgerundet), Mahnung nach 7 Tagen |
| 35 Tage überfällig | Vollstreckungsankündigung |
| 50 Tage überfällig | **Kontopfändung** (monatlich wiederholt, Gebühr nur bei Erfolg) |
| Lastschrift ohne Deckung | Rücklastschrift, Bankgebühr 3 € |

Guthaben werden mit offenen Forderungen verrechnet (§ 226 AO). Mit SEPA-Lastschriftmandat
zieht das Finanzamt am Fälligkeitstag automatisch ein.

## Kundenverhandlungen

Geschäftskunden senden Anfragen (max. 3 offen) mit Menge und Wunschtermin. Jeder Kundentyp hat
ein verdecktes Budget, Eröffnungsangebot, Zugeständnisbereitschaft und Geduld. Längere Zahlungsziele
und schnellere Lieferung erhöhen das Budget. Zu hohe Forderungen verschlechtern die Stimmung oder
führen zum Abbruch. Eine Bonitätsauskunft (25 € + USt) zeigt die Bonität A–D.

Aufträge belegen die eigene Kapazität vorrangig. Bei Fertigstellung wird die Rechnung mit USt
gestellt (Soll-Versteuerung), Verspätung kostet 0,5 % je Tag (max. 5 %). Zahlt der Kunde nicht,
folgt nach 14 Tagen eine Mahnung, nach 45 Tagen der Forderungsausfall mit Korrektur von Umsatz und
USt (§ 17 UStG).

## TV-Pitch „Kapitalrunde“

Fiktive Sendung auf „Kanal 8“. UG und GmbH können sich bewerben (Abstand 90 Tage). Nach dem Casting
legt man Kapitalbedarf und angebotenen Anteil fest. Im Studio stellen fünf Investoren Fragen;
Übertreibungen verbessern den Eindruck, werden aber erkannt oder fallen in der Due Diligence auf.
Jeder Investor macht ein Angebot oder steigt aus; ein Gegenangebot ist möglich. Nach bestandener
Due Diligence folgt die Kapitalerhöhung: neue Anteile, Agio als Eigenkapital, Notar 1.200 € + USt,
Handelsregister 150 €. Die Ausstrahlung erhöht die Nachfrage für 28 Tage.

## Team & Personal

- **Stellenanzeige**: Rolle, Vertrag (Vollzeit 40 Std., Teilzeit 20 Std., Minijob bis 556 €), Gehalt und Kanal. Arbeitsagentur kostenlos (viele, gemischte Bewerbungen), Jobportal 495 € netto (schnell, solide), Personalberatung 20 % des Jahresgehalts bei Einstellung (wenige, starke Kandidaten). Wie viele Bewerbungen kommen, hängt von Gehalt im Vergleich zum Marktgehalt (Branche × Lohnniveau der Stadt), Ruf und Stadtgröße ab.
- **Bewerbung**: Der Lebenslauf zeigt nur eine Spanne für die Leistung. Ein Gespräch (bis zu drei Themen) macht sie genauer und verrät Gehaltswunsch und Charakter. Bewerber warten nicht ewig.
- **Angebot**: Liegt es am Wunsch, wird zugesagt; knapp darunter kommt eine Gegenforderung, deutlich darunter eine Absage. Arbeitsbeginn nach Kündigungsfrist des Bewerbers, frühestens nach 3 Tagen.
- **Pflichten als Arbeitgeber**: Betriebsnummer der Arbeitsagentur (wird mit der ersten Anzeige beantragt, ohne sie verschiebt sich der Arbeitsbeginn), Anmeldung bei der Berufsgenossenschaft binnen einer Woche (sonst 500 € Bußgeld).
- **Lohnabrechnung** am Monatsanfang für den Vormonat (anteilig bei Ein-/Austritt): Nettolohn an die Mitarbeiter, Gesamtsozialversicherung (AN + AG) an die Krankenkassen, Pauschalabgaben an die Minijob-Zentrale, BG-Beitrag, Lohnsteuer (Steuerklasse I, inkl. Soli) als Lohnsteuer-Anmeldung mit Fälligkeit am 10. Personalkosten = Brutto + Arbeitgeberanteile.
- **Wirkung**: Fachkräfte erhöhen die Kapazität, Vertrieb bringt mehr und größere Kundenanfragen, Marketing wirkt wie Werbebudget, Web-Entwicklung verbessert die Website, Kundenservice den Ruf. Ab fünf Mitarbeitern ohne Verwaltung sinkt die Produktivität; mehr Personen als Arbeitsplätze ebenso.
- **Stimmung** hängt von Gehalt (gegenüber Markt), Auslastung und Charakter ab; unzufriedene Mitarbeiter kündigen selbst. Krankheitstage kosten Leistung. Kündigung durch dich: 2 Wochen in der Probezeit, danach gesetzliche Frist nach Betriebszugehörigkeit.

## Website & Onlineshop

- **Kosten**: Hosting Start 4,99 €, Business 14,99 €, Premium 39,99 € netto im Monat, Domain 1,49 € netto im Monat. Shop erst ab Business-Hosting.
- **Qualität 0–100** aus Design (Vorlage passend zur Branche, Kontrast nach WCAG, Markenfarbe), Inhalt (Überschrift, Text, Über uns, Kontakt, Umfang), Technik (Hosting, Entwickler im Team), Suchmaschinen (Titel, Beschreibung, Suchbegriffe) und Vertrauen (Impressum, Datenschutz, Cookie-Einwilligung, Kundenstimmen, AGB/Widerruf bzw. FAQ).
- **Wirkung**: Eine veröffentlichte Website steigert Bekanntheit und Kundenanfragen – umso mehr, je besser sie ist. Ein Shop bringt zusätzliche Onlinebestellungen (abhängig von Branchen-Eignung, Bekanntheit, Kaufkraft, Preis, Zahlungsarten, Versandkosten und freier Kapazität). Zahlungsanbieter berechnen Gebühren, bei Versandware fallen Versand und Retouren an.
- **Abmahnung**: Fehlen Impressum, Datenschutzerklärung, Cookie-Einwilligung (bei Tracking) oder im Shop die Widerrufsbelehrung, kann eine (fiktive) Abmahnkanzlei rund 1.054 € verlangen; beim zweiten Mal zusätzlich eine Vertragsstrafe von 5.100 €.

## Standort & Bau

- **Gewerbeflächen**: Jeden Monat fünf Angebote in der Stadt, passend zur Branche (Büro, Laden, Halle, Gastro, Praxis). Beim Einzug: Kaution (3 Kaltmieten), ggf. Makler, erste Miete, Umzug. Vermieter mit USt-Option berechnen 19 % (Vorsteuer abziehbar). Lage wirkt auf die Nachfrage, die Fläche bestimmt die Arbeitsplätze. Kündigung kostet zwei Monatsmieten Ablöse, die Kaution kommt zurück.
- **Bauprojekte**: Renovierung (sofort Aufwand, Ruf und Lage), Umbau (mehr Arbeitsplätze und Kapazität, Abschreibung 10 Jahre), Erweiterungsbau (mehr Fläche, Baugenehmigung nötig, Abschreibung 33 Jahre), Ausstattung (Kapazität, Abschreibung 7 Jahre).
- **Ablauf**: Anfrage an 1–5 Betriebe → Angebote kommen nach einigen Tagen (manche sagen ab), jeweils mit Preis, Bauzeit, Zahlungsplan, Gewährleistung und Bindefrist; ein Nachlass kann einmal erfragt werden (zugesagt, teilweise, abgelehnt oder Rückzug). Vergabe → Anzahlung; beim Erweiterungsbau zuerst Bauantrag (Gebühr 0,5 %, 3–6 Wochen, ggf. Unterlagen nachreichen oder Ablehnung mit Erstattung der Anzahlung). Während der Bauzeit sinkt die Kapazität, es kann zu Verzögerungen kommen; bei 50 % wird der Abschlag fällig. Danach Abnahme binnen 14 Tagen: abnehmen, Nachbesserung verlangen oder mit 8 % Minderung abnehmen – ohne Reaktion gilt die Leistung als abgenommen.

## Einkauf & Lager

Betrifft Warenbranchen (Hardware, E-Commerce, Einzelhandel, Großhandel, Konsumgüter, Mode, Maschinenbau, Metall, Kunststoff, Chemie, Lebensmittel, Gastronomie, Medizintechnik). Dienstleister haben kein Lager.

- Je Branche und Stadt vier Lieferanten: Großhändler (14 Tage Ziel), Hersteller (günstig, große Mindestmenge, 30 Tage Ziel), Importeur (sehr günstig, Vorkasse, lange Seefracht, schwankende Qualität), regionaler Händler (teuer, kleine Mengen, Lieferung am nächsten Tag). Mengenrabatt in Stufen.
- Lieferung: geplanter Termin plus möglicher Verzug (abhängig von der Zuverlässigkeit), gelegentlich Teillieferung mit Rest nach 7 Tagen. Wareneingang mit Brief, Vorsteuer aus der Eingangsrechnung.
- Zahlung: bei Fälligkeit per Lastschrift, wenn das Konto reicht; sonst Mahnstufen nach 7/14/21 Tagen (je 5 € Gebühr). Mehr als 14 Tage Verzug sperrt den Lieferanten für neue Bestellungen. Storno nur innerhalb von 2 Tagen, bei Vorkasse 10 % Stornogebühr.
- Verkauf: Laden, Onlineshop und Geschäftskunden-Lieferungen entnehmen Ware; fehlt sie, gehen Verkäufe verloren und der Ruf sinkt. Wareneinsatz wird zum gleitenden Durchschnittspreis gebucht. Warenqualität beeinflusst den Ruf.
- Automatische Nachbestellung, sobald Bestand plus offene Lieferungen den Meldebestand erreichen.
- Verderb täglich (Gastronomie 1,5 %, Lebensmittel 0,6 %); Inventur am 1. Januar mit Schwund, gebucht als Wareneinsatz im Dezember.

## Auto-Bremse

Läuft der Zeitraffer (x50–x360) und es kommt eine Mahnung, Aufforderung, Warnung, eine neue Kundenanfrage oder Bewerbung, stoppt die Uhr am Ende dieses Spieltags auf x1. Welt-Besitzer und -Admins können die Bremse in der Zeitleiste abschalten.
