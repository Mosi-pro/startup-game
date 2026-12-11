import { Router } from 'express';
import { adminUpdateUserSchema, updateWorldStatusSchema } from '@startup-sim/shared';
import { prisma } from '../../db.js';
import { forbidden, notFound, parseBody } from '../../http/errors.js';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { revokeAllSessions, toUserDto } from '../auth/auth.service.js';
import { audit } from '../../audit.js';
import { clockEngine } from '../../game/clock.js';
import { totalOnline } from '../../realtime/presence.js';
import { setWorldStatus, toSummary } from '../worlds/worlds.service.js';
import { bus } from '../../realtime/bus.js';
import { listDayHandlers } from '../../game/dayHandlers.js';

/** Alle Admin-Endpunkte sind serverseitig geschützt (mind. MODERATOR lesend, ADMIN schreibend). */
export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole('MODERATOR'));

adminRouter.get('/overview', async (_req, res) => {
  const [users, worlds, activeWorlds, sessions, companies] = await Promise.all([
    prisma.user.count(),
    prisma.world.count(),
    prisma.world.count({ where: { status: 'ACTIVE' } }),
    prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.company.count(),
  ]);
  res.json({
    users,
    worlds,
    activeWorlds,
    runningClocks: clockEngine.runningCount,
    activeSessions: sessions,
    companies,
    onlineUsers: totalOnline(),
    uptimeSeconds: Math.round(process.uptime()),
    memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    nodeVersion: process.version,
    dayHandlers: listDayHandlers(),
  });
});

adminRouter.get('/users', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const users = await prisma.user.findMany({
    where: q ? { OR: [{ email: { contains: q } }, { username: { contains: q } }, { displayName: { contains: q } }] } : undefined,
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  res.json({ users: users.map(toUserDto) });
});

adminRouter.patch('/users/:id', requireRole('ADMIN'), async (req, res) => {
  const input = parseBody(adminUpdateUserSchema, req.body);
  if (req.params.id === req.auth!.userId && (input.role && input.role !== 'ADMIN' || input.status === 'BANNED')) {
    throw forbidden('Du kannst dich nicht selbst herabstufen oder sperren.');
  }
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) throw notFound('Benutzer nicht gefunden.');
  const updated = await prisma.user.update({ where: { id: user.id }, data: input });
  if (input.status === 'BANNED' || (input.role && input.role !== user.role)) {
    await revokeAllSessions(user.id);
    if (input.status === 'BANNED') bus.emit('userBanned', user.id);
  }
  await audit('admin.user_update', { userId: req.auth!.userId, ip: req.ip, details: { target: user.id, ...input } });
  res.json({ user: toUserDto(updated) });
});

adminRouter.get('/worlds', async (_req, res) => {
  const worlds = await prisma.world.findMany({
    include: { owner: { select: { id: true, username: true, displayName: true } }, _count: { select: { members: true } } },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  res.json({ worlds: worlds.map((w) => toSummary(w, null)) });
});

adminRouter.patch('/worlds/:id/status', requireRole('ADMIN'), async (req, res) => {
  const { status } = parseBody(updateWorldStatusSchema, req.body);
  await setWorldStatus(req.auth!, req.params.id, status);
  await audit('admin.world_status', { userId: req.auth!.userId, worldId: req.params.id, ip: req.ip, details: { status } });
  res.json({ ok: true });
});

adminRouter.get('/audit-logs', async (req, res) => {
  const action = typeof req.query.action === 'string' ? req.query.action : undefined;
  const logs = await prisma.auditLog.findMany({
    where: action ? { action: { startsWith: action } } : undefined,
    include: { user: { select: { username: true } }, world: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  res.json({
    logs: logs.map((l) => ({
      id: l.id,
      action: l.action,
      username: l.user?.username ?? null,
      worldName: l.world?.name ?? null,
      details: l.details,
      ipAddress: l.ipAddress,
      createdAt: l.createdAt.toISOString(),
    })),
  });
});
