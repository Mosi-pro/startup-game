/** Legt einen SQLite-Spielstand an bzw. aktualisiert ihn (Migrationen + Stammdaten). DATABASE_URL=file:… */
import { join } from 'node:path';
import { config } from '../src/config.js';
import { applySqliteMigrations, sqlitePathFromUrl } from '../src/local/sqliteMigrate.js';

if (!config.DATABASE_URL.startsWith('file:')) {
  console.error('DATABASE_URL muss mit file: beginnen');
  process.exit(2);
}
const applied = applySqliteMigrations(sqlitePathFromUrl(config.DATABASE_URL), join(import.meta.dirname, '..', 'prisma', 'sqlite', 'migrations'));
console.log(`✔ SQLite-Migrationen: ${applied.length ? applied.join(', ') : 'aktuell'}`);
const { seedReferenceData } = await import('../src/seedData.js');
const { prisma } = await import('../src/db.js');
await seedReferenceData();
await prisma.$disconnect();
