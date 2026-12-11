/** Einstiegspunkt des Spielservers (systemd-Dienst / npm start). */
import { logger } from './logger.js';
import { startServer } from './runtime.js';

startServer()
  .then(({ shutdown }) => {
    const stop = (signal: string) => {
      const force = setTimeout(() => process.exit(1), 20_000);
      void shutdown(signal).finally(() => {
        clearTimeout(force);
        process.exit(0);
      });
    };
    process.on('SIGINT', () => stop('SIGINT'));
    process.on('SIGTERM', () => stop('SIGTERM'));
  })
  .catch((err) => {
    logger.fatal({ err }, 'Serverstart fehlgeschlagen');
    process.exit(1);
  });
