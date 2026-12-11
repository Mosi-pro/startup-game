/**
 * Stammdaten-Seed (idempotent – kann bei jedem Update erneut ausgeführt werden).
 */
import { prisma } from '../src/db.js';
import { seedReferenceData } from '../src/seedData.js';

seedReferenceData()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
