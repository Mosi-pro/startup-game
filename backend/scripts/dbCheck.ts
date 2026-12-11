/** Prüft die Datenbankverbindung (für install.sh / update.sh). Exit-Code 0 = OK. */
import { prisma } from '../src/db.js';

prisma
  .$queryRawUnsafe<{ v: string }[]>('SELECT VERSION() AS v')
  .then(async (rows) => {
    console.log(`✔ Datenbank erreichbar (MySQL ${rows[0]?.v ?? '?'})`);
    await prisma.$disconnect();
  })
  .catch(async (e: Error) => {
    console.error(`✖ Datenbank nicht erreichbar: ${e.message}`);
    await prisma.$disconnect().catch(() => undefined);
    process.exit(1);
  });
