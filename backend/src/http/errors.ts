import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError, type ZodType } from 'zod';
import { logger } from '../logger.js';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new AppError(400, 'BAD_REQUEST', msg, details);
export const unauthorized = (msg = 'Nicht angemeldet.') => new AppError(401, 'UNAUTHORIZED', msg);
export const forbidden = (msg = 'Keine Berechtigung.') => new AppError(403, 'FORBIDDEN', msg);
export const notFound = (msg = 'Nicht gefunden.') => new AppError(404, 'NOT_FOUND', msg);
export const conflict = (msg: string) => new AppError(409, 'CONFLICT', msg);

export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const res = schema.safeParse(body ?? {});
  if (!res.success) {
    const first = res.error.issues[0];
    throw new AppError(400, 'VALIDATION_ERROR', first?.message ?? 'Ungültige Eingabe.', res.error.issues);
  }
  return res.data;
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpunkt nicht gefunden.' } });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Ungültige Eingabe.', details: err.issues } });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'Ungültiges JSON.' } });
    return;
  }
  logger.error({ err, path: req.path }, 'Unbehandelter Fehler');
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Interner Serverfehler.' } });
};
