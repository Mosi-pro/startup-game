import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../../config.js';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  role: string;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, config.JWT_ACCESS_SECRET, {
    expiresIn: config.ACCESS_TOKEN_TTL_SECONDS,
    issuer: 'startup-simulator',
    audience: 'startup-simulator-client',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, config.JWT_ACCESS_SECRET, {
    issuer: 'startup-simulator',
    audience: 'startup-simulator-client',
  });
  if (typeof decoded !== 'object' || !decoded.sub || !('sid' in decoded)) throw new Error('Ungültiges Token');
  return { sub: String(decoded.sub), sid: String(decoded.sid), role: String(decoded.role) };
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString('base64url');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
