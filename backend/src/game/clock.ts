import { EventEmitter } from 'node:events';
import { advanceClock, type WorldClockState, type WorldEventDto } from '@startup-sim/shared';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { runDayHandlers } from './dayHandlers.js';

interface ClockEntry {
  id: string;
  gameStartDate: string;
  currentGameDay: number;
  dayProgressMs: number;
  msPerGameDay: number;
  clockVersion: number;
  lastTickAt: number;
  lastPersistAt: number;
  busy: boolean;
}

interface WorldClockRow {
  id: string;
  gameStartDate: Date;
  currentGameDay: number;
  dayProgressMs: number;
  msPerGameDay: number;
  clockVersion: number;
  lastTickAt: Date;
  status: string;
}

/** Größe eines Verarbeitungsblocks beim Nachholen vieler Tage (eine Transaktion je Block). */
const DAYS_PER_TRANSACTION = 5;

export function toIsoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function clockStateFromRow(row: WorldClockRow): WorldClockState {
  return {
    gameStartDate: toIsoDate(row.gameStartDate),
    currentGameDay: row.currentGameDay,
    dayProgressMs: row.dayProgressMs,
    msPerGameDay: row.msPerGameDay,
    paused: row.status !== 'ACTIVE',
    serverTime: row.lastTickAt.toISOString(),
  };
}

export interface ClockEngineEvents {
  clock: [worldId: string, state: WorldClockState];
  event: [worldId: string, event: WorldEventDto];
}

/**
 * Serverseitige Spielzeit aller aktiven Welten.
 * - Einzige Quelle der Wahrheit für die Spielzeit.
 * - Fortschritt wird regelmäßig persistiert; nach einem Neustart werden die
 *   verpassten Spieltage (bis CLOCK_MAX_CATCHUP_DAYS) nachverarbeitet.
 * - Optimistische Sperre über clockVersion verhindert doppelte Verarbeitung.
 */
export class WorldClockEngine extends EventEmitter<ClockEngineEvents> {
  private entries = new Map<string, ClockEntry>();
  private timer: NodeJS.Timeout | null = null;
  private lastBroadcast = 0;

  get runningCount() {
    return this.entries.size;
  }

  async start() {
    const worlds = await prisma.world.findMany({ where: { status: 'ACTIVE' } });
    // Offline-Modus: Die Zeit steht, solange das Spiel geschlossen ist – kein Nachholen.
    for (const w of worlds) await this.addWorld(w, { catchUp: !config.LOCAL_MODE });
    this.timer = setInterval(() => void this.tick(), config.CLOCK_TICK_MS);
    logger.info({ worlds: worlds.length }, 'Spielzeit-Engine gestartet');
  }

  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    // Laufende Verarbeitung abwarten, dann Endstand sichern.
    for (let i = 0; i < 50 && [...this.entries.values()].some((e) => e.busy); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    for (const e of this.entries.values()) await this.step(e, Date.now(), true);
    this.entries.clear();
    logger.info('Spielzeit-Engine gestoppt, Spielstände gesichert');
  }

  isRunning(worldId: string) {
    return this.entries.has(worldId);
  }

  getState(worldId: string): WorldClockState | null {
    const e = this.entries.get(worldId);
    if (!e) return null;
    return {
      gameStartDate: e.gameStartDate,
      currentGameDay: e.currentGameDay,
      dayProgressMs: e.dayProgressMs,
      msPerGameDay: e.msPerGameDay,
      paused: false,
      serverTime: new Date(e.lastTickAt).toISOString(),
    };
  }

  async addWorld(w: WorldClockRow, opts: { catchUp: boolean }) {
    if (this.entries.has(w.id)) return;
    const now = Date.now();
    const entry: ClockEntry = {
      id: w.id,
      gameStartDate: toIsoDate(w.gameStartDate),
      currentGameDay: w.currentGameDay,
      dayProgressMs: w.dayProgressMs,
      msPerGameDay: w.msPerGameDay,
      clockVersion: w.clockVersion,
      lastTickAt: opts.catchUp ? w.lastTickAt.getTime() : now,
      lastPersistAt: now,
      busy: false,
    };
    this.entries.set(w.id, entry);
    if (opts.catchUp) {
      const missedMs = now - entry.lastTickAt;
      if (missedMs > config.CLOCK_TICK_MS * 5) {
        const before = entry.currentGameDay;
        await this.step(entry, now, true, config.CLOCK_MAX_CATCHUP_DAYS);
        const caught = entry.currentGameDay - before;
        if (caught > 0) logger.info({ worldId: w.id, days: caught }, 'Spieltage nach Neustart nachgeholt');
      }
    } else {
      await this.persistProgress(entry, now);
    }
  }

  /** Welt anhalten: aktuellen Fortschritt sichern und aus der Engine nehmen. */
  async removeWorld(worldId: string) {
    const e = this.entries.get(worldId);
    if (!e) return;
    for (let i = 0; i < 50 && e.busy; i++) await new Promise((r) => setTimeout(r, 50));
    await this.step(e, Date.now(), true);
    this.entries.delete(worldId);
  }

  private async tick() {
    const now = Date.now();
    const broadcast = now - this.lastBroadcast > 10_000;
    if (broadcast) this.lastBroadcast = now;
    await Promise.all(
      [...this.entries.values()].map(async (e) => {
        if (e.busy) return;
        const changedDay = await this.step(e, now, false).catch((err) => {
          logger.error({ err, worldId: e.id }, 'Fehler im Spielzeit-Tick');
          return false;
        });
        if (broadcast && !changedDay) this.emitClock(e);
      }),
    );
  }

  /**
   * Bringt eine Welt auf den Zeitpunkt `now`. Gibt true zurück, wenn mind. ein Spieltag verarbeitet wurde.
   */
  private async step(e: ClockEntry, now: number, forcePersist: boolean, maxDays = Number.POSITIVE_INFINITY): Promise<boolean> {
    e.busy = true;
    try {
      const elapsed = now - e.lastTickAt;
      const r = advanceClock(e.currentGameDay, e.dayProgressMs, e.msPerGameDay, elapsed, maxDays);
      if (r.daysAdvanced === 0) {
        e.dayProgressMs = r.dayProgressMs;
        e.lastTickAt = now;
        if (forcePersist || now - e.lastPersistAt >= config.CLOCK_PERSIST_MS) await this.persistProgress(e, now);
        return false;
      }
      // Tage blockweise verarbeiten
      let day = e.currentGameDay;
      while (day < r.currentGameDay) {
        const target = Math.min(day + DAYS_PER_TRANSACTION, r.currentGameDay);
        const isLast = target === r.currentGameDay;
        await this.processDays(e, day, target, isLast ? r.dayProgressMs : 0, now);
        day = target;
      }
      this.emitClock(e);
      return true;
    } finally {
      e.busy = false;
    }
  }

  private async processDays(e: ClockEntry, fromDay: number, toDay: number, progressMs: number, now: number) {
    const createdEvents: WorldEventDto[] = [];
    await prisma.$transaction(
      async (tx) => {
        const upd = await tx.world.updateMany({
          where: { id: e.id, clockVersion: e.clockVersion, status: 'ACTIVE' },
          data: {
            currentGameDay: toDay,
            dayProgressMs: progressMs,
            lastTickAt: new Date(now),
            clockVersion: { increment: 1 },
          },
        });
        if (upd.count !== 1) throw new ClockConflictError(e.id);
        for (let d = fromDay + 1; d <= toDay; d++) {
          const evs = await runDayHandlers(tx, e.id, e.gameStartDate, d);
          for (const ev of evs) {
            const row = await tx.worldEvent.create({
              data: { worldId: e.id, gameDay: d, type: ev.type, message: ev.message, data: ev.data as object | undefined },
            });
            createdEvents.push({ id: row.id, gameDay: d, type: row.type, message: row.message, createdAt: row.createdAt.toISOString() });
          }
        }
      },
      { timeout: 30_000 },
    ).catch(async (err) => {
      if (err instanceof ClockConflictError) {
        logger.warn({ worldId: e.id }, 'Spielzeit-Konflikt erkannt – Zustand wird neu geladen');
        await this.reload(e);
        return;
      }
      throw err;
    });
    // Nach dem Commit (oder Konflikt-Reload) In-Memory-Zustand aus der DB übernehmen
    const fresh = await prisma.world.findUnique({ where: { id: e.id }, select: { clockVersion: true, currentGameDay: true, dayProgressMs: true, status: true } });
    if (!fresh || fresh.status !== 'ACTIVE') {
      this.entries.delete(e.id);
      return;
    }
    e.clockVersion = fresh.clockVersion;
    e.currentGameDay = fresh.currentGameDay;
    e.dayProgressMs = fresh.dayProgressMs;
    e.lastTickAt = now;
    e.lastPersistAt = now;
    for (const ev of createdEvents) this.emit('event', e.id, ev);
  }

  private async persistProgress(e: ClockEntry, now: number) {
    const upd = await prisma.world.updateMany({
      where: { id: e.id, clockVersion: e.clockVersion },
      data: { dayProgressMs: e.dayProgressMs, lastTickAt: new Date(now), clockVersion: { increment: 1 } },
    });
    if (upd.count !== 1) {
      await this.reload(e);
      return;
    }
    e.clockVersion += 1;
    e.lastPersistAt = now;
  }

  private async reload(e: ClockEntry) {
    const w = await prisma.world.findUnique({ where: { id: e.id } });
    if (!w || w.status !== 'ACTIVE') {
      this.entries.delete(e.id);
      return;
    }
    e.clockVersion = w.clockVersion;
    e.currentGameDay = w.currentGameDay;
    e.dayProgressMs = w.dayProgressMs;
    e.msPerGameDay = w.msPerGameDay;
    e.lastTickAt = w.lastTickAt.getTime();
  }

  private emitClock(e: ClockEntry) {
    const s = this.getState(e.id);
    if (s) this.emit('clock', e.id, s);
  }
}

class ClockConflictError extends Error {
  constructor(worldId: string) {
    super(`Spielzeit-Konflikt in Welt ${worldId}`);
  }
}

export const clockEngine = new WorldClockEngine();
