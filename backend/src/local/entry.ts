/**
 * Offline-Modus: Einzelspieler-Server, den der Desktop-Client als Hilfsprozess startet.
 *
 * Erwartete Umgebung (setzt der Electron-Hauptprozess):
 *   STARTUP_SIM_DATA_DIR        Ordner für den Spielstand (spielstand.db)
 *   STARTUP_SIM_MIGRATIONS_DIR  Ordner mit den SQLite-Migrationen
 *   JWT_ACCESS_SECRET           dauerhaft gespeichertes Geheimnis dieses PCs
 *   LOCAL_PLAYER_NAME           Anzeigename des Spielers (optional)
 *
 * Der Server lauscht nur auf 127.0.0.1 (zufälliger freier Port) und meldet den Port an
 * den Hauptprozess. Die gesamte Rechenlast liegt damit auf dem PC des Spielers.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

type Parent = { postMessage(msg: unknown): void; on(ev: 'message', cb: (m: unknown) => void): void };
const parent = (process as unknown as { parentPort?: Parent }).parentPort;
const send = (msg: unknown) => (parent ? parent.postMessage(msg) : console.log(JSON.stringify(msg)));

async function main() {
  const dataDir = process.env.STARTUP_SIM_DATA_DIR;
  const migrationsDir = process.env.STARTUP_SIM_MIGRATIONS_DIR;
  if (!dataDir || !migrationsDir) throw new Error('STARTUP_SIM_DATA_DIR und STARTUP_SIM_MIGRATIONS_DIR müssen gesetzt sein.');
  mkdirSync(dataDir, { recursive: true });
  const dbFile = join(dataDir, 'spielstand.db');

  // Feste Einstellungen des Offline-Modus – vor dem Laden der Konfiguration setzen.
  Object.assign(process.env, {
    NODE_ENV: 'production',
    LOCAL_MODE: 'true',
    HOST: '127.0.0.1',
    PORT: process.env.PORT ?? '0',
    DATABASE_URL: `file:${dbFile}`,
    CLOCK_MAX_CATCHUP_DAYS: '0',
    CLOCK_PERSIST_MS: '15000',
    TRUST_PROXY: '0',
    LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
    // Ohne vorgegebenes Geheimnis (z. B. Starttest) ein zufälliges verwenden – der lokale Spieler meldet sich ohnehin automatisch an.
    JWT_ACCESS_SECRET: (process.env.JWT_ACCESS_SECRET?.length ?? 0) >= 32 ? process.env.JWT_ACCESS_SECRET : randomBytes(48).toString('hex'),
  });

  const { applySqliteMigrations } = await import('./sqliteMigrate.js');
  const applied = applySqliteMigrations(dbFile, migrationsDir);
  const { seedReferenceData } = await import('../seedData.js');
  await seedReferenceData(() => undefined);
  const { startServer } = await import('../runtime.js');
  const server = await startServer();
  send({ type: 'ready', port: server.port, migrations: applied, dbFile });

  const stop = async (reason: string) => {
    const force = setTimeout(() => process.exit(0), 8000);
    await server.shutdown(reason).catch(() => undefined);
    clearTimeout(force);
    process.exit(0);
  };
  parent?.on('message', (m) => {
    if ((m as { data?: { type?: string } })?.data?.type === 'shutdown' || (m as { type?: string })?.type === 'shutdown') void stop('desktop');
  });
  process.on('SIGTERM', () => void stop('SIGTERM'));
  process.on('SIGINT', () => void stop('SIGINT'));
}

main().catch((err: Error) => {
  send({ type: 'error', message: err.message, stack: err.stack });
  setTimeout(() => process.exit(1), 200);
});
