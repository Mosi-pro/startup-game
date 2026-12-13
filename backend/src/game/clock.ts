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
  timeScale: number;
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
  timeScale: number;
  clockVersion: number;
  lastTickAt: Date;
  status: string;
}

/** Größe eines Verarbeitungsblocks beim Nachholen vieler Tage (eine Transaktion je Block). */
const DAYS_PER_TRANSACTION = 5;
/**
 * Höchstens so viele Spieltage je Tick. Schützt bei starkem Zeitraffer davor, dass die
 * Verarbeitung der Echtzeit hinterherläuft – die Uhr läuft dann eben etwas langsamer.
 */
const MAX_DAYS_PER_TICK = 10;

export function toIsoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function clockStateFromRow(row: WorldClockRow): WorldClockState {
  return {
    gameStartDate: toIsoDate(row.gameStartDate),
    currentGameDay: row.currentGameDay,
    dayProgressMs: row.dayProgressMs,
    msPerGameDay: row.msPerGameDay,
    timeScale: row.timeScale,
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
    // Fortschritt auf „jetzt“ hochrechnen: Clients setzen den Empfangszeitpunkt als Bezug,
    // damit abweichende PC-Uhren im Zeitraffer nicht vervielfacht werden.
    const now = Date.now();
    const live = e.dayProgressMs + Math.max(0, now - e.lastTickAt) * e.timeScale;
    return {
      gameStartDate: e.gameStartDate,
      currentGameDay: e.currentGameDay,
      dayProgressMs: Math.min(Math.round(live), e.msPerGameDay - 1),
      msPerGameDay: e.msPerGameDay,
      timeScale: e.timeScale,
      paused: false,
      serverTime: new Date(now).toISOString(),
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
      timeScale: w.timeScale,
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

  /**
   * Zeitraffer ändern. Die bis jetzt vergangene Zeit wird noch mit dem alten Faktor
   * verbucht, danach läuft die Uhr mit dem neuen Faktor weiter.
   */
  async setTimeScale(worldId: string, timeScale: number) {
    const e = this.entries.get(worldId);
    if (!e) {
      // Welt läuft nicht (pausiert/archiviert): nur speichern.
      await prisma.world.update({ where: { id: worldId }, data: { timeScale, clockVersion: { increment: 1 } } });
      return;
    }
    for (let i = 0; i < 100 && e.busy; i++) await new Promise((r) => setTimeout(r, 50));
    // Bisher vergangene Zeit noch mit dem alten Faktor verbuchen.
    await this.step(e, Date.now(), true, MAX_DAYS_PER_TICK);
    if (!this.entries.has(worldId)) return;
    e.busy = true;
    try {
      const upd = await prisma.world.updateMany({
        where: { id: worldId, clockVersion: e.clockVersion },
        data: { timeScale, lastTickAt: new Date(e.lastTickAt), clockVersion: { increment: 1 } },
      });
      if (upd.count === 1) {
        e.clockVersion += 1;
        e.timeScale = timeScale;
      } else {
        await prisma.world.update({ where: { id: worldId }, data: { timeScale, clockVersion: { increment: 1 } } });
        await this.reload(e);
        e.lastTickAt = Date.now();
      }
    } finally {
      e.busy = false;
    }
    this.emitClock(e);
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
        const changedDay = await this.step(e, now, false, MAX_DAYS_PER_TICK).catch((err) => {
          logger.error({ err, worldId: e.id }, 'Fehler im Spielzeit-Tick');
          return false;
        });
        // Im Zeitraffer jede Sekunde abgleichen, sonst alle 10 Sekunden
        if (!changedDay && (broadcast || e.timeScale > 1)) this.emitClock(e);
      }),
    );
  }

  /**
   * Bringt eine Welt auf den Zeitpunkt `now`. Gibt true zurück, wenn mind. ein Spieltag verarbeitet wurde.
   */
  private async step(e: ClockEntry, now: number, forcePersist: boolean, maxDays = Number.POSITIVE_INFINITY): Promise<boolean> {
    e.busy = true;
    try {
      const elapsed = (now - e.lastTickAt) * e.timeScale;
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
        const slowedAt = await this.processDays(e, day, target, isLast ? r.dayProgressMs : 0, now);
        if (slowedAt != null) break;
        day = target;
      }
      this.emitClock(e);
      return true;
    } finally {
      e.busy = false;
    }
  }

  /** Verarbeitet Spieltage. Gibt den Spieltag zurück, an dem die Auto-Bremse gegriffen hat. */
  private async processDays(e: ClockEntry, fromDay: number, toDay: number, progressMs: number, now: number): Promise<number | null> {
    const createdEvents: WorldEventDto[] = [];
    let slowedAt: number | null = null;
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
          // Auto-Bremse: nach einem wichtigen Ereignis auf x1 zurück und hier anhalten
          if (e.timeScale > 1 && evs.some((ev) => ev.data?.important === true)) {
            await tx.world.update({ where: { id: e.id }, data: { timeScale: 1, currentGameDay: d, dayProgressMs: 0 } });
            slowedAt = d;
            break;
          }
        }
      },
      { timeout: 30_000 },
    ).catch(async (err) => {
      if (err instanceof ClockConflictError) {
        slowedAt = null;
        logger.warn({ worldId: e.id }, 'Spielzeit-Konflikt erkannt – Zustand wird neu geladen');
        await this.reload(e);
        return;
      }
      throw err;
    });
    if (slowedAt != null) e.timeScale = 1;
    // Nach dem Commit (oder Konflikt-Reload) In-Memory-Zustand aus der DB übernehmen
    const fresh = await prisma.world.findUnique({ where: { id: e.id }, select: { clockVersion: true, currentGameDay: true, dayProgressMs: true, status: true } });
    if (!fresh || fresh.status !== 'ACTIVE') {
      this.entries.delete(e.id);
      return slowedAt;
    }
    e.clockVersion = fresh.clockVersion;
    e.currentGameDay = fresh.currentGameDay;
    e.dayProgressMs = fresh.dayProgressMs;
    e.lastTickAt = now;
    e.lastPersistAt = now;
    for (const ev of createdEvents) this.emit('event', e.id, ev);
    return slowedAt;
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
    e.timeScale = w.timeScale;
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
