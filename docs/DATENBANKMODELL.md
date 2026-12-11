# Datenbankmodell

Quelle der Wahrheit: [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma).
Erste Migration: `backend/prisma/migrations/*_init` (55 Tabellen), getestet gegen MySQL 8.0 (lokal) und 8.4 (CI).

## Konventionen

| Regel | Beispiel |
|---|---|
| Tabellen in `snake_case` | `pitch_applications` |
| Geld als `BIGINT` in Cent, Suffix `Cents` | `askAmountCents = 10000000` = 100.000 € |
| Anteile/Prozente in Basispunkten, Suffix `Bp` | `offeredEquityBp = 2000` = 20 % |
| Spielzeitpunkte als Spieltag, Suffix `GameDay` | `eventGameDay = 120` |
| Weltbezug | alle Spieldaten tragen direkt oder über ihr Elternobjekt eine `worldId` |
| Doppelte Buchungen verhindern | `journal_entries.idempotencyKey`, `founder_income.idempotencyKey` (UNIQUE) |

## Bereiche und Tabellen

### 1. Accounts & Administration (Phase 1 – implementiert)
`users`, `sessions`, `audit_logs`, `server_settings`

### 2. Spielwelten (Phase 1 – implementiert)
`worlds` (inkl. Spielzeit), `world_members`, `world_invites`, `world_events`

### 3. Stammdaten, Geografie, Immobilien (Phase 2/6)
`industries` (30 Branchen, geseedet), `regions`, `cities`, `world_city_states`, `world_properties`

### 4. Unternehmen & Anteile (Phase 3/5)
`companies`, `company_members` (gemeinsame Gründungen), `shareholdings` (Cap Table inkl. Mitspracherechte)

### 5. Finanzsystem – doppelte Buchführung (Phase 3/6)
`ledger_accounts` (Kontenrahmen je Eigentümer), `journal_entries`, `journal_lines` (Soll/Haben), `loans`

### 6. Familienfinanzierung (Phase 3)
| Tabelle | Zweck |
|---|---|
| `family_profiles` | Vermögensniveau, Unterstützungsbereitschaft, Beziehung, Bedingungen |
| `family_budgets` | begrenztes Gesamtbudget, verfügbarer Rest, Monatskapazität, Anfragen pro Jahr |
| `family_support_offers` | Einmalzahlung, monatlich, zinsloses Darlehen, Darlehen mit Rückzahlung, Zuschuss, Startkapital; Begründung des Spielers |
| `family_loans` | Rückzahlungsplan, Restschuld, Status |
| `family_support_history` | Verlauf aller Zahlungen, Anfragen und Beziehungsänderungen |

### 7. Eigenfinanzierung (Phase 3)
`founder_savings` (Privatvermögen, Lebenshaltungskosten), `side_jobs`, `freelance_projects` (Marktplatz je Welt), `freelance_orders`, `founder_income` (Nebenjob, Freelance, Vorverkauf, Kundenanzahlung …)

### 8. Dokumentenwerkstatt (Phase 4)
`business_documents` (12 Dokumenttypen, Qualitätsbewertung), `document_versions` (Versionierung, JSON-Inhalt), `document_templates`, `document_exports` (PDF)

### 9. Pitch-System (Phase 4/5)
`pitch_events`, `pitch_event_jury`, `pitch_applications` (alle Pflichtangaben C1), `pitch_documents` (eingefrorene Versionen), `pitch_decks`, `pitch_scores` (Vorprüfung, Präsentation, Endbewertung je Kategorie und Investor), `pitch_appointments`, `pitch_presentations`, `pitch_questions` (Antwortoptionen mit verdeckter Bewertung – nie an den Client), `pitch_answers`

### 10. Investoren (Phase 5)
| Tabelle | Zweck |
|---|---|
| `investors` | regelbasierte NPC-Investoren je Welt |
| `investor_profiles` | Biografie, Persönlichkeit, Verhandlungstyp, Risikobereitschaft, Renditeerwartung |
| `investor_preferences` | Branchenaffinität −100…+100 |
| `investor_budgets` | Gesamt-, verfügbares und reserviertes Budget, max. Ticket |
| `investor_offers` | Angebot (Betrag, Anteil, Bedingungen), Budget-Reservierung |
| `investor_negotiations` | Verhandlungsrunden (Gegenangebote) |
| `investor_transactions` | abgeschlossener Vertrag, verknüpft mit Buchungssatz → keine „erfundenen" Abschlüsse |

### 11. Gründungsbibliothek (Phase 3/9)
`startup_categories`, `startup_ideas` (≥ 100 Ideen geplant), `startup_templates`, `startup_requirements`

### 12. Wirtschaftskern: Bank, Behörden, Finanzamt
| Tabelle | Inhalt |
|---|---|
| `companies` (erweitert) | Geschäftskonto, Preis, Marketing, Ruf, Steuernummer, HRB, Kleinunternehmer, USt-Turnus, Verlustvorträge, Vorauszahlungen |
| `authority_cases` | Behördenvorgänge (Gewerbeamt, Notar, Handelsregister, Transparenzregister, IHK, Finanzamt) mit Status und Fristen |
| `letters` | Posteingang: Bescheide, Mahnungen, Erinnerungen, Informationen |
| `tax_filings` | Erklärungen je Steuerart und Zeitraum (eindeutig je Firma/Art/Jahr/Zeitraum), Status bis Bescheid oder Schätzung |
| `tax_liabilities` | Steuerkonto: Steuern, Vorauszahlungen, Zuschläge, Gebühren mit Zahler (Firma/privat) |
| `bank_transactions` | Kontobewegungen Geschäfts- und Privatkonto (Löschfrist 400 Spieltage) |
| `company_month_stats` | verdichtete Monatswerte (Umsatz, Wareneinsatz, Kosten, USt) – Grundlage für Erklärungen, BWA und Prognose |

## SQLite-Variante (Offline-Modus der EXE)

Aus `prisma/schema.prisma` erzeugt `scripts/sqlite-schema.mjs` bei jedem `prisma:generate` das gleichwertige SQLite-Schema (`prisma/sqlite/schema.prisma`, nicht eingecheckt) und einen zweiten Prisma-Client (`src/generated/prisma-sqlite`). `src/db.ts` wählt anhand von `DATABASE_URL` (`file:` → SQLite, sonst MySQL/MariaDB). Beide Datenbanken laufen in CI durch dieselbe Testsuite.

**Bei jeder Schemaänderung** zusätzlich eine SQLite-Migration anlegen (CI prüft das):

```bash
cd backend
mkdir prisma/sqlite/migrations/0002_<name>
npm run --silent db:sqlite:diff > prisma/sqlite/migrations/0002_<name>/migration.sql
```

## Integritätsregeln für spätere Phasen

* Ein Investorenabschluss erzeugt in **einer** Transaktion: `investor_transactions` + `journal_entries` (Bank an Eigenkapital) + neue `shareholdings` + Budgetabbuchung. Ohne Buchungssatz kein Abschluss (FK `journalEntryId` ist Pflicht und eindeutig).
* Angebote reservieren Budget (`reservedCents`); ein Investor kann nicht mehr zusagen, als er besitzt.
* Familienbudget ist endlich (`availableCents`), Anfragen pro Spieljahr begrenzt.
