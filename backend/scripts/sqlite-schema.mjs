// Erzeugt aus prisma/schema.prisma (MySQL) das gleichwertige SQLite-Schema für den
// Offline-Modus des Desktop-Clients: prisma/sqlite/schema.prisma
// Nur Datenbank-spezifische Attribute (@db.*) werden entfernt – die Modelle sind identisch,
// damit beide generierten Clients dieselbe Schnittstelle haben.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'prisma/schema.prisma'), 'utf8');

let out = src
  .replace(/provider\s*=\s*"mysql"/, 'provider = "sqlite"')
  .replace(/output\s*=\s*"\.\.\/src\/generated\/prisma"/, 'output       = "../../src/generated/prisma-sqlite"')
  .replace(/\s@db\.[A-Za-z]+(\([^)]*\))?/g, '');

if (!out.includes('provider = "sqlite"') || !out.includes('prisma-sqlite')) {
  throw new Error('sqlite-schema: Generator- oder Datasource-Block nicht gefunden');
}
out = `// AUTOMATISCH ERZEUGT aus ../schema.prisma (scripts/sqlite-schema.mjs) – nicht bearbeiten.\n${out}`;
mkdirSync(join(root, 'prisma/sqlite'), { recursive: true });
writeFileSync(join(root, 'prisma/sqlite/schema.prisma'), out);
console.log('✔ prisma/sqlite/schema.prisma erzeugt');
