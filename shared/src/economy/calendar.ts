import { gameDayToDate } from '../gameTime.js';

const DAY_MS = 86_400_000;

/** Spieltag eines Kalenderdatums (UTC) relativ zum Weltstart. */
export function dateToGameDay(gameStartDate: string, date: Date): number {
  const start = Date.parse(`${gameStartDate}T00:00:00Z`);
  return Math.round((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - start) / DAY_MS);
}

/** Fälligkeit nach § 108 Abs. 3 AO: fällt sie auf Samstag/Sonntag, verschiebt sie sich auf Montag. */
export function shiftToWorkday(d: Date): Date {
  const r = new Date(d.getTime());
  while (r.getUTCDay() === 0 || r.getUTCDay() === 6) r.setUTCDate(r.getUTCDate() + 1);
  return r;
}

export function dueDay(gameStartDate: string, year: number, month1: number, day: number): number {
  return dateToGameDay(gameStartDate, shiftToWorkday(new Date(Date.UTC(year, month1 - 1, day))));
}

export function monthBounds(gameStartDate: string, year: number, month1: number) {
  const first = dateToGameDay(gameStartDate, new Date(Date.UTC(year, month1 - 1, 1)));
  const last = dateToGameDay(gameStartDate, new Date(Date.UTC(year, month1, 0)));
  return { first, last };
}

export function dateParts(gameStartDate: string, gameDay: number) {
  const d = gameDayToDate(gameStartDate, gameDay);
  return { date: d, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

export const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** Steuertermine Vorauszahlungen: ESt/KSt 10.03./10.06./10.09./10.12., GewSt 15.02./15.05./15.08./15.11. */
export const PREPAYMENT_DATES = {
  INCOME: [
    [3, 10],
    [6, 10],
    [9, 10],
    [12, 10],
  ],
  TRADE: [
    [2, 15],
    [5, 15],
    [8, 15],
    [11, 15],
  ],
} as const;
