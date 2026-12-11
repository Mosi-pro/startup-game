/**
 * Die 30 Branchen von STARTUP SIMULATOR.
 * Die Kennzahlen sind Basiswerte für die Wirtschaftssimulation (Phase 6/9)
 * und werden in die Tabelle `industries` geseedet.
 *  - grossMarginBp: typische Rohertragsmarge in Basispunkten (10000 = 100 %)
 *  - capitalIntensity: 1 (gering) bis 5 (sehr hoch)
 *  - regulation: 1 (kaum reguliert) bis 5 (stark reguliert)
 *  - marketGrowthBp: jährliches Marktwachstum in Basispunkten
 *  - avgMonthlyWageCents: durchschnittliches Bruttomonatsgehalt
 */
export interface IndustryDefinition {
  id: string;
  name: string;
  category: 'TECH' | 'PRODUKTION' | 'HANDEL' | 'DIENSTLEISTUNG' | 'MOBILITAET' | 'GESUNDHEIT' | 'ENERGIE' | 'LEBENSMITTEL' | 'KREATIV';
  description: string;
  grossMarginBp: number;
  capitalIntensity: 1 | 2 | 3 | 4 | 5;
  regulation: 1 | 2 | 3 | 4 | 5;
  marketGrowthBp: number;
  avgMonthlyWageCents: number;
}

export const INDUSTRIES: IndustryDefinition[] = [
  { id: 'software', name: 'Software & SaaS', category: 'TECH', description: 'Softwareprodukte, Cloud-Dienste und Abonnementmodelle.', grossMarginBp: 7800, capitalIntensity: 2, regulation: 2, marketGrowthBp: 1100, avgMonthlyWageCents: 520000 },
  { id: 'ki', name: 'Künstliche Intelligenz', category: 'TECH', description: 'KI-Modelle, Automatisierung und datengetriebene Dienste.', grossMarginBp: 6500, capitalIntensity: 3, regulation: 3, marketGrowthBp: 2500, avgMonthlyWageCents: 620000 },
  { id: 'it-services', name: 'IT-Dienstleistungen', category: 'TECH', description: 'Systemhaus, IT-Betreuung, Beratung und Integration.', grossMarginBp: 4200, capitalIntensity: 1, regulation: 2, marketGrowthBp: 600, avgMonthlyWageCents: 460000 },
  { id: 'hardware', name: 'Hardware & Elektronik', category: 'TECH', description: 'Elektronische Geräte, Sensorik und Embedded-Systeme.', grossMarginBp: 3500, capitalIntensity: 4, regulation: 3, marketGrowthBp: 500, avgMonthlyWageCents: 480000 },
  { id: 'games', name: 'Games & Unterhaltungssoftware', category: 'KREATIV', description: 'Videospiele, Apps und interaktive Unterhaltung.', grossMarginBp: 7000, capitalIntensity: 2, regulation: 1, marketGrowthBp: 800, avgMonthlyWageCents: 420000 },
  { id: 'ecommerce', name: 'E-Commerce', category: 'HANDEL', description: 'Online-Shops, Marktplätze und Direktvertrieb.', grossMarginBp: 3000, capitalIntensity: 2, regulation: 2, marketGrowthBp: 900, avgMonthlyWageCents: 360000 },
  { id: 'einzelhandel', name: 'Einzelhandel', category: 'HANDEL', description: 'Stationäre Geschäfte und Filialen.', grossMarginBp: 3200, capitalIntensity: 3, regulation: 2, marketGrowthBp: 100, avgMonthlyWageCents: 300000 },
  { id: 'grosshandel', name: 'Großhandel & Import', category: 'HANDEL', description: 'B2B-Handel, Import und Distribution.', grossMarginBp: 1500, capitalIntensity: 3, regulation: 2, marketGrowthBp: 200, avgMonthlyWageCents: 380000 },
  { id: 'konsumgueter', name: 'Konsumgüter & Marken', category: 'HANDEL', description: 'Eigenmarken, Lifestyle- und Haushaltsprodukte.', grossMarginBp: 4500, capitalIntensity: 3, regulation: 2, marketGrowthBp: 300, avgMonthlyWageCents: 380000 },
  { id: 'mode', name: 'Mode & Textil', category: 'KREATIV', description: 'Bekleidung, Accessoires und Textilproduktion.', grossMarginBp: 5500, capitalIntensity: 3, regulation: 2, marketGrowthBp: 200, avgMonthlyWageCents: 320000 },
  { id: 'maschinenbau', name: 'Maschinenbau', category: 'PRODUKTION', description: 'Maschinen, Anlagen und Sondermaschinen.', grossMarginBp: 2800, capitalIntensity: 5, regulation: 3, marketGrowthBp: 200, avgMonthlyWageCents: 500000 },
  { id: 'metall', name: 'Metallverarbeitung', category: 'PRODUKTION', description: 'Fertigung, Zerspanung und Blechbearbeitung.', grossMarginBp: 2400, capitalIntensity: 4, regulation: 3, marketGrowthBp: 100, avgMonthlyWageCents: 400000 },
  { id: 'kunststoff', name: 'Kunststofftechnik', category: 'PRODUKTION', description: 'Spritzguss, 3D-Druck und Kunststoffprodukte.', grossMarginBp: 2600, capitalIntensity: 4, regulation: 3, marketGrowthBp: 300, avgMonthlyWageCents: 380000 },
  { id: 'chemie', name: 'Chemie & Materialien', category: 'PRODUKTION', description: 'Spezialchemie, Beschichtungen und neue Werkstoffe.', grossMarginBp: 3000, capitalIntensity: 5, regulation: 5, marketGrowthBp: 300, avgMonthlyWageCents: 540000 },
  { id: 'bau', name: 'Bau & Handwerk', category: 'DIENSTLEISTUNG', description: 'Bauunternehmen, Ausbau und Handwerksbetriebe.', grossMarginBp: 2200, capitalIntensity: 3, regulation: 4, marketGrowthBp: 200, avgMonthlyWageCents: 360000 },
  { id: 'immobilien', name: 'Immobilien', category: 'DIENSTLEISTUNG', description: 'Vermietung, Projektentwicklung und Verwaltung.', grossMarginBp: 4000, capitalIntensity: 5, regulation: 4, marketGrowthBp: 200, avgMonthlyWageCents: 420000 },
  { id: 'energie', name: 'Erneuerbare Energien', category: 'ENERGIE', description: 'Solar, Wind, Speicher und Energiedienstleistungen.', grossMarginBp: 3200, capitalIntensity: 5, regulation: 4, marketGrowthBp: 1200, avgMonthlyWageCents: 480000 },
  { id: 'umwelt', name: 'Umwelt & Recycling', category: 'ENERGIE', description: 'Kreislaufwirtschaft, Entsorgung und Umwelttechnik.', grossMarginBp: 2800, capitalIntensity: 4, regulation: 4, marketGrowthBp: 700, avgMonthlyWageCents: 380000 },
  { id: 'mobilitaet', name: 'Mobilität & E-Mobility', category: 'MOBILITAET', description: 'Fahrzeuge, Sharing-Dienste und Ladeinfrastruktur.', grossMarginBp: 2500, capitalIntensity: 5, regulation: 4, marketGrowthBp: 900, avgMonthlyWageCents: 470000 },
  { id: 'logistik', name: 'Logistik & Transport', category: 'MOBILITAET', description: 'Spedition, Lagerlogistik und Kurierdienste.', grossMarginBp: 1800, capitalIntensity: 4, regulation: 3, marketGrowthBp: 400, avgMonthlyWageCents: 330000 },
  { id: 'wassersport', name: 'Wassersport & Maritimes', category: 'MOBILITAET', description: 'Boote, maritime Technik und Sicherheitsprodukte.', grossMarginBp: 3500, capitalIntensity: 4, regulation: 3, marketGrowthBp: 400, avgMonthlyWageCents: 400000 },
  { id: 'gesundheit', name: 'Gesundheit & Pflege', category: 'GESUNDHEIT', description: 'Pflegedienste, Praxen und Gesundheitsangebote.', grossMarginBp: 2500, capitalIntensity: 3, regulation: 5, marketGrowthBp: 500, avgMonthlyWageCents: 380000 },
  { id: 'medtech', name: 'Medizintechnik', category: 'GESUNDHEIT', description: 'Medizinprodukte, Diagnostik und Digital Health.', grossMarginBp: 5500, capitalIntensity: 4, regulation: 5, marketGrowthBp: 700, avgMonthlyWageCents: 560000 },
  { id: 'fitness', name: 'Fitness & Sport', category: 'GESUNDHEIT', description: 'Studios, Sportartikel und Trainingsangebote.', grossMarginBp: 4000, capitalIntensity: 3, regulation: 2, marketGrowthBp: 400, avgMonthlyWageCents: 300000 },
  { id: 'lebensmittel', name: 'Lebensmittelproduktion', category: 'LEBENSMITTEL', description: 'Herstellung und Verarbeitung von Lebensmitteln.', grossMarginBp: 2800, capitalIntensity: 4, regulation: 5, marketGrowthBp: 200, avgMonthlyWageCents: 320000 },
  { id: 'gastronomie', name: 'Gastronomie', category: 'LEBENSMITTEL', description: 'Restaurants, Cafés, Catering und Lieferdienste.', grossMarginBp: 6500, capitalIntensity: 3, regulation: 4, marketGrowthBp: 200, avgMonthlyWageCents: 270000 },
  { id: 'landwirtschaft', name: 'Landwirtschaft & AgriTech', category: 'LEBENSMITTEL', description: 'Agrarbetriebe, Vertical Farming und Agrartechnik.', grossMarginBp: 2200, capitalIntensity: 4, regulation: 4, marketGrowthBp: 300, avgMonthlyWageCents: 300000 },
  { id: 'tourismus', name: 'Tourismus & Hotellerie', category: 'DIENSTLEISTUNG', description: 'Hotels, Reiseveranstalter und Freizeitangebote.', grossMarginBp: 3500, capitalIntensity: 4, regulation: 3, marketGrowthBp: 400, avgMonthlyWageCents: 290000 },
  { id: 'beratung', name: 'Beratung & Agentur', category: 'DIENSTLEISTUNG', description: 'Unternehmensberatung, Marketing- und Designagenturen.', grossMarginBp: 5500, capitalIntensity: 1, regulation: 1, marketGrowthBp: 400, avgMonthlyWageCents: 450000 },
  { id: 'bildung', name: 'Bildung & EdTech', category: 'DIENSTLEISTUNG', description: 'Weiterbildung, Lernplattformen und Schulungen.', grossMarginBp: 6000, capitalIntensity: 2, regulation: 3, marketGrowthBp: 700, avgMonthlyWageCents: 380000 },
];

if (INDUSTRIES.length !== 30) {
  throw new Error(`Es müssen genau 30 Branchen definiert sein (aktuell ${INDUSTRIES.length}).`);
}
