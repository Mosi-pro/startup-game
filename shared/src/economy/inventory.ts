/**
 * Einkauf & Lager: Lieferanten, Bestellungen, Mengenrabatt, Lieferzeit, Zahlungsziel,
 * Lagerbestand, Verderb und Inventur. Gilt für Branchen, die Ware oder Material einkaufen.
 */
import { industryEconomics } from './catalog.js';
import { seededRng } from './rng.js';

/** Branchen mit Warenlager (Handel, Produktion, Lebensmittel, Geräte). */
export const STOCKED_INDUSTRIES = ['hardware', 'ecommerce', 'einzelhandel', 'grosshandel', 'konsumgueter', 'mode', 'maschinenbau', 'metall', 'kunststoff', 'chemie', 'lebensmittel', 'gastronomie', 'medtech'] as const;
export const usesInventory = (industryId: string) => (STOCKED_INDUSTRIES as readonly string[]).includes(industryId);

/** Täglicher Verderb (Anteil des Bestands) bei verderblicher Ware. */
export const SPOILAGE_PER_DAY: Record<string, number> = { gastronomie: 0.015, lebensmittel: 0.006 };

/** Bezeichnung einer Lagereinheit (Ware bzw. Material für einen Verkauf). */
export function stockUnitLabel(industryId: string) {
  return `Ware für 1 ${industryEconomics(industryId).unitLabel}`;
}

export type SupplierKind = 'GROSSHANDEL' | 'HERSTELLER' | 'IMPORT' | 'REGIONAL';

export interface Supplier {
  key: string;
  name: string;
  kind: SupplierKind;
  kindLabel: string;
  /** Preisfaktor gegenüber dem üblichen Einkaufspreis */
  priceFactor: number;
  minOrderUnits: number;
  leadDays: [number, number];
  /** 0 = Vorkasse */
  paymentDays: number;
  /** Wahrscheinlichkeit pünktlicher und vollständiger Lieferung */
  reliability: number;
  /** Warenqualität 0–100 (wirkt auf Ruf und Retouren) */
  quality: number;
  /** Mengenrabatt: ab Stückzahl → Rabatt in Basispunkten */
  tiers: { fromUnits: number; bp: number }[];
  note: string;
}

const KIND_LABEL: Record<SupplierKind, string> = {
  GROSSHANDEL: 'Großhändler',
  HERSTELLER: 'Hersteller (direkt)',
  IMPORT: 'Importeur',
  REGIONAL: 'Regionaler Händler',
};
const NAMES: Record<SupplierKind, string[]> = {
  GROSSHANDEL: ['Brenner Großhandel GmbH', 'Nordlicht Handelskontor', 'Kessler & Söhne KG', 'Union Versorgung AG'],
  HERSTELLER: ['Weidmann Werke GmbH', 'Tauber Manufaktur', 'Rheinwerk Produktion', 'Alpenform GmbH'],
  IMPORT: ['Eurasia Trading GmbH', 'Pacific Import Kontor', 'Bosporus Handels GmbH', 'Global Source Imports'],
  REGIONAL: ['Hofmann Regionalhandel', 'Lindner Lieferdienst', 'Becker Fachhandel', 'Stadtlager Schulz'],
};

/** Vier Lieferanten für Branche und Stadt (deterministisch, ändert sich nicht). */
export function suppliersFor(worldId: string, industryId: string, cityId: string): Supplier[] {
  const kinds: SupplierKind[] = ['GROSSHANDEL', 'HERSTELLER', 'IMPORT', 'REGIONAL'];
  const cap = industryEconomics(industryId).capacityX100 / 100;
  return kinds.map((kind, i) => {
    const r = seededRng('supplier', worldId, industryId, cityId, kind);
    const name = NAMES[kind][Math.floor(r() * NAMES[kind].length)];
    const base = { GROSSHANDEL: [1.0, 1.06], HERSTELLER: [0.82, 0.9], IMPORT: [0.7, 0.8], REGIONAL: [1.1, 1.22] }[kind];
    const priceFactor = Math.round((base[0] + r() * (base[1] - base[0])) * 100) / 100;
    const minDays = { GROSSHANDEL: 4, HERSTELLER: 25, IMPORT: 60, REGIONAL: 1 }[kind];
    const minOrderUnits = Math.max(1, Math.round(cap * minDays));
    const leadDays: [number, number] = { GROSSHANDEL: [2, 4], HERSTELLER: [7, 14], IMPORT: [28, 49], REGIONAL: [1, 2] }[kind] as [number, number];
    const paymentDays = { GROSSHANDEL: 14, HERSTELLER: 30, IMPORT: 0, REGIONAL: 7 }[kind];
    const reliability = Math.round(({ GROSSHANDEL: 0.94, HERSTELLER: 0.9, IMPORT: 0.72, REGIONAL: 0.97 }[kind] + (r() - 0.5) * 0.06) * 100) / 100;
    const quality = Math.round({ GROSSHANDEL: 70, HERSTELLER: 82, IMPORT: 55, REGIONAL: 76 }[kind] + (r() - 0.5) * 16);
    const tiers =
      kind === 'REGIONAL'
        ? []
        : [
            { fromUnits: minOrderUnits * 3, bp: 300 },
            { fromUnits: minOrderUnits * 8, bp: kind === 'IMPORT' ? 600 : 700 },
          ];
    const note = {
      GROSSHANDEL: 'Breites Sortiment, schnelle Lieferung, Zahlungsziel 14 Tage.',
      HERSTELLER: 'Günstig ab Werk, aber große Mindestmengen und längere Lieferzeit.',
      IMPORT: 'Sehr günstig, aber Vorkasse, lange Seefracht und schwankende Qualität.',
      REGIONAL: 'Teuer, dafür kleine Mengen und Lieferung am nächsten Tag.',
    }[kind];
    return { key: `S${i + 1}`, name, kind, kindLabel: KIND_LABEL[kind], priceFactor, minOrderUnits, leadDays, paymentDays, reliability, quality, tiers, note };
  });
}

export function supplierByKey(worldId: string, industryId: string, cityId: string, key: string) {
  return suppliersFor(worldId, industryId, cityId).find((s) => s.key === key) ?? null;
}

/** Einkaufspreis je Einheit (netto) bei einer Bestellmenge. */
export function purchaseUnitCents(baseUnitCostCents: number, s: Supplier, units: number) {
  const tier = [...s.tiers].reverse().find((t) => units >= t.fromUnits);
  return Math.max(1, Math.round(baseUnitCostCents * s.priceFactor * (1 - (tier?.bp ?? 0) / 10000)));
}

export function discountBpFor(s: Supplier, units: number) {
  return [...s.tiers].reverse().find((t) => units >= t.fromUnits)?.bp ?? 0;
}

/** Ablauf einer Lieferung (deterministisch je Bestellung). */
export function deliveryPlan(orderId: string, s: Supplier, orderedGameDay: number) {
  const r = seededRng('delivery', orderId);
  const lead = s.leadDays[0] + Math.floor(r() * (s.leadDays[1] - s.leadDays[0] + 1));
  const late = r() > s.reliability;
  const delay = late ? 2 + Math.floor(r() * (s.kind === 'IMPORT' ? 20 : 6)) : 0;
  // Teillieferung bei Unzuverlässigkeit
  const partialShare = late && r() < 0.4 ? 0.5 + Math.round(r() * 4) / 10 : 1;
  return { expectedGameDay: orderedGameDay + lead, actualGameDay: orderedGameDay + lead + delay, delayDays: delay, partialShare };
}

/** Inventurdifferenz (Schwund, Bruch, Diebstahl) zum Jahresende. */
export function shrinkageShare(seed: string, industryId: string) {
  const r = seededRng('inventur', seed);
  const base = industryId === 'einzelhandel' || industryId === 'mode' ? 0.012 : 0.006;
  return Math.round(base * (0.5 + r() * 1.5) * 10000) / 10000;
}

/** Vorschlag für automatische Nachbestellung: Meldebestand und Bestellmenge in Tagen Kapazität. */
export function reorderSuggestion(industryId: string, capacityFactor: number, s: Supplier) {
  const perDay = (industryEconomics(industryId).capacityX100 / 100) * Math.max(1, capacityFactor);
  const lead = s.leadDays[1];
  const point = Math.max(1, Math.ceil(perDay * (lead + 3)));
  const qty = Math.max(s.minOrderUnits, Math.ceil(perDay * 14));
  return { point, qty };
}
