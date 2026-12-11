import { prisma } from './db.js';
import { logger } from './logger.js';

export async function audit(action: string, opts: { userId?: string | null; worldId?: string | null; details?: Record<string, unknown>; ip?: string | null } = {}) {
  try {
    await prisma.auditLog.create({
      data: {
        action,
        userId: opts.userId ?? null,
        worldId: opts.worldId ?? null,
        details: (opts.details ?? undefined) as object | undefined,
        ipAddress: opts.ip ?? null,
      },
    });
  } catch (err) {
    logger.warn({ err, action }, 'Audit-Log konnte nicht geschrieben werden');
  }
}
