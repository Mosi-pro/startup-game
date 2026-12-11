import http from 'node:http';
import { GAME_NAME, GAME_VERSION } from '@startup-sim/shared';
import { config } from './config.js';
import { logger } from './logger.js';
import { createApp } from './app.js';
import { checkDatabase, prisma } from './db.js';
import { createSocketServer } from './realtime/socket.js';
import { clockEngine } from './game/clock.js';

async function main() {
  if (!(await checkDatabase())) {
    logger.fatal('Datenbank nicht erreichbar – Start abgebrochen. DATABASE_URL prüfen.');
    process.exit(1);
  }
  const app = createApp();
  const server = http.createServer(app);
  const io = createSocketServer(server);

  if (config.CLOCK_ENABLED) await clockEngine.start();

  server.listen(config.PORT, config.HOST, () => {
    logger.info(`${GAME_NAME} v${GAME_VERSION} läuft auf http://${config.HOST}:${config.PORT}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Fahre Server kontrolliert herunter …');
    const force = setTimeout(() => process.exit(1), 20_000);
    io.emit('system:notice', { level: 'warning', message: 'Der Server wird neu gestartet. Verbindung wird gleich wiederhergestellt.' });
    server.close();
    io.close();
    await clockEngine.stop();
    await prisma.$disconnect();
    clearTimeout(force);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Serverstart fehlgeschlagen');
  process.exit(1);
});
