/**
 * Stammdaten (Branchen, Bundesländer, Städte) – idempotent, bei jedem Start/Update ausführbar.
 * Wird vom Seed-Skript (Server) und beim Start des Offline-Modus (Desktop) verwendet.
 */
import { CITIES, INDUSTRIES, REGIONS } from '@startup-sim/shared';
import { prisma } from './db.js';

export async function seedReferenceData(log: (msg: string) => void = console.log) {
  for (const i of INDUSTRIES) {
    const data = {
      name: i.name,
      category: i.category,
      description: i.description,
      grossMarginBp: i.grossMarginBp,
      capitalIntensity: i.capitalIntensity,
      regulation: i.regulation,
      marketGrowthBp: i.marketGrowthBp,
      avgMonthlyWageCents: BigInt(i.avgMonthlyWageCents),
    };
    await prisma.industry.upsert({ where: { id: i.id }, create: { id: i.id, ...data }, update: data });
  }
  log(`✔ ${INDUSTRIES.length} Branchen gespeichert`);
  for (const r of REGIONS) {
    await prisma.region.upsert({ where: { id: r.id }, create: { id: r.id, name: r.name, country: 'DE' }, update: { name: r.name } });
  }
  for (const c of CITIES) {
    const data = {
      regionId: c.regionId,
      name: c.name,
      latitude: c.latitude,
      longitude: c.longitude,
      population: c.population,
      purchasingPower: c.purchasingPower,
      rentIndex: c.rentIndex,
      wageIndex: c.wageIndex,
      tradeTaxRate: c.tradeTaxRate,
      tradeRegFeeCents: c.tradeRegFeeCents,
    };
    await prisma.city.upsert({ where: { id: c.id }, create: { id: c.id, ...data }, update: data });
  }
  log(`✔ ${REGIONS.length} Bundesländer, ${CITIES.length} Städte gespeichert`);
}

