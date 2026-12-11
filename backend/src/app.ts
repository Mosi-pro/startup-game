import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { config } from './config.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { isOriginAllowed } from './http/cors.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { worldsRouter } from './modules/worlds/worlds.routes.js';
import { gameRouter } from './modules/game/game.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { metaRouter } from './modules/meta/meta.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    '/api',
    cors({
      origin: (origin, cb) => cb(null, isOriginAllowed(origin)),
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Type', 'X-Client-Version'],
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', metaRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/worlds/:id/game', gameRouter);
  app.use('/api/worlds', worldsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', notFoundHandler);

  // Reiner Spielserver – das Spiel selbst läuft als Windows-App auf den PCs der Spieler.
  app.get('/', (_req, res) => {
    res.type('text/plain; charset=utf-8').send('STARTUP SIMULATOR Spielserver. Bitte mit der Windows-App verbinden.');
  });

  app.use(errorHandler);
  return app;
}
