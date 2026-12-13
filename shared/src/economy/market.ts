import { industryEconomics } from './catalog.js';
import { INDUSTRIES } from '../industries.js';
import { seededRng } from './rng.js';

/**
 * Nachfragemodell (vereinfacht, aber nachvollziehbar):
 *   Nachfrage = Kapazität × Marktgröße × Bekanntheit (Marketing) × Ruf × Preiswirkung / Wettbewerb
 * Der Server rechnet damit den offiziellen Spieltag; die App nutzt dieselben Formeln
 * für Prognosen und Was-wäre-wenn-Rechnungen (ohne Zufallsanteil).
 */
export interface MarketInput {
  industryId: string;
  grossMarginBp: number;
  priceCents: number;
  marketingMonthlyCents: number;
  reputation: number;
  cityPopulation: number;
  purchasingPower: number;
  demandIndex: number;
  /** Andere aktive Unternehmen derselben Branche in derselben Stadt */
  competitors: number;
  /** 0 = Sonntag … 6 = Samstag */
  weekday: number;
  /** Nachfragefaktor aus TV-Effekt und Investoren-Netzwerk (Standard 1) */
  boostFactor?: number;
  /** Anteil der Kapazität, der für Laufkundschaft frei ist (Rest: Großaufträge) */
  capacityFactor?: number;
}

export function referencePriceCents(industryId: string, purchasingPower = 100) {
  const e = industryEconomics(industryId);
  return Math.round(e.ticketCents * (0.85 + 0.15 * (purchasingPower / 100)));
}

export function capacityPerDay(industryId: string) {
  return industryEconomics(industryId).capacityX100 / 100;
}

/**
 * Anteil der Fremdkosten (Material, Waren, Fremdleistungen) an den Branchenkosten.
 * Den Rest leistet der Gründer selbst – Personalkosten entstehen erst mit Mitarbeitern.
 */
const MATERIAL_SHARE: Record<string, number> = {
  TECH: 0.3,
  KREATIV: 0.45,
  DIENSTLEISTUNG: 0.45,
  GESUNDHEIT: 0.35,
  MOBILITAET: 0.6,
  HANDEL: 1,
  PRODUKTION: 0.75,
  LEBENSMITTEL: 0.8,
  ENERGIE: 0.85,
};

/** Variable Kosten (Wareneinsatz/Fremdleistung) je Einheit, netto. */
export function unitCostCents(industryId: string, grossMarginBp: number) {
  const cat = INDUSTRIES.find((i) => i.id === industryId)?.category ?? 'DIENSTLEISTUNG';
  const share = MATERIAL_SHARE[cat] ?? 0.5;
  return Math.round(((industryEconomics(industryId).ticketCents * (10000 - grossMarginBp)) / 10000) * share);
}

export function weekdayFactor(weekend: 'closed' | 'normal' | 'peak', weekday: number) {
  const isWeekend = weekday === 0 || weekday === 6;
  if (!isWeekend) return weekend === 'peak' ? 0.9 : 1;
  return weekend === 'closed' ? 0 : weekend === 'peak' ? 1.45 : 0.8;
}

export function awareness(industryId: string, marketingMonthlyCents: number) {
  const e = industryEconomics(industryId);
  const monthlyPotential = (e.ticketCents * e.capacityX100 * 22) / 100;
  const scale = Math.max(20_000, monthlyPotential * 0.06);
  return 0.35 + 0.9 * (1 - Math.exp(-marketingMonthlyCents / scale));
}

export function priceEffect(industryId: string, priceCents: number, purchasingPower: number) {
  if (priceCents <= 0) return 0;
  const ratio = referencePriceCents(industryId, purchasingPower) / priceCents;
  return Math.min(2.5, Math.pow(ratio, 1.6));
}

/** Erwartete Nachfrage (Einheiten/Tag) ohne Zufall – Grundlage für Prognosen in der App. */
export function expectedDemand(m: MarketInput): number {
  const e = industryEconomics(m.industryId);
  const cap = e.capacityX100 / 100;
  const marketSize = Math.pow(m.cityPopulation / 500_000, 0.3) * (m.demandIndex / 100) * Math.pow(m.purchasingPower / 100, 0.6);
  const reputation = 0.5 + Math.max(0, Math.min(1000, m.reputation)) / 1000;
  const competition = 1 / (1 + 0.35 * Math.max(0, m.competitors));
  return (
    (m.boostFactor ?? 1) *
    cap * 0.95 * marketSize * awareness(m.industryId, m.marketingMonthlyCents) * reputation * priceEffect(m.industryId, m.priceCents, m.purchasingPower) * competition * weekdayFactor(e.weekend, m.weekday)
  );
}

function stochasticRound(x: number, r: number) {
  const f = Math.floor(x);
  return f + (r < x - f ? 1 : 0);
}

export interface DayResult {
  demandUnits: number;
  units: number;
  lostUnits: number;
  revenueNetCents: number;
  cogsNetCents: number;
  reputationDelta: number;
}

/** Offizieller Geschäftstag (deterministisch je Unternehmen und Spieltag). */
export function simulateBusinessDay(m: MarketInput, seedKey: string, gameDay: number): DayResult {
  const rng = seededRng(seedKey, gameDay);
  const noise = 0.7 + rng() * 0.6;
  const demand = expectedDemand(m) * noise;
  const demandUnits = stochasticRound(demand, rng());
  const cap = capacityPerDay(m.industryId);
  const capToday = stochasticRound(cap * Math.max(0, m.capacityFactor ?? 1) * (0.9 + rng() * 0.2), rng());
  const units = Math.min(demandUnits, capToday);
  const lostUnits = demandUnits - units;
  const ref = referencePriceCents(m.industryId, m.purchasingPower);
  let reputationDelta = 0;
  if (demandUnits > 0) {
    if (lostUnits > demandUnits * 0.3) reputationDelta -= 2; // Kunden werden abgewiesen
    else if (m.priceCents <= ref * 1.15) reputationDelta += 1; // zufriedene Kunden, fairer Preis
    if (m.priceCents > ref * 1.6) reputationDelta -= 1; // als überteuert wahrgenommen
  }
  return {
    demandUnits,
    units,
    lostUnits,
    revenueNetCents: units * m.priceCents,
    cogsNetCents: units * unitCostCents(m.industryId, m.grossMarginBp),
    reputationDelta,
  };
}

/** Monatliche Fixkosten eines Kleinbetriebs (netto) – gleiche Werte auf Server und in der App. */
export function monthlyFixedCosts(regulation: number) {
  return {
    bankFeeCents: 990, // Kontoführung Geschäftskonto (umsatzsteuerfrei)
    insuranceCents: 1500 * regulation, // Betriebshaftpflicht (Versicherungsteuer, keine Vorsteuer)
    softwareNetCents: 4000, // Telefon, Internet, Buchhaltungssoftware (+19 % USt)
  };
}
