import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { changePasswordSchema, loginSchema, refreshSchema, registerSchema } from '@startup-sim/shared';
import { parseBody } from '../../http/errors.js';
import { prisma } from '../../db.js';
import { audit } from '../../audit.js';
import { changePassword, createSessionForNewUser, localLogin, login, refresh, registerUser, revokeSession, toUserDto } from './auth.service.js';
import { requireAuth } from './middleware.js';
import { config } from '../../config.js';

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.NODE_ENV === 'test' ? 10_000 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Zu viele Versuche. Bitte später erneut versuchen.' } },
});

function clientTypeOf(req: { headers: Record<string, unknown> }): 'WEB' | 'DESKTOP' {
  return req.headers['x-client-type'] === 'DESKTOP' ? 'DESKTOP' : 'WEB';
}

authRouter.post('/register', authLimiter, async (req, res) => {
  const input = parseBody(registerSchema, req.body);
  const user = await registerUser(input);
  await audit('auth.register', { userId: user.id, ip: req.ip });
  const result = await createSessionForNewUser(user, { clientType: clientTypeOf(req), userAgent: req.get('user-agent'), ip: req.ip });
  res.status(201).json(result);
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const input = parseBody(loginSchema, req.body);
  const result = await login(input, { userAgent: req.get('user-agent'), ip: req.ip });
  await audit('auth.login', { userId: result.user.id, ip: req.ip, details: { clientType: input.clientType } });
  res.json(result);
});

/**
 * Offline-Modus: automatische Anmeldung des lokalen Spielers (ohne Passwort).
 * Nur verfügbar, wenn der Server als lokaler Einzelspieler-Server auf 127.0.0.1 läuft.
 */
authRouter.post('/local', async (req, res) => {
  if (!config.LOCAL_MODE || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Nicht verfügbar.' } });
    return;
  }
  res.json(await localLogin({ clientType: 'DESKTOP', userAgent: req.get('user-agent'), ip: req.ip }));
});

authRouter.post('/refresh', authLimiter, async (req, res) => {
  const { refreshToken } = parseBody(refreshSchema, req.body);
  res.json(await refresh(refreshToken));
});

authRouter.post('/logout', requireAuth, async (req, res) => {
  await revokeSession(req.auth!.sessionId);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId } });
  res.json({ user: toUserDto(user) });
});

authRouter.post('/change-password', requireAuth, authLimiter, async (req, res) => {
  const input = parseBody(changePasswordSchema, req.body);
  await changePassword(req.auth!.userId, req.auth!.sessionId, input.currentPassword, input.newPassword);
  await audit('auth.change_password', { userId: req.auth!.userId, ip: req.ip });
  res.json({ ok: true });
});

authRouter.get('/sessions', requireAuth, async (req, res) => {
  const sessions = await prisma.session.findMany({
    where: { userId: req.auth!.userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastUsedAt: 'desc' },
    select: { id: true, clientType: true, userAgent: true, createdAt: true, lastUsedAt: true },
  });
  res.json({ sessions: sessions.map((s) => ({ ...s, current: s.id === req.auth!.sessionId })) });
});
