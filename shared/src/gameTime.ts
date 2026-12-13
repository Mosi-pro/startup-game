/**
 * Spielzeit-Modell
 * ----------------
 * Jede Welt besitzt ein festes Startdatum (gameStartDate), einen ganzzahligen
 * Tageszähler (currentGameDay) und den angesparten Echtzeit-Fortschritt im
 * laufenden Tag (dayProgressMs). msPerGameDay legt fest, wie viele echte
 * Millisekunden einem Spieltag entsprechen. Der Server ist die einzige Quelle
 * der Wahrheit; Clients interpolieren lediglich für die Anzeige.
 */
export interface WorldClockState {
  gameStartDate: string; // ISO-Datum (YYYY-MM-DD)
  currentGameDay: number;
  dayProgressMs: number;
  msPerGameDay: number;
  /** Zeitraffer-Faktor (1 = normal). Echtzeit wird mit diesem Faktor multipliziert. */
  timeScale: number;
  paused: boolean;
  /** Serverzeitpunkt (ISO), zu dem dieser Zustand gültig war. */
  serverTime: string;
}

export interface ClockAdvanceResult {
  currentGameDay: number;
  dayProgressMs: number;
  daysAdvanced: number;
}

/** Reiner Funktionskern des Tick-Systems – ohne Seiteneffekte und gut testbar. */
export function advanceClock(
  currentGameDay: number,
  dayProgressMs: number,
  msPerGameDay: number,
  elapsedRealMs: number,
  maxDays = Number.POSITIVE_INFINITY,
): ClockAdvanceResult {
  if (msPerGameDay <= 0) throw new Error('msPerGameDay muss positiv sein');
  if (elapsedRealMs < 0) elapsedRealMs = 0;
  const total = dayProgressMs + elapsedRealMs;
  let days = Math.floor(total / msPerGameDay);
  let rest = total - days * msPerGameDay;
  if (days > maxDays) {
    days = maxDays;
    rest = 0;
  }
  return { currentGameDay: currentGameDay + days, dayProgressMs: rest, daysAdvanced: days };
}

export function gameDayToDate(gameStartDate: string, gameDay: number): Date {
  const d = new Date(`${gameStartDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + gameDay);
  return d;
}

/** Interpolierte Spielzeit für die Anzeige (inkl. Uhrzeit innerhalb des Tages). */
export function currentGameDateTime(state: WorldClockState, now: number = Date.now()): Date {
  const base = gameDayToDate(state.gameStartDate, state.currentGameDay);
  let progress = state.dayProgressMs;
  if (!state.paused) progress += Math.max(0, now - Date.parse(state.serverTime)) * (state.timeScale || 1);
  const fraction = Math.min(progress / state.msPerGameDay, 0.9999);
  return new Date(base.getTime() + fraction * 86_400_000);
}

const dateFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' });
const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

export function formatGameDate(d: Date): string {
  return dateFmt.format(d);
}
export function formatGameTime(d: Date): string {
  return timeFmt.format(d);
}

/** Ist der Spieltag ein Monatserster? (Für monatliche Buchungen wie Miete, Gehälter.) */
export function isFirstOfMonth(gameStartDate: string, gameDay: number): boolean {
  return gameDayToDate(gameStartDate, gameDay).getUTCDate() === 1;
}
