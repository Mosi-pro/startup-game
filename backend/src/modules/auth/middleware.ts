import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@startup-sim/shared';
import { prisma } from '../../db.js';
import { AppError, forbidden, unauthorized } from '../../http/errors.js';
import { verifyAccessToken } from './tokens.js';

export interface AuthContext {
  userId: string;
  sessionId: string;
  role: UserRole;
  username: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

/** Prüft Token UND Sitzung/Benutzerstatus in der DB, damit Sperren und Logout sofort wirken. */
export async function resolveAuth(token: string): Promise<AuthContext> {
  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError(401, 'TOKEN_INVALID', 'Sitzung ungültig oder abgelaufen.');
  }
  const session = await prisma.session.findUnique({
    where: { id: payload.sid },
    select: { revokedAt: true, expiresAt: true, user: { select: { id: true, role: true, status: true, username: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.id !== payload.sub) {
    throw new AppError(401, 'SESSION_REVOKED', 'Sitzung beendet. Bitte erneut anmelden.');
  }
  if (session.user.status === 'BANNED') throw new AppError(403, 'BANNED', 'Dieses Konto wurde gesperrt.');
  return { userId: session.user.id, sessionId: payload.sid, role: session.user.role, username: session.user.username };
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(unauthorized());
  try {
    req.auth = await resolveAuth(header.slice(7));
    next();
  } catch (e) {
    next(e);
  }
}

const ROLE_RANK: Record<UserRole, number> = { PLAYER: 0, MODERATOR: 1, ADMIN: 2 };

export function requireRole(min: UserRole) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (ROLE_RANK[req.auth.role] < ROLE_RANK[min]) return next(forbidden('Diese Funktion ist Administratoren vorbehalten.'));
    next();
  };
}

export function hasRole(auth: AuthContext | undefined, min: UserRole) {
  return !!auth && ROLE_RANK[auth.role] >= ROLE_RANK[min];
}
