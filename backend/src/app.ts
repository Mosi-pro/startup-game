import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { config } from './config.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { isOriginAllowed } from './http/cors.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { worldsRouter } from './modules/worlds/worlds.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { metaRouter } from './modules/meta/meta.routes.js';
import { downloadsRouter, downloadsStatic } from './modules/meta/downloads.routes.js';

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
  app.use('/api/downloads', downloadsRouter);
  app.use('/downloads', downloadsStatic());
  app.use('/api/auth', authRouter);
  app.use('/api/worlds', worldsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', notFoundHandler);

  // Optional: Frontend direkt ausliefern (Standard in Produktion ist Nginx).
  if (config.SERVE_FRONTEND_DIR) {
    const dir = path.resolve(config.SERVE_FRONTEND_DIR);
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      app.use(express.static(dir, { index: 'index.html', maxAge: '1h' }));
      app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(dir, 'index.html')));
    }
  }

  app.use(errorHandler);
  return app;
}
