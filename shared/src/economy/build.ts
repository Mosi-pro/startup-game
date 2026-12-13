/**
 * Standort und Bau: Gewerbeflächen, Bauprojekte, Handwerksangebote, Bauablauf, Abnahme, AfA.
 */
import { INDUSTRIES } from '../industries.js';
import { industryEconomics } from './catalog.js';
import { seededRng } from './rng.js';

type Category = (typeof INDUSTRIES)[number]['category'];
const categoryOf = (industryId: string): Category => INDUSTRIES.find((i) => i.id === industryId)?.category ?? 'DIENSTLEISTUNG';

export type PremisesKind = 'HOMEOFFICE' | 'BUERO' | 'LADEN' | 'HALLE' | 'GASTRO' | 'PRAXIS';

export const PREMISES_KINDS: Record<PremisesKind, { label: string; rentPerSqmCents: number; sqmPerWorkplace: number }> = {
  HOMEOFFICE: { label: 'Homeoffice / Garage', rentPerSqmCents: 0, sqmPerWorkplace: 10 },
  BUERO: { label: 'Bürofläche', rentPerSqmCents: 1_350, sqmPerWorkplace: 12 },
  LADEN: { label: 'Ladenlokal', rentPerSqmCents: 1_650, sqmPerWorkplace: 22 },
  HALLE: { label: 'Gewerbe-/Produktionshalle', rentPerSqmCents: 650, sqmPerWorkplace: 35 },
  GASTRO: { label: 'Gastronomiefläche', rentPerSqmCents: 1_500, sqmPerWorkplace: 18 },
  PRAXIS: { label: 'Praxis-/Studiofläche', rentPerSqmCents: 1_400, sqmPerWorkplace: 16 },
};

/** Welche Flächenart passt zur Branche? */
export function fittingPremises(industryId: string): PremisesKind {
  const cat = categoryOf(industryId);
  if (industryId === 'gastronomie' || industryId === 'tourismus') return 'GASTRO';
  if (industryId === 'einzelhandel' || industryId === 'mode') return 'LADEN';
  if (industryId === 'fitness' || cat === 'GESUNDHEIT' || industryId === 'bildung' || industryId === 'wassersport') return 'PRAXIS';
  if (cat === 'PRODUKTION' || cat === 'ENERGIE' || cat === 'MOBILITAET' || cat === 'LEBENSMITTEL' || industryId === 'logistik' || industryId === 'bau' || industryId === 'umwelt' || industryId === 'grosshandel' || industryId === 'landwirtschaft' || industryId === 'hardware') return 'HALLE';
  return 'BUERO';
}

export const HOMEOFFICE_WORKPLACES = 2;

export function workplacesFor(kind: PremisesKind, sqm: number) {
  if (kind === 'HOMEOFFICE') return HOMEOFFICE_WORKPLACES;
  return Math.max(1, Math.floor(sqm / PREMISES_KINDS[kind].sqmPerWorkplace));
}

export interface PremisesListing {
  id: string;
  kind: PremisesKind;
  title: string;
  district: string;
  sqm: number;
  coldRentCents: number;
  serviceChargeCents: number;
  /** Vermieter hat zur Umsatzsteuer optiert: Miete + 19 % USt (Vorsteuer abziehbar) */
  withVat: boolean;
  depositCents: number;
  /** Maklerprovision netto (0 = provisionsfrei) */
  brokerNetCents: number;
  condition: 'RENOVIERUNGSBEDUERFTIG' | 'GEPFLEGT' | 'NEUWERTIG';
  /** Wirkung auf Kundschaft (Lage, Sichtbarkeit) */
  locationBp: number;
  workplaces: number;
}

const DISTRICTS = ['Innenstadt', 'Gewerbegebiet Nord', 'Altstadt', 'Hafenviertel', 'Bahnhofsviertel', 'Technologiepark', 'Südstadt', 'Weststadt', 'Am Markt', 'Industriestraße'];
const CONDITION_TEXT = { RENOVIERUNGSBEDUERFTIG: 'renovierungsbedürftig', GEPFLEGT: 'gepflegt', NEUWERTIG: 'neuwertig' } as const;

/** Angebote am Gewerbeimmobilienmarkt (wechseln monatlich). */
export function premisesListings(worldId: string, cityId: string, rentIndex: number, industryId: string, monthKey: number): PremisesListing[] {
  const kind = fittingPremises(industryId);
  const rng = seededRng('premises', worldId, cityId, kind, monthKey);
  const base = PREMISES_KINDS[kind];
  const sizes: Record<PremisesKind, [number, number]> = { HOMEOFFICE: [0, 0], BUERO: [45, 320], LADEN: [55, 260], HALLE: [180, 1400], GASTRO: [70, 300], PRAXIS: [60, 280] };
  const [lo, hi] = sizes[kind];
  const out: PremisesListing[] = [];
  for (let i = 0; i < 5; i++) {
    const sqm = Math.round((lo + (hi - lo) * Math.pow(rng(), 1.6)) / 5) * 5;
    const cond = rng() < 0.25 ? 'RENOVIERUNGSBEDUERFTIG' : rng() < 0.75 ? 'GEPFLEGT' : 'NEUWERTIG';
    const condFactor = cond === 'RENOVIERUNGSBEDUERFTIG' ? 0.78 : cond === 'NEUWERTIG' ? 1.2 : 1;
    const district = DISTRICTS[Math.floor(rng() * DISTRICTS.length)];
    const central = district === 'Innenstadt' || district === 'Altstadt' || district === 'Am Markt';
    const locationBp = (central ? 1200 : district.startsWith('Gewerbe') || district.startsWith('Industrie') ? -600 : 0) + (cond === 'NEUWERTIG' ? 400 : cond === 'RENOVIERUNGSBEDUERFTIG' ? -500 : 0);
    const perSqm = base.rentPerSqmCents * (rentIndex / 100) * condFactor * (central ? 1.25 : 1) * (0.88 + rng() * 0.24);
    const cold = Math.round((sqm * perSqm) / 100) * 100;
    const service = Math.round((sqm * (kind === 'HALLE' ? 150 : 320)) / 100) * 100;
    const withVat = rng() < 0.6;
    out.push({
      id: `${monthKey}-${i}`,
      kind,
      title: `${base.label}, ${sqm} m², ${CONDITION_TEXT[cond]}`,
      district,
      sqm,
      coldRentCents: cold,
      serviceChargeCents: service,
      withVat,
      depositCents: cold * 3,
      brokerNetCents: rng() < 0.45 ? 0 : cold * 2,
      condition: cond,
      locationBp,
      workplaces: workplacesFor(kind, sqm),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Bauprojekte
// ---------------------------------------------------------------------------

export type ProjectType = 'RENOVIERUNG' | 'UMBAU' | 'ERWEITERUNG' | 'AUSSTATTUNG';

export interface ProjectTypeDef {
  id: ProjectType;
  label: string;
  trade: string;
  description: string;
  /** Kosten je m² netto (Spanne) – AUSSTATTUNG: je Arbeitsplatz */
  costPerUnitCents: [number, number];
  durationDays: [number, number];
  /** Kapazität während der Arbeiten */
  capacityDuring: number;
  permit: boolean;
  /** Nutzungsdauer für die Abschreibung in Monaten (0 = sofort Aufwand) */
  afaMonths: number;
  needsPremises: boolean;
}

export const PROJECT_TYPES: Record<ProjectType, ProjectTypeDef> = {
  RENOVIERUNG: { id: 'RENOVIERUNG', label: 'Renovierung & Ladenbau', trade: 'Maler- und Innenausbau', description: 'Böden, Wände, Licht, Eingangsbereich: Kunden fühlen sich wohler, der Ruf steigt.', costPerUnitCents: [9_000, 22_000], durationDays: [8, 21], capacityDuring: 0.7, permit: false, afaMonths: 0, needsPremises: true },
  UMBAU: { id: 'UMBAU', label: 'Umbau der Räume', trade: 'Innenausbau / Trockenbau', description: 'Neue Raumaufteilung und Abläufe: mehr Arbeitsplätze auf gleicher Fläche und schnellere Prozesse.', costPerUnitCents: [32_000, 65_000], durationDays: [18, 45], capacityDuring: 0.5, permit: false, afaMonths: 120, needsPremises: true },
  ERWEITERUNG: { id: 'ERWEITERUNG', label: 'Erweiterungsbau', trade: 'Bauunternehmen (Hochbau)', description: 'Anbau zusätzlicher Fläche. Braucht eine Baugenehmigung und Zustimmung des Vermieters.', costPerUnitCents: [160_000, 260_000], durationDays: [70, 160], capacityDuring: 0.85, permit: true, afaMonths: 396, needsPremises: true },
  AUSSTATTUNG: { id: 'AUSSTATTUNG', label: 'Maschinen & Ausstattung', trade: 'Maschinen- und Objektausstatter', description: 'Moderne Geräte, Maschinen bzw. Arbeitsplätze: jede Fachkraft und der Gründer schaffen mehr.', costPerUnitCents: [350_000, 900_000], durationDays: [6, 24], capacityDuring: 0.85, permit: false, afaMonths: 84, needsPremises: false },
};

export interface ProjectScope {
  type: ProjectType;
  /** RENOVIERUNG/UMBAU: Fläche, ERWEITERUNG: neue Fläche, AUSSTATTUNG: Arbeitsplätze */
  size: number;
  /** Ausführung: 0 = einfach, 1 = Standard, 2 = hochwertig */
  standard: 0 | 1 | 2;
}

export function scopeUnitLabel(type: ProjectType) {
  return type === 'AUSSTATTUNG' ? 'Arbeitsplätze' : 'm²';
}

/** Richtwert der Kosten (netto) – Grundlage der Angebote. */
export function referenceCostCents(industryId: string, s: ProjectScope) {
  const t = PROJECT_TYPES[s.type];
  const mid = (t.costPerUnitCents[0] + t.costPerUnitCents[1]) / 2;
  const std = [0.78, 1, 1.32][s.standard];
  let perUnit = mid * std;
  if (s.type === 'AUSSTATTUNG') {
    // Maschinen in kapitalintensiven Branchen kosten mehr
    const intensity = INDUSTRIES.find((i) => i.id === industryId)?.capitalIntensity ?? 2;
    perUnit *= 0.6 + intensity * 0.35;
  }
  return Math.round((perUnit * Math.max(1, s.size)) / 100) * 100;
}

/** Wirkung eines fertigen Projekts. */
export function projectEffect(s: ProjectScope, premisesSqm: number, minderung = false) {
  const q = [0.8, 1, 1.2][s.standard] * (minderung ? 0.8 : 1);
  switch (s.type) {
    case 'RENOVIERUNG':
      return { capacityBp: 0, reputation: Math.round(60 * q), locationBp: Math.round(500 * q), extraSqm: 0, workplacesBonus: 0 };
    case 'UMBAU':
      return { capacityBp: Math.round(800 * q), reputation: Math.round(15 * q), locationBp: 0, extraSqm: 0, workplacesBonus: Math.max(1, Math.round((s.size / Math.max(1, premisesSqm)) * 3 * q)) };
    case 'ERWEITERUNG':
      return { capacityBp: 0, reputation: 10, locationBp: 0, extraSqm: s.size, workplacesBonus: 0 };
    case 'AUSSTATTUNG':
      return { capacityBp: Math.round(Math.min(3000, s.size * 600) * q), reputation: 5, locationBp: 0, extraSqm: 0, workplacesBonus: 0 };
  }
}

// ---------------------------------------------------------------------------
// Handwerksbetriebe und Angebote
// ---------------------------------------------------------------------------

const CONTRACTOR_NAMES = {
  first: ['Bauer', 'Kowalski', 'Schreiner', 'Hofmann', 'Engel', 'Petersen', 'Aksoy', 'Ludwig', 'Steiner', 'Vogel', 'Brandt', 'Graf', 'Kühn', 'Sommer', 'Winter', 'Berger'],
  RENOVIERUNG: ['Malerbetrieb', 'Raumdesign', 'Innenausbau', 'Ladenbau'],
  UMBAU: ['Trockenbau', 'Innenausbau', 'Bauservice', 'Ausbau'],
  ERWEITERUNG: ['Bau GmbH', 'Hochbau GmbH & Co. KG', 'Bauunternehmung', 'Massivbau GmbH'],
  AUSSTATTUNG: ['Maschinenhandel', 'Objekteinrichtung', 'Technik GmbH', 'Ausrüstung GmbH'],
} as const;

export interface ContractorProfile {
  name: string;
  stars: number;
  reviews: number;
  /** verdeckt */
  priceLevel: number;
  reliability: number;
  quality: number;
}

export function contractor(seed: string, type: ProjectType): ContractorProfile {
  const rng = seededRng('contractor', seed);
  const priceLevel = 0.82 + rng() * 0.45;
  // Billige Anbieter sind im Schnitt etwas unzuverlässiger – aber nicht immer
  const reliability = Math.min(0.98, Math.max(0.45, 0.6 + (priceLevel - 0.82) * 0.5 + (rng() - 0.5) * 0.5));
  const quality = Math.min(0.98, Math.max(0.4, 0.55 + (priceLevel - 0.82) * 0.6 + (rng() - 0.5) * 0.5));
  const stars = Math.round(Math.min(5, Math.max(2.6, 2.4 + quality * 1.6 + reliability * 0.9 + (rng() - 0.5) * 0.8)) * 10) / 10;
  const names = CONTRACTOR_NAMES[type];
  return {
    name: `${CONTRACTOR_NAMES.first[Math.floor(rng() * CONTRACTOR_NAMES.first.length)]} ${names[Math.floor(rng() * names.length)]}`,
    stars,
    reviews: 4 + Math.floor(rng() * 180),
    priceLevel,
    reliability,
    quality,
  };
}

export interface QuoteDraft {
  declined: boolean;
  declineReason?: string;
  priceNetCents: number;
  durationDays: number;
  arrivesInDays: number;
  validDays: number;
  /** Zahlungsplan in Prozent: Anzahlung, Abschlag, Schlussrechnung */
  plan: [number, number, number];
  warrantyYears: number;
  notes: string;
}

export function draftQuote(seed: string, s: ProjectScope, refCents: number, p: ContractorProfile): QuoteDraft {
  const rng = seededRng('quote', seed);
  const t = PROJECT_TYPES[s.type];
  if (rng() < 0.18) return { declined: true, declineReason: rng() < 0.5 ? 'Unsere Auftragsbücher sind bis auf Weiteres voll.' : 'Für Projekte dieser Größe sind wir leider nicht aufgestellt.', priceNetCents: 0, durationDays: 0, arrivesInDays: 2 + Math.floor(rng() * 4), validDays: 0, plan: [0, 0, 0], warrantyYears: 0, notes: '' };
  const price = Math.round((refCents * p.priceLevel * (0.9 + rng() * 0.2)) / 100) * 100;
  const [dLo, dHi] = t.durationDays;
  const sizeFactor = s.type === 'AUSSTATTUNG' ? 1 : Math.pow(Math.max(1, s.size) / 100, 0.35);
  const duration = Math.max(3, Math.round((dLo + (dHi - dLo) * rng()) * sizeFactor * (1.15 - p.reliability * 0.25)));
  const plans: [number, number, number][] = [
    [30, 40, 30],
    [20, 50, 30],
    [40, 30, 30],
    [0, 60, 40],
  ];
  const plan = plans[Math.floor(rng() * plans.length)];
  const notes = [
    p.quality > 0.8 ? 'Inklusive Bauleitung und Endreinigung.' : 'Entsorgung und Endreinigung werden gesondert berechnet.',
    p.reliability > 0.8 ? 'Fester Fertigstellungstermin mit Vertragsstrafe.' : 'Termine unter Vorbehalt der Materialverfügbarkeit.',
  ].join(' ');
  return { declined: false, priceNetCents: price, durationDays: duration, arrivesInDays: 2 + Math.floor(rng() * 7), validDays: 21 + Math.floor(rng() * 21), plan, warrantyYears: s.type === 'AUSSTATTUNG' ? 2 : 5, notes };
}

/** Nachlass anfragen (einmal je Angebot). */
export function askDiscount(seed: string, p: ContractorProfile, askedBp: number): { result: 'GRANTED' | 'PARTIAL' | 'REFUSED' | 'WITHDRAWN'; grantedBp: number; text: string } {
  const rng = seededRng('discount', seed, askedBp);
  const room = Math.max(0, (p.priceLevel - 0.85) * 10000 * 0.45 + 200); // teurere Anbieter haben mehr Luft
  if (askedBp > room * 2.2 && rng() < 0.35) return { result: 'WITHDRAWN', grantedBp: 0, text: 'Bei diesen Preisvorstellungen ziehen wir unser Angebot zurück. Qualität hat ihren Preis.' };
  if (askedBp <= room && rng() < 0.75) return { result: 'GRANTED', grantedBp: askedBp, text: 'Wir kommen Ihnen entgegen – der Nachlass ist eingerechnet.' };
  const partial = Math.round(Math.min(askedBp, room) * (0.4 + rng() * 0.5) / 50) * 50;
  if (partial >= 100) return { result: 'PARTIAL', grantedBp: partial, text: `Ganz so weit können wir nicht gehen, aber ${(partial / 100).toLocaleString('de-DE')} % Nachlass sind möglich.` };
  return { result: 'REFUSED', grantedBp: 0, text: 'Unser Angebot ist knapp kalkuliert, ein Nachlass ist leider nicht möglich.' };
}

const DELAY_REASONS = ['Lieferengpass beim Material', 'Krankheitsausfall im Bautrupp', 'Schlechtwetterperiode', 'Nachträge nach Bestandsaufnahme', 'Subunternehmer ausgefallen', 'Prüfung durch den Statiker'];

/** Tagesfortschritt eines laufenden Projekts. */
export function buildDay(seed: string, gameDay: number, p: { reliability: number }): { delayDays: number; reason?: string } {
  const rng = seededRng('build', seed, gameDay);
  if (rng() < (1 - p.reliability) * 0.06) {
    return { delayDays: 2 + Math.floor(rng() * 7), reason: DELAY_REASONS[Math.floor(rng() * DELAY_REASONS.length)] };
  }
  return { delayDays: 0 };
}

const DEFECTS = ['Fugen im Bodenbelag nicht sauber ausgeführt', 'Elektroinstallation ohne Prüfprotokoll', 'Feuchtigkeit an einer Außenwand', 'Türen schließen nicht richtig', 'Lüftung zu laut', 'Kalibrierung der Maschinen fehlerhaft'];

export function defectsAtCompletion(seed: string, p: { quality: number }) {
  const rng = seededRng('defects', seed);
  if (rng() >= (1 - p.quality) * 0.9) return [];
  const count = 1 + Math.floor(rng() * 2);
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(DEFECTS[Math.floor(rng() * DEFECTS.length)]);
  return [...new Set(out)];
}

/** Gebühr für den Bauantrag (vereinfacht: 0,5 % der Baukosten, mind. 250 €). */
export function permitFeeCents(costNetCents: number) {
  return Math.max(25_000, Math.round(costNetCents * 0.005 / 100) * 100);
}

export function equipmentUnitHint(industryId: string) {
  const e = industryEconomics(industryId);
  return `je Arbeitsplatz (${e.unitLabel})`;
}
