/**
 * Markt & Risiko: Saison, Konjunktur, Versicherungen, Betriebsereignisse, Steuerberater.
 * Reine Rechenregeln – Server und Client rechnen identisch.
 */
import { INDUSTRIES } from '../industries.js';
import { hashString } from './rng.js';

// =============================================================================
// Saison & Konjunktur
// =============================================================================

type Profile = readonly [number, number, number, number, number, number, number, number, number, number, number, number];
const SEASON: Record<string, Profile> = {
  handel: [86, 84, 94, 96, 100, 95, 94, 94, 100, 106, 122, 149],
  mode: [80, 82, 108, 106, 104, 94, 90, 88, 110, 106, 112, 130],
  gastro: [80, 85, 95, 104, 110, 116, 120, 116, 106, 96, 90, 102],
  tourismus: [62, 66, 82, 96, 114, 134, 150, 144, 110, 84, 64, 84],
  bau: [70, 76, 96, 110, 116, 116, 108, 110, 110, 104, 90, 74],
  fitness: [136, 120, 110, 96, 90, 84, 80, 86, 100, 100, 96, 84],
  bildung: [112, 106, 102, 100, 100, 90, 74, 74, 120, 110, 104, 84],
  logistik: [90, 90, 96, 96, 100, 100, 96, 94, 100, 106, 120, 132],
  standard: [94, 100, 106, 102, 100, 98, 90, 84, 106, 106, 106, 90],
};
const SEASON_OF: Record<string, keyof typeof SEASON> = {
  einzelhandel: 'handel',
  ecommerce: 'handel',
  konsumgueter: 'handel',
  games: 'handel',
  hardware: 'handel',
  mode: 'mode',
  gastronomie: 'gastro',
  lebensmittel: 'gastro',
  tourismus: 'tourismus',
  wassersport: 'tourismus',
  bau: 'bau',
  energie: 'bau',
  landwirtschaft: 'bau',
  umwelt: 'bau',
  fitness: 'fitness',
  bildung: 'bildung',
  logistik: 'logistik',
  grosshandel: 'logistik',
};

/** Saisonfaktor (1 = Jahresdurchschnitt) für einen Monat (1–12). */
export function seasonFactor(industryId: string, month: number): number {
  const p = SEASON[SEASON_OF[industryId] ?? 'standard'];
  const avg = p.reduce((a, b) => a + b, 0) / 12;
  return p[(month - 1 + 12) % 12] / avg;
}

/** Konjunkturempfindlichkeit je Branche (1 = durchschnittlich). */
export function cycleSensitivity(industryId: string): number {
  const special: Record<string, number> = { bau: 1.5, immobilien: 1.4, gastronomie: 0.9, tourismus: 1.3, maschinenbau: 1.8, logistik: 1.3, grosshandel: 1.3 };
  if (special[industryId] != null) return special[industryId];
  const cat = INDUSTRIES.find((i) => i.id === industryId)?.category ?? 'DIENSTLEISTUNG';
  return { PRODUKTION: 1.6, HANDEL: 1.2, MOBILITAET: 1.3, DIENSTLEISTUNG: 1.0, TECH: 1.0, KREATIV: 1.1, ENERGIE: 0.8, GESUNDHEIT: 0.4, LEBENSMITTEL: 0.5 }[cat] ?? 1;
}

/** Gesamtwirtschaftlicher Konjunkturindex der Welt (1 = Normal), langsame Zyklen ~5 Jahre plus kürzere Schwankungen. */
export function cycleIndex(worldId: string, gameDay: number): number {
  const h = hashString(`cycle|${worldId}`);
  const phi1 = ((h % 1000) / 1000) * Math.PI * 2;
  const phi2 = (((h >>> 10) % 1000) / 1000) * Math.PI * 2;
  const long = 0.07 * Math.sin((2 * Math.PI * gameDay) / (365 * 5) + phi1);
  const mid = 0.025 * Math.sin((2 * Math.PI * gameDay) / 480 + phi2);
  return 1 + long + mid;
}

export type CyclePhase = 'AUFSCHWUNG' | 'BOOM' | 'ABSCHWUNG' | 'REZESSION' | 'ERHOLUNG';
export const CYCLE_LABEL: Record<CyclePhase, string> = { AUFSCHWUNG: 'Aufschwung', BOOM: 'Hochkonjunktur', ABSCHWUNG: 'Abschwung', REZESSION: 'Rezession', ERHOLUNG: 'Erholung' };

export function cyclePhase(worldId: string, gameDay: number): CyclePhase {
  const now = cycleIndex(worldId, gameDay);
  const rising = cycleIndex(worldId, gameDay + 30) > now;
  if (now >= 1.05) return rising ? 'BOOM' : 'ABSCHWUNG';
  if (now >= 1) return rising ? 'AUFSCHWUNG' : 'ABSCHWUNG';
  if (now <= 0.95) return rising ? 'ERHOLUNG' : 'REZESSION';
  return rising ? 'ERHOLUNG' : 'ABSCHWUNG';
}

/** Konjunkturwirkung auf eine Branche. */
export function cycleFactor(worldId: string, industryId: string, gameDay: number): number {
  return 1 + (cycleIndex(worldId, gameDay) - 1) * cycleSensitivity(industryId);
}

/** Nachfrage-Multiplikator aus Saison (Monat) und Konjunktur. */
export function marketFactor(worldId: string, industryId: string, gameDay: number, month: number): number {
  return seasonFactor(industryId, month) * cycleFactor(worldId, industryId, gameDay);
}

// =============================================================================
// Versicherungen
// =============================================================================

export type InsuranceKind = 'HAFTPFLICHT' | 'INHALT' | 'CYBER' | 'RECHTSSCHUTZ';
export const DEDUCTIBLES = [0, 25_000, 100_000] as const;
const DEDUCTIBLE_DISCOUNT: Record<number, number> = { 0: 0, 25_000: 0.12, 100_000: 0.25 };
/** Versicherungsteuer 19 % – nicht als Vorsteuer abziehbar. */
export const INSURANCE_TAX = 0.19;

export const INSURANCES: Record<InsuranceKind, { label: string; covers: string; excludes: string; coverageCents: number | null }> = {
  HAFTPFLICHT: {
    label: 'Betriebshaftpflicht',
    covers: 'Personen- und Sachschäden, die Kunden oder Dritten durch Ihren Betrieb entstehen – inkl. Abwehr unberechtigter Forderungen.',
    excludes: 'Eigene Schäden, Vorsatz, vertragliche Garantien.',
    coverageCents: 300_000_000,
  },
  INHALT: {
    label: 'Inhaltsversicherung (Inventar & Waren)',
    covers: 'Feuer, Leitungswasser, Sturm, Einbruchdiebstahl an Einrichtung und Warenbestand, inkl. Aufräum- und Notdienstkosten.',
    excludes: 'Schäden über der Versicherungssumme; bei Unterversicherung nur anteilige Erstattung.',
    coverageCents: null,
  },
  CYBER: {
    label: 'Cyberversicherung',
    covers: 'IT-Forensik, Datenwiederherstellung, Betriebsunterbrechung nach Hackerangriff, Kosten der Datenschutzmeldung.',
    excludes: 'Lösegeldzahlungen, Schäden ohne Mindestschutz (Updates, Backups).',
    coverageCents: 25_000_000,
  },
  RECHTSSCHUTZ: {
    label: 'Firmenrechtsschutz',
    covers: 'Anwalts- und Gerichtskosten bei Streit mit Kunden, Behörden (Verwaltungsrecht) und Arbeitnehmern.',
    excludes: 'Steuerstreitigkeiten, Streit vor Vertragsbeginn (3 Monate Wartezeit).',
    coverageCents: 50_000_000,
  },
};

export interface RiskProfile {
  industryId: string;
  regulation: number;
  revenueYearCents: number;
  premisesSqm: number;
  stockValueCents: number;
  employees: number;
}

/** Wiederbeschaffungswert von Einrichtung und Waren – Maßstab für die Inhaltsversicherung. */
export function contentsValueCents(p: Pick<RiskProfile, 'premisesSqm' | 'stockValueCents' | 'employees'>): number {
  return 500_000 + p.premisesSqm * 12_000 + p.employees * 250_000 + p.stockValueCents;
}

/** Monatsbeitrag brutto (inkl. Versicherungsteuer). */
export function insurancePremiumCents(kind: InsuranceKind, p: RiskProfile, deductibleCents: number, sumInsuredCents: number, claims: number): number {
  let yearNet: number;
  switch (kind) {
    case 'HAFTPFLICHT':
      yearNet = 18_000 * p.regulation + p.revenueYearCents * 0.0012 + p.employees * 4_000;
      break;
    case 'INHALT':
      yearNet = Math.max(12_000, sumInsuredCents * (['gastronomie', 'chemie', 'lebensmittel'].includes(p.industryId) ? 0.0045 : 0.0028));
      break;
    case 'CYBER':
      yearNet = 30_000 + p.revenueYearCents * 0.0018 + (['software', 'ki', 'it-services', 'ecommerce'].includes(p.industryId) ? 20_000 : 0);
      break;
    case 'RECHTSSCHUTZ':
      yearNet = 32_000 + p.employees * 6_000;
      break;
  }
  const factor = (1 - (DEDUCTIBLE_DISCOUNT[deductibleCents] ?? 0)) * (1 + 0.15 * Math.min(claims, 4));
  return Math.round(((yearNet * factor) / 12) * (1 + INSURANCE_TAX));
}

/** Erstattung eines Schadens: Unterversicherung (Proportionalregel) und Selbstbehalt. */
export function claimPayoutCents(kind: InsuranceKind, damageCents: number, deductibleCents: number, sumInsuredCents: number, valueCents: number): { payout: number; underinsuredBp: number } {
  let covered = damageCents;
  let underBp = 0;
  if (kind === 'INHALT') {
    if (valueCents > 0 && sumInsuredCents < valueCents) {
      underBp = Math.round((1 - sumInsuredCents / valueCents) * 10000);
      covered = Math.round(damageCents * (sumInsuredCents / valueCents));
    }
    covered = Math.min(covered, sumInsuredCents);
  } else {
    covered = Math.min(covered, INSURANCES[kind].coverageCents ?? covered);
  }
  return { payout: Math.max(0, covered - deductibleCents), underinsuredBp: underBp };
}

// =============================================================================
// Betriebsereignisse mit Entscheidungen
// =============================================================================

export type EventKind = 'WASSERSCHADEN' | 'BETRIEBSPRUEFUNG' | 'HACKERANGRIFF' | 'KUNDE_INSOLVENT' | 'LIEFERANT_INSOLVENT' | 'GESUNDHEITSAMT' | 'HAFTPFLICHTFALL' | 'PRESSE';

export interface EventOption {
  key: string;
  label: string;
  hint: string;
}

export const EVENT_DEFS: Record<EventKind, { title: string; sender: string; weight: number; decisionDays: number; options: EventOption[]; insurance: InsuranceKind | null; defaultOption: string }> = {
  WASSERSCHADEN: {
    title: 'Rohrbruch – Wasserschaden im Betrieb',
    sender: 'Hausverwaltung',
    weight: 10,
    decisionDays: 2,
    insurance: 'INHALT',
    defaultOption: 'SELBST',
    options: [
      { key: 'NOTDIENST', label: 'Notdienst und Trocknungsfirma sofort beauftragen', hint: 'ca. 900 € netto, halbiert den Schaden, 1 Tag Ausfall' },
      { key: 'SELBST', label: 'Selbst aufwischen und trocknen', hint: 'keine Sofortkosten, voller Schaden, 4 Tage eingeschränkter Betrieb' },
    ],
  },
  BETRIEBSPRUEFUNG: {
    title: 'Prüfungsanordnung: Außenprüfung durch das Finanzamt',
    sender: 'Finanzamt – Betriebsprüfungsstelle',
    weight: 6,
    decisionDays: 7,
    insurance: null,
    defaultOption: 'SELBST',
    options: [
      { key: 'BERATER', label: 'Steuerberater begleitet die Prüfung', hint: 'mit Mandat inklusive, sonst ca. 1.800 € netto; deutlich geringere Feststellungen' },
      { key: 'SELBST', label: 'Prüfung selbst begleiten', hint: 'kostet Zeit (5 Tage −25 % Kapazität), höheres Risiko von Nachzahlungen' },
    ],
  },
  HACKERANGRIFF: {
    title: 'Ransomware: Ihre Daten wurden verschlüsselt',
    sender: 'IT-Notfall',
    weight: 7,
    decisionDays: 1,
    insurance: 'CYBER',
    defaultOption: 'SELBST',
    options: [
      { key: 'FORENSIK', label: 'IT-Forensiker beauftragen und Datenschutzbehörde informieren', hint: 'ca. 4.500 € netto, 3 Tage stark eingeschränkt, Meldung nach Art. 33 DSGVO' },
      { key: 'LOESEGELD', label: 'Lösegeld zahlen (ca. 6.000 €)', hint: 'keine Garantie, dass die Daten zurückkommen; finanziert Kriminelle; Versicherer zahlt nicht' },
      { key: 'SELBST', label: 'Systeme selbst neu aufsetzen', hint: 'keine Kosten, 8 Tage eingeschränkt, Kunden bemerken den Ausfall' },
    ],
  },
  KUNDE_INSOLVENT: {
    title: 'Großkunde meldet Insolvenz an',
    sender: 'Amtsgericht – Insolvenzgericht',
    weight: 6,
    decisionDays: 10,
    insurance: null,
    defaultOption: 'ANMELDEN',
    options: [
      { key: 'ANMELDEN', label: 'Forderung zur Insolvenztabelle anmelden', hint: 'Quote von wenigen Prozent nach ca. 90 Tagen; Umsatzsteuer wird sofort berichtigt' },
      { key: 'EIGENTUM', label: 'Ware aus Eigentumsvorbehalt zurückholen', hint: 'nur Warenbranchen: Rücknahme zu 60 % des Einkaufswerts, 300 € Transport; keine Quote' },
      { key: 'ANWALT', label: 'Anwalt mit der Forderungsanmeldung beauftragen', hint: 'ca. 600 € (Rechtsschutz zahlt), etwas höhere Quote durch Absonderungsrechte' },
    ],
  },
  LIEFERANT_INSOLVENT: {
    title: 'Ihr Lieferant ist insolvent',
    sender: 'Insolvenzverwaltung',
    weight: 6,
    decisionDays: 3,
    insurance: null,
    defaultOption: 'ABWARTEN',
    options: [
      { key: 'EXPRESS', label: 'Sofort beim regionalen Händler nachkaufen', hint: 'Lieferung morgen, aber teurer' },
      { key: 'ABWARTEN', label: 'Abwarten und später bei einem anderen Lieferanten bestellen', hint: 'keine Mehrkosten, aber Lücken im Lager möglich' },
    ],
  },
  GESUNDHEITSAMT: {
    title: 'Lebensmittelkontrolle: Mängel festgestellt',
    sender: 'Gesundheitsamt – Lebensmittelüberwachung',
    weight: 9,
    decisionDays: 5,
    insurance: 'RECHTSSCHUTZ',
    defaultOption: 'WIDERSPRUCH',
    options: [
      { key: 'BEHEBEN', label: 'Mängel sofort beheben lassen', hint: 'ca. 1.200 € netto, Nachkontrolle ohne Beanstandung' },
      { key: 'WIDERSPRUCH', label: 'Widerspruch einlegen', hint: 'Risiko: Bußgeld, Schließung für 3 Tage und schlechte Presse; Rechtsschutz verbessert die Chancen' },
    ],
  },
  HAFTPFLICHTFALL: {
    title: 'Schadensersatzforderung eines Kunden',
    sender: 'Rechtsanwaltskanzlei der Gegenseite',
    weight: 7,
    decisionDays: 7,
    insurance: 'HAFTPFLICHT',
    defaultOption: 'ANERKENNEN',
    options: [
      { key: 'ANERKENNEN', label: 'Forderung anerkennen und regulieren', hint: 'mit Haftpflicht zahlt der Versicherer (abzüglich Selbstbehalt)' },
      { key: 'ABLEHNEN', label: 'Forderung ablehnen und es auf einen Prozess ankommen lassen', hint: 'Chance, nichts zu zahlen – bei Niederlage zusätzlich Gerichts- und Anwaltskosten' },
    ],
  },
  PRESSE: {
    title: 'Presseanfrage der Lokalzeitung',
    sender: 'Lokalredaktion',
    weight: 8,
    decisionDays: 4,
    insurance: null,
    defaultOption: 'ABLEHNEN',
    options: [
      { key: 'INTERVIEW', label: 'Interview geben und Fotos im Betrieb machen lassen', hint: '1 Tag −30 % Kapazität; mehr Bekanntheit und Ruf' },
      { key: 'ABLEHNEN', label: 'Keine Zeit – ablehnen', hint: 'keine Wirkung' },
    ],
  },
};

/** Tägliche Wahrscheinlichkeit für ein Betriebsereignis (ca. 7 pro Jahr). */
export const EVENT_DAILY_CHANCE = 1 / 52;

// =============================================================================
// Steuerberater
// =============================================================================

export type AdvisorPackage = 'LAUFEND' | 'KOMPLETT';
export const ADVISOR_PACKAGES: Record<AdvisorPackage, { label: string; includes: string[] }> = {
  LAUFEND: {
    label: 'Laufende Buchhaltung',
    includes: ['Finanzbuchhaltung und BWA', 'Umsatzsteuer-Voranmeldungen fristgerecht', 'Lohnsteuer-Anmeldungen'],
  },
  KOMPLETT: {
    label: 'Rundum-Mandat',
    includes: ['alles aus „Laufende Buchhaltung“', 'Jahresabschluss und alle Jahressteuererklärungen', 'Begleitung von Betriebsprüfungen ohne Zusatzhonorar', 'Prüfung der Steuerbescheide'],
  },
};

export const ADVISORS = [
  { key: 'K1', name: 'Kanzlei Hartwig & Partner', quality: 0.95, feeFactor: 1.25, note: 'Erfahrene Kanzlei, sehr gründlich, teurer.' },
  { key: 'K2', name: 'Steuerbüro Demir', quality: 0.85, feeFactor: 1.0, note: 'Solide und persönlich, marktübliche Preise.' },
  { key: 'K3', name: 'DigiTax Steuerberatungsgesellschaft', quality: 0.75, feeFactor: 0.8, note: 'Online-Kanzlei, günstig, standardisiert.' },
] as const;
export type AdvisorKey = (typeof ADVISORS)[number]['key'];

/** Monatliches Honorar netto (angelehnt an die Steuerberatervergütungsverordnung). */
export function advisorFeeCents(pkg: AdvisorPackage, key: string, avgMonthlyRevenueCents: number, employees: number): number {
  const a = ADVISORS.find((x) => x.key === key) ?? ADVISORS[1];
  const base = pkg === 'LAUFEND' ? 12_000 : 22_000;
  const rev = Math.min(80_000, Math.round(avgMonthlyRevenueCents * (pkg === 'LAUFEND' ? 0.006 : 0.01)));
  return Math.round((base + rev + employees * 2_500) * a.feeFactor);
}
