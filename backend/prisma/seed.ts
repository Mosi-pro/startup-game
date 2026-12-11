/**
 * Stammdaten-Seed (idempotent – kann bei jedem Update erneut ausgeführt werden).
 */
import { CITIES, INDUSTRIES, REGIONS } from '@startup-sim/shared';
import { prisma } from '../src/db.js';

async function main() {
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
  console.log(`✔ ${INDUSTRIES.length} Branchen gespeichert`);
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
  console.log(`✔ ${REGIONS.length} Bundesländer, ${CITIES.length} Städte gespeichert`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
