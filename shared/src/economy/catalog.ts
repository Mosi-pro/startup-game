/**
 * Wirtschaftsdaten der Branchen und Städte (Stammdaten für den Seed und die App).
 */
export interface IndustryEconomics {
  /** typischer Nettopreis je Verkauf/Auftrag in Cent */
  ticketCents: number;
  /** USt-Satz in Basispunkten */
  vatRateBp: number;
  /** steuerfreie Umsätze (§ 4 UStG) – dann auch kein Vorsteuerabzug */
  vatExempt?: boolean;
  /** Verkäufe je Tag, die ein Gründer allein schafft (× 100) */
  capacityX100: number;
  unitLabel: string;
  weekend: 'closed' | 'normal' | 'peak';
}

export const INDUSTRY_ECONOMICS: Record<string, IndustryEconomics> = {
  software: { ticketCents: 29_000, vatRateBp: 1900, capacityX100: 300, unitLabel: 'Lizenz', weekend: 'normal' },
  ki: { ticketCents: 120_000, vatRateBp: 1900, capacityX100: 100, unitLabel: 'Projekttag', weekend: 'closed' },
  'it-services': { ticketCents: 68_000, vatRateBp: 1900, capacityX100: 100, unitLabel: 'Einsatztag', weekend: 'closed' },
  hardware: { ticketCents: 24_000, vatRateBp: 1900, capacityX100: 400, unitLabel: 'Gerät', weekend: 'normal' },
  games: { ticketCents: 2_500, vatRateBp: 1900, capacityX100: 6000, unitLabel: 'Verkauf', weekend: 'peak' },
  ecommerce: { ticketCents: 4_500, vatRateBp: 1900, capacityX100: 3000, unitLabel: 'Bestellung', weekend: 'peak' },
  einzelhandel: { ticketCents: 3_500, vatRateBp: 1900, capacityX100: 4000, unitLabel: 'Einkauf', weekend: 'peak' },
  grosshandel: { ticketCents: 180_000, vatRateBp: 1900, capacityX100: 100, unitLabel: 'Lieferung', weekend: 'closed' },
  konsumgueter: { ticketCents: 2_800, vatRateBp: 1900, capacityX100: 5000, unitLabel: 'Verkauf', weekend: 'normal' },
  mode: { ticketCents: 6_000, vatRateBp: 1900, capacityX100: 2000, unitLabel: 'Artikel', weekend: 'peak' },
  maschinenbau: { ticketCents: 1_800_000, vatRateBp: 1900, capacityX100: 5, unitLabel: 'Maschine', weekend: 'closed' },
  metall: { ticketCents: 240_000, vatRateBp: 1900, capacityX100: 50, unitLabel: 'Fertigungsauftrag', weekend: 'closed' },
  kunststoff: { ticketCents: 90_000, vatRateBp: 1900, capacityX100: 100, unitLabel: 'Serie', weekend: 'closed' },
  chemie: { ticketCents: 350_000, vatRateBp: 1900, capacityX100: 30, unitLabel: 'Charge', weekend: 'closed' },
  bau: { ticketCents: 280_000, vatRateBp: 1900, capacityX100: 40, unitLabel: 'Bauauftrag', weekend: 'closed' },
  immobilien: { ticketCents: 320_000, vatRateBp: 1900, capacityX100: 15, unitLabel: 'Vermittlung', weekend: 'normal' },
  energie: { ticketCents: 950_000, vatRateBp: 0, capacityX100: 10, unitLabel: 'PV-Anlage', weekend: 'closed' },
  umwelt: { ticketCents: 45_000, vatRateBp: 1900, capacityX100: 200, unitLabel: 'Entsorgungsauftrag', weekend: 'closed' },
  mobilitaet: { ticketCents: 18_000, vatRateBp: 1900, capacityX100: 400, unitLabel: 'Service', weekend: 'normal' },
  logistik: { ticketCents: 32_000, vatRateBp: 1900, capacityX100: 200, unitLabel: 'Tour', weekend: 'closed' },
  wassersport: { ticketCents: 8_500, vatRateBp: 1900, capacityX100: 800, unitLabel: 'Kurs/Verleih', weekend: 'peak' },
  gesundheit: { ticketCents: 7_500, vatRateBp: 0, vatExempt: true, capacityX100: 800, unitLabel: 'Behandlung', weekend: 'closed' },
  medtech: { ticketCents: 150_000, vatRateBp: 1900, capacityX100: 50, unitLabel: 'Gerät', weekend: 'closed' },
  fitness: { ticketCents: 3_900, vatRateBp: 1900, capacityX100: 3000, unitLabel: 'Mitgliedsmonat', weekend: 'normal' },
  lebensmittel: { ticketCents: 900, vatRateBp: 700, capacityX100: 15000, unitLabel: 'Packung', weekend: 'normal' },
  gastronomie: { ticketCents: 2_400, vatRateBp: 700, capacityX100: 6000, unitLabel: 'Gast', weekend: 'peak' },
  landwirtschaft: { ticketCents: 1_400, vatRateBp: 700, capacityX100: 8000, unitLabel: 'Lieferung', weekend: 'normal' },
  tourismus: { ticketCents: 11_000, vatRateBp: 700, capacityX100: 1200, unitLabel: 'Übernachtung', weekend: 'peak' },
  beratung: { ticketCents: 95_000, vatRateBp: 1900, capacityX100: 100, unitLabel: 'Beratertag', weekend: 'closed' },
  bildung: { ticketCents: 29_000, vatRateBp: 1900, capacityX100: 400, unitLabel: 'Kursplatz', weekend: 'normal' },
};

export function industryEconomics(industryId: string): IndustryEconomics {
  const e = INDUSTRY_ECONOMICS[industryId];
  if (!e) throw new Error(`Unbekannte Branche: ${industryId}`);
  return e;
}

export interface CityDefinition {
  id: string;
  name: string;
  regionId: string;
  population: number;
  purchasingPower: number;
  rentIndex: number;
  wageIndex: number;
  /** Gewerbesteuer-Hebesatz in % (Stand 2025, gerundet) */
  tradeTaxRate: number;
  tradeRegFeeCents: number;
  latitude: number;
  longitude: number;
}

export const REGIONS: { id: string; name: string }[] = [
  { id: 'BE', name: 'Berlin' },
  { id: 'HH', name: 'Hamburg' },
  { id: 'BY', name: 'Bayern' },
  { id: 'NW', name: 'Nordrhein-Westfalen' },
  { id: 'HE', name: 'Hessen' },
  { id: 'BW', name: 'Baden-Württemberg' },
  { id: 'SN', name: 'Sachsen' },
  { id: 'NI', name: 'Niedersachsen' },
  { id: 'HB', name: 'Bremen' },
  { id: 'SH', name: 'Schleswig-Holstein' },
  { id: 'RP', name: 'Rheinland-Pfalz' },
  { id: 'MV', name: 'Mecklenburg-Vorpommern' },
  { id: 'TH', name: 'Thüringen' },
  { id: 'BB', name: 'Brandenburg' },
];

export const CITIES: CityDefinition[] = [
  { id: 'berlin', name: 'Berlin', regionId: 'BE', population: 3_780_000, purchasingPower: 94, rentIndex: 125, wageIndex: 103, tradeTaxRate: 410, tradeRegFeeCents: 2600, latitude: 52.52, longitude: 13.405 },
  { id: 'hamburg', name: 'Hamburg', regionId: 'HH', population: 1_910_000, purchasingPower: 111, rentIndex: 130, wageIndex: 110, tradeTaxRate: 470, tradeRegFeeCents: 2000, latitude: 53.551, longitude: 9.993 },
  { id: 'muenchen', name: 'München', regionId: 'BY', population: 1_510_000, purchasingPower: 132, rentIndex: 175, wageIndex: 120, tradeTaxRate: 490, tradeRegFeeCents: 4500, latitude: 48.137, longitude: 11.575 },
  { id: 'koeln', name: 'Köln', regionId: 'NW', population: 1_090_000, purchasingPower: 104, rentIndex: 125, wageIndex: 106, tradeTaxRate: 475, tradeRegFeeCents: 3300, latitude: 50.937, longitude: 6.96 },
  { id: 'frankfurt', name: 'Frankfurt am Main', regionId: 'HE', population: 775_000, purchasingPower: 111, rentIndex: 150, wageIndex: 118, tradeTaxRate: 460, tradeRegFeeCents: 2500, latitude: 50.11, longitude: 8.682 },
  { id: 'stuttgart', name: 'Stuttgart', regionId: 'BW', population: 633_000, purchasingPower: 115, rentIndex: 145, wageIndex: 119, tradeTaxRate: 420, tradeRegFeeCents: 3000, latitude: 48.776, longitude: 9.183 },
  { id: 'duesseldorf', name: 'Düsseldorf', regionId: 'NW', population: 631_000, purchasingPower: 114, rentIndex: 135, wageIndex: 114, tradeTaxRate: 440, tradeRegFeeCents: 2600, latitude: 51.227, longitude: 6.774 },
  { id: 'leipzig', name: 'Leipzig', regionId: 'SN', population: 619_000, purchasingPower: 87, rentIndex: 90, wageIndex: 88, tradeTaxRate: 460, tradeRegFeeCents: 2000, latitude: 51.34, longitude: 12.375 },
  { id: 'dortmund', name: 'Dortmund', regionId: 'NW', population: 595_000, purchasingPower: 92, rentIndex: 95, wageIndex: 98, tradeTaxRate: 485, tradeRegFeeCents: 2600, latitude: 51.514, longitude: 7.468 },
  { id: 'essen', name: 'Essen', regionId: 'NW', population: 584_000, purchasingPower: 95, rentIndex: 95, wageIndex: 100, tradeTaxRate: 480, tradeRegFeeCents: 2800, latitude: 51.456, longitude: 7.012 },
  { id: 'bremen', name: 'Bremen', regionId: 'HB', population: 577_000, purchasingPower: 96, rentIndex: 105, wageIndex: 101, tradeTaxRate: 470, tradeRegFeeCents: 2500, latitude: 53.079, longitude: 8.802 },
  { id: 'dresden', name: 'Dresden', regionId: 'SN', population: 566_000, purchasingPower: 90, rentIndex: 92, wageIndex: 90, tradeTaxRate: 450, tradeRegFeeCents: 2000, latitude: 51.05, longitude: 13.737 },
  { id: 'hannover', name: 'Hannover', regionId: 'NI', population: 548_000, purchasingPower: 99, rentIndex: 110, wageIndex: 104, tradeTaxRate: 480, tradeRegFeeCents: 2600, latitude: 52.375, longitude: 9.732 },
  { id: 'nuernberg', name: 'Nürnberg', regionId: 'BY', population: 526_000, purchasingPower: 104, rentIndex: 115, wageIndex: 103, tradeTaxRate: 467, tradeRegFeeCents: 3500, latitude: 49.452, longitude: 11.077 },
  { id: 'kiel', name: 'Kiel', regionId: 'SH', population: 248_000, purchasingPower: 93, rentIndex: 100, wageIndex: 95, tradeTaxRate: 450, tradeRegFeeCents: 2500, latitude: 54.323, longitude: 10.123 },
  { id: 'mainz', name: 'Mainz', regionId: 'RP', population: 220_000, purchasingPower: 107, rentIndex: 125, wageIndex: 108, tradeTaxRate: 310, tradeRegFeeCents: 3000, latitude: 49.993, longitude: 8.247 },
  { id: 'rostock', name: 'Rostock', regionId: 'MV', population: 210_000, purchasingPower: 85, rentIndex: 90, wageIndex: 86, tradeTaxRate: 465, tradeRegFeeCents: 2000, latitude: 54.092, longitude: 12.099 },
  { id: 'erfurt', name: 'Erfurt', regionId: 'TH', population: 215_000, purchasingPower: 86, rentIndex: 85, wageIndex: 86, tradeTaxRate: 470, tradeRegFeeCents: 2000, latitude: 50.984, longitude: 11.029 },
  { id: 'potsdam', name: 'Potsdam', regionId: 'BB', population: 185_000, purchasingPower: 100, rentIndex: 115, wageIndex: 98, tradeTaxRate: 450, tradeRegFeeCents: 2600, latitude: 52.391, longitude: 13.065 },
  { id: 'monheim', name: 'Monheim am Rhein', regionId: 'NW', population: 41_000, purchasingPower: 108, rentIndex: 100, wageIndex: 105, tradeTaxRate: 250, tradeRegFeeCents: 2000, latitude: 51.092, longitude: 6.887 },
];
