// Bündelt den Spielserver für den Offline-Modus der EXE zu einer Datei:
//   desktop/local-server/server.mjs  (+ migrations/ für SQLite-Spielstände)
// Voraussetzung: Prisma-Clients sind erzeugt (npm run prisma:generate -w backend).
import { build } from 'esbuild';
import { cpSync, rmSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = join(desktopDir, '..', 'backend');
const outDir = join(desktopDir, 'local-server');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [join(backendDir, 'src/local/entry.ts')],
  outfile: join(outDir, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  minify: true,
  sourcemap: false,
  legalComments: 'external',
  logLevel: 'warning',
  // Einige CommonJS-Abhängigkeiten benötigen require/__dirname im ESM-Bündel.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; import { fileURLToPath as __fu } from 'node:url'; import { dirname as __dn } from 'node:path'; const require = __cr(import.meta.url); const __filename = __fu(import.meta.url); const __dirname = __dn(__filename);",
  },
});

cpSync(join(backendDir, 'prisma/sqlite/migrations'), join(outDir, 'migrations'), { recursive: true });
const mb = (statSync(join(outDir, 'server.mjs')).size / 1024 / 1024).toFixed(1);
console.log(`✔ Offline-Server gebündelt: local-server/server.mjs (${mb} MB) + migrations/`);
