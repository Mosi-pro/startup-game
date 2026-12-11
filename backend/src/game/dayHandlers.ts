import { gameDayToDate } from '@startup-sim/shared';
import type { Tx } from '../db.js';

export interface DayContext {
  worldId: string;
  gameDay: number;
  gameStartDate: string;
  date: Date;
}

export interface NewWorldEvent {
  type: string;
  message: string;
  data?: Record<string, unknown>;
}

/**
 * Tages-Handler bilden die Erweiterungsschnittstelle der Wirtschaftssimulation.
 * Jede spätere Phase (Gehälter, Mieten, Produktion, NPC-Wirtschaft, Kredite …)
 * registriert hier einen Handler. Alle Handler eines Spieltags laufen in
 * derselben Datenbanktransaktion wie der Uhrzeit-Fortschritt -> entweder wird
 * ein Spieltag vollständig verarbeitet oder gar nicht (keine halben Buchungen,
 * keine doppelten Transaktionen nach einem Absturz).
 */
export type DayHandler = (tx: Tx, ctx: DayContext) => Promise<NewWorldEvent[] | void>;

const handlers: { name: string; order: number; fn: DayHandler }[] = [];

export function registerDayHandler(name: string, fn: DayHandler, order = 100) {
  if (handlers.some((h) => h.name === name)) throw new Error(`Tages-Handler ${name} ist bereits registriert`);
  handlers.push({ name, order, fn });
  handlers.sort((a, b) => a.order - b.order);
}

export function listDayHandlers() {
  return handlers.map((h) => h.name);
}

export async function runDayHandlers(tx: Tx, worldId: string, gameStartDate: string, gameDay: number): Promise<NewWorldEvent[]> {
  const ctx: DayContext = { worldId, gameDay, gameStartDate, date: gameDayToDate(gameStartDate, gameDay) };
  const events: NewWorldEvent[] = [];
  for (const h of handlers) {
    const res = await h.fn(tx, ctx);
    if (res) events.push(...res);
  }
  return events;
}

const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Phase-1-Basis-Handler: Monats- und Jahreswechsel im Weltprotokoll. */
registerDayHandler(
  'calendar',
  async (_tx, ctx) => {
    if (ctx.date.getUTCDate() !== 1) return;
    if (ctx.date.getUTCMonth() === 0) {
      return [{ type: 'calendar.new_year', message: `Ein neues Geschäftsjahr beginnt: ${ctx.date.getUTCFullYear()}.` }];
    }
    return [{ type: 'calendar.new_month', message: `Neuer Monat: ${monthFmt.format(ctx.date)}.` }];
  },
  0,
);

// Phase 2: Betrieb, Bank, Behörden und Finanzamt
import { runEconomyDay } from './economy/daily.js';
registerDayHandler('economy', (tx, ctx) => runEconomyDay(tx, { worldId: ctx.worldId, gameStartDate: ctx.gameStartDate, gameDay: ctx.gameDay }), 50);
