import { Router } from 'express';
import { GAME_NAME, GAME_VERSION, PROTOCOL_VERSION, type HealthResponse } from '@startup-sim/shared';
import { checkDatabase, prisma } from '../../db.js';
import { clockEngine } from '../../game/clock.js';

export const metaRouter = Router();

metaRouter.get('/health', async (_req, res) => {
  const dbOk = await checkDatabase();
  const body: HealthResponse = {
    status: dbOk ? 'ok' : 'degraded',
    name: GAME_NAME,
    version: GAME_VERSION,
    protocolVersion: PROTOCOL_VERSION,
    database: dbOk ? 'ok' : 'error',
    uptimeSeconds: Math.round(process.uptime()),
    serverTime: new Date().toISOString(),
    worldsRunning: clockEngine.runningCount,
  };
  res.status(dbOk ? 200 : 503).json(body);
});

metaRouter.get('/version', (_req, res) => {
  res.json({ name: GAME_NAME, version: GAME_VERSION, protocolVersion: PROTOCOL_VERSION });
});

metaRouter.get('/industries', async (_req, res) => {
  const industries = await prisma.industry.findMany({
    select: { id: true, name: true, category: true, description: true },
    orderBy: { name: 'asc' },
  });
  res.json({ industries });
});
