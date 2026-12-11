import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import type { AuthResponse, LoginInput, RegisterInput, UserDto } from '@startup-sim/shared';
import { prisma } from '../../db.js';
import { config } from '../../config.js';
import { AppError, conflict, unauthorized } from '../../http/errors.js';
import { generateRefreshToken, hashToken, signAccessToken } from './tokens.js';
import type { User } from '../../generated/prisma/client.js';

const BCRYPT_COST = 12;
// Konstante Vergleichs-Hash, damit unbekannte Benutzer nicht über Antwortzeiten erkennbar sind.
const DUMMY_HASH = bcrypt.hashSync('timing-safe-dummy-password', 10);

export function toUserDto(u: User): UserDto {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    status: u.status,
    createdAt: u.createdAt.toISOString(),
    lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
  };
}

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, BCRYPT_COST);
}

export async function registerUser(input: RegisterInput) {
  const existing = await prisma.user.findFirst({
    where: { OR: [{ email: input.email }, { username: input.username }] },
    select: { email: true, username: true },
  });
  if (existing) {
    throw conflict(existing.email === input.email ? 'Diese E-Mail-Adresse ist bereits registriert.' : 'Dieser Benutzername ist bereits vergeben.');
  }
  const passwordHash = await hashPassword(input.password);
  try {
    return await prisma.user.create({
      data: {
        email: input.email,
        username: input.username,
        displayName: input.displayName?.trim() || input.username,
        passwordHash,
      },
    });
  } catch (e: unknown) {
    if ((e as { code?: string }).code === 'P2002') throw conflict('E-Mail oder Benutzername bereits vergeben.');
    throw e;
  }
}

interface SessionMeta {
  clientType: 'WEB' | 'DESKTOP';
  userAgent?: string;
  ip?: string;
}

async function issueSession(user: User, meta: SessionMeta): Promise<AuthResponse> {
  const refreshToken = generateRefreshToken();
  const session = await prisma.session.create({
    data: {
      userId: user.id,
      refreshTokenHash: hashToken(refreshToken),
      clientType: meta.clientType,
      userAgent: meta.userAgent?.slice(0, 255),
      ipAddress: meta.ip?.slice(0, 64),
      expiresAt: new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    },
  });
  return {
    user: toUserDto(user),
    accessToken: signAccessToken({ sub: user.id, sid: session.id, role: user.role }),
    refreshToken,
    accessTokenExpiresIn: config.ACCESS_TOKEN_TTL_SECONDS,
  };
}

export async function login(input: LoginInput, meta: Omit<SessionMeta, 'clientType'>): Promise<AuthResponse> {
  const login = input.login.toLowerCase();
  const user = await prisma.user.findFirst({ where: { OR: [{ email: login }, { username: input.login }] } });
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Anmeldedaten sind nicht korrekt.');
  if (user.status === 'BANNED') throw new AppError(403, 'BANNED', 'Dieses Konto wurde gesperrt.');
  const updated = await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return issueSession(updated, { ...meta, clientType: input.clientType });
}

/** Offline-Modus: lokalen Spieler anlegen (einmalig) und eine Sitzung ausstellen. */
export async function localLogin(meta: SessionMeta): Promise<AuthResponse> {
  const username = 'spieler';
  let user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    // Zufälliges, nie verwendetes Passwort – der lokale Spieler meldet sich automatisch an.
    const passwordHash = await hashPassword(crypto.randomBytes(24).toString('base64url'));
    user = await prisma.user.create({
      data: { email: 'spieler@offline.local', username, displayName: config.LOCAL_PLAYER_NAME.slice(0, 40) || 'Gründer', passwordHash },
    });
  }
  user = await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return issueSession(user, meta);
}

export async function createSessionForNewUser(user: User, meta: SessionMeta) {
  return issueSession(user, meta);
}

/** Rotierender Refresh: altes Token wird ungültig, neues ausgegeben. */
export async function refresh(refreshToken: string): Promise<AuthResponse> {
  const hash = hashToken(refreshToken);
  const session = await prisma.session.findUnique({ where: { refreshTokenHash: hash }, include: { user: true } });
  if (!session || session.revokedAt || session.expiresAt < new Date()) {
    throw unauthorized('Sitzung abgelaufen. Bitte erneut anmelden.');
  }
  if (session.user.status === 'BANNED') throw new AppError(403, 'BANNED', 'Dieses Konto wurde gesperrt.');
  const newToken = generateRefreshToken();
  // Bedingtes Update: verhindert, dass dasselbe Refresh-Token parallel zweimal eingelöst wird.
  const res = await prisma.session.updateMany({
    where: { id: session.id, refreshTokenHash: hash, revokedAt: null },
    data: {
      refreshTokenHash: hashToken(newToken),
      lastUsedAt: new Date(),
      expiresAt: new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    },
  });
  if (res.count !== 1) throw unauthorized('Sitzung abgelaufen. Bitte erneut anmelden.');
  return {
    user: toUserDto(session.user),
    accessToken: signAccessToken({ sub: session.userId, sid: session.id, role: session.user.role }),
    refreshToken: newToken,
    accessTokenExpiresIn: config.ACCESS_TOKEN_TTL_SECONDS,
  };
}

export async function revokeSession(sessionId: string) {
  await prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeAllSessions(userId: string, exceptSessionId?: string) {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptSessionId ? { NOT: { id: exceptSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}

export async function changePassword(userId: string, sessionId: string, current: string, next: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(current, user.passwordHash))) throw new AppError(400, 'WRONG_PASSWORD', 'Das aktuelle Passwort ist falsch.');
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } });
  await revokeAllSessions(userId, sessionId);
}
