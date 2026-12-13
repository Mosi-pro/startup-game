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
