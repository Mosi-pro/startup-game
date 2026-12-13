/**
 * Kundenanfragen und Verhandlungen (B2B-Aufträge).
 *
 * Jeder Kunde hat ein verdecktes Budget (Höchstpreis je Einheit), eine Geduld (Runden)
 * und eine Stimmung. Zahlungsziel und Lieferzeit verschieben seine Zahlungsbereitschaft.
 * Alle Funktionen sind rein und deterministisch: Server und Tests rechnen identisch.
 */
import { INDUSTRIES } from '../industries.js';
import { capacityPerDay, referencePriceCents } from './market.js';
import { industryEconomics } from './catalog.js';
import { seededRng } from './rng.js';

export type CustomerKind = 'KONZERN' | 'MITTELSTAND' | 'BEHOERDE' | 'STARTUP' | 'EILKUNDE' | 'HAENDLER';
export type CreditRating = 'A' | 'B' | 'C' | 'D';

export interface CustomerProfile {
  kind: CustomerKind;
  label: string;
  /** Budget relativ zum marktüblichen Preis */
  budgetFactor: [number, number];
  /** Erstes Angebot relativ zum Budget */
  openingFactor: [number, number];
  /** Wie weit der Kunde je Runde auf dich zugeht (Anteil der Lücke) */
  concession: number;
  patience: number;
  /** Gewünschtes Zahlungsziel in Tagen */
  paymentDays: number;
  /** Auftragsvolumen in Tagen voller Kapazität */
  volumeDays: [number, number];
  /** Lieferfrist in Tagen relativ zur Mindestlieferzeit */
  deliverySlack: [number, number];
  ratings: CreditRating[];
  /** Gewicht bei der Erzeugung je nach Branchenausrichtung */
  weightB2B: number;
  weightB2C: number;
}

export const CUSTOMER_PROFILES: Record<CustomerKind, CustomerProfile> = {
  KONZERN: { kind: 'KONZERN', label: 'Konzern', budgetFactor: [0.88, 1.1], openingFactor: [0.62, 0.92], concession: 0.35, patience: 4, paymentDays: 60, volumeDays: [12, 30], deliverySlack: [1.6, 2.4], ratings: ['A', 'A', 'B'], weightB2B: 2, weightB2C: 1 },
  MITTELSTAND: { kind: 'MITTELSTAND', label: 'Mittelständler', budgetFactor: [0.92, 1.12], openingFactor: [0.7, 0.95], concession: 0.45, patience: 4, paymentDays: 30, volumeDays: [5, 14], deliverySlack: [1.5, 2.2], ratings: ['A', 'B', 'B', 'C'], weightB2B: 3, weightB2C: 2 },
  BEHOERDE: { kind: 'BEHOERDE', label: 'Öffentliche Hand', budgetFactor: [0.88, 1.04], openingFactor: [0.88, 0.98], concession: 0.2, patience: 2, paymentDays: 30, volumeDays: [6, 18], deliverySlack: [1.8, 2.6], ratings: ['A'], weightB2B: 1, weightB2C: 1 },
  STARTUP: { kind: 'STARTUP', label: 'Start-up', budgetFactor: [0.75, 0.95], openingFactor: [0.66, 0.94], concession: 0.5, patience: 3, paymentDays: 14, volumeDays: [3, 8], deliverySlack: [1.4, 2], ratings: ['B', 'C', 'C', 'D'], weightB2B: 2, weightB2C: 1 },
  EILKUNDE: { kind: 'EILKUNDE', label: 'Eilauftrag', budgetFactor: [1.15, 1.45], openingFactor: [0.7, 0.9], concession: 0.6, patience: 2, paymentDays: 14, volumeDays: [2, 6], deliverySlack: [1.05, 1.3], ratings: ['A', 'B', 'C'], weightB2B: 1, weightB2C: 1 },
  HAENDLER: { kind: 'HAENDLER', label: 'Handelspartner', budgetFactor: [0.7, 0.88], openingFactor: [0.66, 0.93], concession: 0.4, patience: 5, paymentDays: 45, volumeDays: [10, 25], deliverySlack: [1.5, 2.2], ratings: ['A', 'B', 'B', 'C'], weightB2B: 1, weightB2C: 3 },
};

/** Ausfallwahrscheinlichkeit (Basispunkte) und typischer Zahlungsverzug je Bonität. */
export const CREDIT_RATINGS: Record<CreditRating, { label: string; defaultBp: number; lateDays: [number, number] }> = {
  A: { label: 'sehr gut', defaultBp: 50, lateDays: [0, 3] },
  B: { label: 'gut', defaultBp: 200, lateDays: [0, 10] },
  C: { label: 'mittel', defaultBp: 700, lateDays: [5, 25] },
  D: { label: 'schwach', defaultBp: 2000, lateDays: [10, 45] },
};

/** Kosten einer Bonitätsauskunft (netto, +19 % USt). */
export const CREDIT_CHECK_NET_CENTS = 2_500;
/** Höchstzahl gleichzeitig offener Anfragen je Unternehmen. */
export const MAX_OPEN_REQUESTS = 3;
/** Anteil der Tageskapazität, den laufende Aufträge höchstens belegen. */
export const MAX_ORDER_CAPACITY_SHARE = 1;
export const PAYMENT_TERMS = [0, 14, 30, 45, 60, 90] as const;

const B2B_CATEGORIES = new Set(['TECH', 'PRODUKTION', 'ENERGIE', 'DIENSTLEISTUNG']);

const NAME_PARTS = {
  KONZERN: ['Nordstern', 'Rheinwerk', 'Alpenland', 'Hansa', 'Weser', 'Elbtal', 'Brandt', 'Kessler'],
  KONZERN_SUFFIX: ['Holding AG', 'Group SE', 'AG', 'Konzern AG'],
  MITTELSTAND: ['Müller', 'Hoffmann', 'Schäfer', 'Becker', 'Wagner', 'Krämer', 'Lindner', 'Vogt', 'Seidel', 'Hartmann'],
  MITTELSTAND_SUFFIX: ['GmbH & Co. KG', 'GmbH', '& Söhne GmbH', 'KG'],
  STARTUP: ['Fluxio', 'Nuvanta', 'Klarwerk', 'Peakly', 'Vendo', 'Moodbase', 'Lumeo', 'Tradify'],
  HAENDLER: ['Handelshaus', 'Großhandel', 'Vertrieb', 'Einkaufsring'],
  CONTACT_FIRST: ['Anna', 'Jonas', 'Laura', 'Felix', 'Miriam', 'Tobias', 'Sophie', 'David', 'Katrin', 'Stefan', 'Nina', 'Markus'],
  CONTACT_LAST: ['Berger', 'Schmitt', 'Weber', 'Fischer', 'Neumann', 'Schulz', 'Koch', 'Richter', 'Wolf', 'Zimmermann', 'Krüger', 'Lange'],
};

const pick = <T>(arr: readonly T[], r: number): T => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];
const between = ([a, b]: [number, number], r: number) => a + (b - a) * r;

export interface DealRequestInput {
  companyId: string;
  industryId: string;
  cityName: string;
  purchasingPower: number;
  reputation: number;
  marketingMonthlyCents: number;
  gameDay: number;
  openRequests: number;
  /** Vertrieb im Team, Website (Standard 1) */
  requestFactor?: number;
  /** Höhere Budgets durch professionellen Vertrieb (Basispunkte) */
  budgetBonusBp?: number;
  /** Kapazitätsfaktor (größere Firmen bekommen größere Aufträge) */
  capacityFactor?: number;
}

export interface DealRequest {
  kind: CustomerKind;
  customerName: string;
  contactName: string;
  description: string;
  units: number;
  rating: CreditRating;
  budgetUnitCents: number;
  openingUnitCents: number;
  wantedPaymentDays: number;
  maxDeliveryDays: number;
  patience: number;
  expiresInDays: number;
}

/** Wahrscheinlichkeit, dass heute eine neue Anfrage eingeht (ca. eine pro Woche, mehr bei gutem Ruf). */
export function requestChance(industryId: string, reputation: number, marketingMonthlyCents: number) {
  const cat = INDUSTRIES.find((i) => i.id === industryId)?.category ?? 'DIENSTLEISTUNG';
  const base = B2B_CATEGORIES.has(cat) ? 0.16 : 0.1;
  const rep = 0.5 + Math.max(0, Math.min(1000, reputation)) / 1000;
  const mkt = 1 + Math.min(0.6, marketingMonthlyCents / 500_000);
  return Math.min(0.4, base * rep * mkt);
}

/** Kalendertage, die ein Auftrag bei voller Kapazität mindestens braucht. */
export function minDeliveryDays(industryId: string, units: number) {
  const e = industryEconomics(industryId);
  const perDay = capacityPerDay(industryId);
  const workDays = units / Math.max(0.01, perDay);
  const calendar = e.weekend === 'closed' ? workDays * (7 / 5) : workDays;
  return Math.max(1, Math.ceil(calendar));
}

/** Erzeugt (vielleicht) eine neue Kundenanfrage für den Spieltag. */
export function maybeGenerateRequest(i: DealRequestInput): DealRequest | null {
  if (i.openRequests >= MAX_OPEN_REQUESTS) return null;
  const rng = seededRng('deal', i.companyId, i.gameDay);
  if (rng() >= Math.min(0.6, requestChance(i.industryId, i.reputation, i.marketingMonthlyCents) * (i.requestFactor ?? 1))) return null;

  const cat = INDUSTRIES.find((x) => x.id === i.industryId)?.category ?? 'DIENSTLEISTUNG';
  const b2b = B2B_CATEGORIES.has(cat);
  const kinds = Object.values(CUSTOMER_PROFILES);
  const total = kinds.reduce((a, k) => a + (b2b ? k.weightB2B : k.weightB2C), 0);
  let roll = rng() * total;
  let p = kinds[0];
  for (const k of kinds) {
    roll -= b2b ? k.weightB2B : k.weightB2C;
    if (roll <= 0) {
      p = k;
      break;
    }
  }

  const eco = industryEconomics(i.industryId);
  const cap = capacityPerDay(i.industryId) * Math.max(1, Math.sqrt(i.capacityFactor ?? 1));
  const units = Math.max(1, Math.round(cap * between(p.volumeDays, rng())));
  const market = referencePriceCents(i.industryId, i.purchasingPower);
  // Großabnehmer erwarten Mengenrabatt; guter Ruf erhöht die Zahlungsbereitschaft
  const volumeDiscount = 1 - Math.min(0.15, 0.04 * Math.log10(1 + units / Math.max(1, cap)));
  const repBonus = 0.94 + (Math.max(0, Math.min(1000, i.reputation)) / 1000) * 0.14;
  const budget = Math.max(100, Math.round(market * between(p.budgetFactor, rng()) * volumeDiscount * repBonus * (1 + (i.budgetBonusBp ?? 0) / 10000)));
  const opening = Math.max(100, Math.round((budget * between(p.openingFactor, rng())) / 10) * 10);
  const minDays = minDeliveryDays(i.industryId, units);
  const maxDeliveryDays = Math.max(minDays + 1, Math.round(minDays * between(p.deliverySlack, rng())));
  const rating = pick(p.ratings, rng());

  let customerName: string;
  if (p.kind === 'KONZERN') customerName = `${pick(NAME_PARTS.KONZERN, rng())} ${pick(NAME_PARTS.KONZERN_SUFFIX, rng())}`;
  else if (p.kind === 'BEHOERDE') customerName = pick([`Stadtverwaltung ${i.cityName}`, `Stadtwerke ${i.cityName}`, `Landratsamt`, `Universitätsklinikum`, `Hochschule ${i.cityName}`], rng());
  else if (p.kind === 'STARTUP') customerName = `${pick(NAME_PARTS.STARTUP, rng())} GmbH`;
  else if (p.kind === 'HAENDLER') customerName = `${pick(NAME_PARTS.MITTELSTAND, rng())} ${pick(NAME_PARTS.HAENDLER, rng())} GmbH`;
  else customerName = `${pick(NAME_PARTS.MITTELSTAND, rng())} ${pick(NAME_PARTS.MITTELSTAND_SUFFIX, rng())}`;
  const contactName = `${pick(NAME_PARTS.CONTACT_FIRST, rng())} ${pick(NAME_PARTS.CONTACT_LAST, rng())}`;

  const qty = `${units.toLocaleString('de-DE')} × ${eco.unitLabel}`;
  const reason: Record<CustomerKind, string> = {
    KONZERN: `Wir suchen einen neuen Partner für ${qty} im Rahmen eines bundesweiten Projekts. Unsere Einkaufsbedingungen sehen ${p.paymentDays} Tage Zahlungsziel vor.`,
    MITTELSTAND: `Wir möchten ${qty} bei Ihnen beauftragen. Wenn Qualität und Preis stimmen, ist eine langfristige Zusammenarbeit möglich.`,
    BEHOERDE: `Im Rahmen einer Ausschreibung bitten wir um Ihr Angebot über ${qty}. Das Budget ist haushaltsrechtlich gedeckelt.`,
    STARTUP: `Wir wachsen schnell und brauchen ${qty}. Unser Budget ist knapp, dafür sind wir ein spannender Referenzkunde.`,
    EILKUNDE: `Unser bisheriger Lieferant ist ausgefallen – wir brauchen dringend ${qty}. Termintreue ist entscheidend, über den Preis reden wir.`,
    HAENDLER: `Wir würden ${qty} in unser Sortiment aufnehmen und erwarten dafür Händlerkonditionen.`,
  };

  return {
    kind: p.kind,
    customerName,
    contactName,
    description: reason[p.kind],
    units,
    rating,
    budgetUnitCents: budget,
    openingUnitCents: opening,
    wantedPaymentDays: p.paymentDays,
    maxDeliveryDays,
    patience: p.patience,
    expiresInDays: p.kind === 'EILKUNDE' ? 3 : 7 + Math.floor(rng() * 6),
  };
}

export interface NegotiationState {
  kind: CustomerKind;
  budgetUnitCents: number;
  customerOfferUnitCents: number;
  wantedPaymentDays: number;
  maxDeliveryDays: number;
  patience: number;
  mood: number;
  round: number;
}

export interface PlayerOffer {
  unitPriceCents: number;
  paymentDays: number;
  deliveryDays: number;
}

export type NegotiationOutcome =
  | { result: 'ACCEPT'; message: string }
  | { result: 'COUNTER'; customerOfferUnitCents: number; patience: number; mood: number; message: string }
  | { result: 'WALKAWAY'; message: string };

/**
 * Höchstpreis, den der Kunde für die angebotenen Konditionen zahlt.
 * Jeder Monat längeres Zahlungsziel ist ihm ca. 1,5 % wert, schnellere Lieferung bis zu 4 %.
 */
export function effectiveBudget(s: Pick<NegotiationState, 'budgetUnitCents' | 'wantedPaymentDays' | 'maxDeliveryDays' | 'kind'>, o: Pick<PlayerOffer, 'paymentDays' | 'deliveryDays'>) {
  const termFactor = 1 + ((o.paymentDays - s.wantedPaymentDays) / 30) * 0.015;
  const speed = Math.max(0, 1 - o.deliveryDays / s.maxDeliveryDays);
  const speedWeight = s.kind === 'EILKUNDE' ? 0.12 : 0.04;
  return Math.round(s.budgetUnitCents * Math.max(0.9, termFactor) * (1 + speed * speedWeight));
}

/** Reaktion des Kunden auf ein Angebot des Spielers. */
export function respondToOffer(s: NegotiationState, o: PlayerOffer, seedKey: string): NegotiationOutcome {
  const rng = seededRng('nego', seedKey, s.round);
  const p = CUSTOMER_PROFILES[s.kind];
  if (o.deliveryDays > s.maxDeliveryDays) {
    const patience = s.patience - 1;
    const mood = s.mood - 15;
    if (patience <= 0 || mood <= 0) return { result: 'WALKAWAY', message: `Eine Lieferung in ${o.deliveryDays} Tagen ist für uns zu spät. Wir vergeben den Auftrag anderweitig.` };
    return { result: 'COUNTER', customerOfferUnitCents: s.customerOfferUnitCents, patience, mood, message: `Wir brauchen die Lieferung spätestens in ${s.maxDeliveryDays} Tagen. Daran ist nicht zu rütteln.` };
  }
  const limit = effectiveBudget(s, o);
  if (o.unitPriceCents <= limit || o.unitPriceCents <= s.customerOfferUnitCents) {
    return { result: 'ACCEPT', message: pick(['Einverstanden – so machen wir das.', 'Das passt für uns. Wir bestellen zu diesen Konditionen.', 'Abgemacht. Die Bestellung geht heute raus.'], rng()) };
  }
  const gap = o.unitPriceCents / limit - 1;
  const patience = s.patience - 1;
  const mood = s.mood - (gap > 0.3 ? 30 : gap > 0.12 ? 15 : 6);
  // Völlig überzogene Forderungen beenden das Gespräch manchmal sofort
  if (patience <= 0 || mood <= 0 || (gap > 0.6 && rng() < 0.5)) {
    return { result: 'WALKAWAY', message: gap > 0.3 ? 'Ihre Preisvorstellung ist für uns völlig außer Reichweite. Wir beenden die Gespräche.' : 'Wir kommen leider nicht zusammen und haben uns für einen anderen Anbieter entschieden.' };
  }
  const target = Math.min(limit, o.unitPriceCents);
  const next = Math.round((s.customerOfferUnitCents + (target - s.customerOfferUnitCents) * p.concession) / 10) * 10;
  const offer = Math.max(s.customerOfferUnitCents, Math.min(next, limit));
  const message =
    gap > 0.3
      ? 'Das liegt weit über unserem Budget. Wir können Ihnen nur ein kleines Stück entgegenkommen.'
      : gap > 0.12
        ? 'Da müssen Sie uns noch deutlich entgegenkommen. Unser neues Angebot:'
        : 'Wir sind nah dran. Ein letzter Schritt von Ihrer Seite?';
  return { result: 'COUNTER', customerOfferUnitCents: offer, patience, mood, message };
}

/** Stimmungstext für die Anzeige. */
export function moodLabel(mood: number) {
  if (mood >= 80) return 'interessiert';
  if (mood >= 55) return 'abwartend';
  if (mood >= 30) return 'angespannt';
  return 'kurz vor dem Abbruch';
}

/** Vertragsstrafe bei Lieferverzug: 0,5 % je Tag, höchstens 5 % des Auftragswerts. */
export function latePenaltyCents(orderNetCents: number, daysLate: number) {
  if (daysLate <= 0) return 0;
  return Math.round(orderNetCents * Math.min(0.05, daysLate * 0.005));
}

/** Zahlungsverhalten nach Rechnungsstellung (deterministisch je Auftrag). */
export function paymentBehaviour(rating: CreditRating, seedKey: string) {
  const r = CREDIT_RATINGS[rating];
  const rng = seededRng('pay', seedKey);
  const defaults = rng() * 10000 < r.defaultBp;
  const lateDays = Math.round(between(r.lateDays, rng()));
  return { defaults, lateDays };
}
