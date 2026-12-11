/**
 * Stammdaten-Seed (idempotent – kann bei jedem Update erneut ausgeführt werden).
 */
import { INDUSTRIES } from '@startup-sim/shared';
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
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
