import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { GAME_NAME, GAME_VERSION } from '@startup-sim/shared';
import { config } from './config.js';
import { logger } from './logger.js';
import { createApp } from './app.js';
import { checkDatabase, prisma } from './db.js';
import { createSocketServer } from './realtime/socket.js';
import { clockEngine } from './game/clock.js';

export interface RunningServer {
  port: number;
  shutdown: (reason: string) => Promise<void>;
}

/** Startet API, Echtzeit und Spielzeit. Wird vom Spielserver und vom Offline-Modus der EXE genutzt. */
export async function startServer(): Promise<RunningServer> {
  if (!(await checkDatabase())) throw new Error('Datenbank nicht erreichbar – Start abgebrochen. DATABASE_URL prüfen.');
  const app = createApp();
  const server = http.createServer(app);
  const io = createSocketServer(server);

  if (config.CLOCK_ENABLED) await clockEngine.start();

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.PORT, config.HOST, () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  logger.info(`${GAME_NAME} v${GAME_VERSION} läuft auf http://${config.HOST}:${port}${config.LOCAL_MODE ? ' (Offline-Modus)' : ''}`);

  let shuttingDown = false;
  const shutdown = async (reason: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ reason }, 'Fahre Server kontrolliert herunter …');
    io.emit('system:notice', { level: 'warning', message: 'Der Server wird neu gestartet. Verbindung wird gleich wiederhergestellt.' });
    server.close();
    io.close();
    await clockEngine.stop();
    await prisma.$disconnect();
  };
  return { port, shutdown };
}
