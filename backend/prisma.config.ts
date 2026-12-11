import dotenv from 'dotenv';

dotenv.config({ quiet: true });
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // `prisma generate` (z. B. im CI/Windows-Build) benötigt keine echte Datenbank.
    // Migrationen schlagen mit dem Platzhalter bewusst und deutlich fehl.
    url: process.env.DATABASE_URL ?? 'mysql://unset:unset@127.0.0.1:3306/DATABASE_URL_NOT_SET',
  },
});
