import { describe, expect, it } from 'vitest';
import { advanceClock, gameDayToDate, isFirstOfMonth, INDUSTRIES } from '@startup-sim/shared';

describe('Spielzeit', () => {
  it('rechnet Echtzeit in Spieltage um und behält den Rest', () => {
    expect(advanceClock(0, 0, 1000, 2500)).toEqual({ currentGameDay: 2, dayProgressMs: 500, daysAdvanced: 2 });
    expect(advanceClock(5, 900, 1000, 50)).toEqual({ currentGameDay: 5, dayProgressMs: 950, daysAdvanced: 0 });
  });

  it('begrenzt das Nachholen nach Ausfällen', () => {
    expect(advanceClock(0, 0, 1000, 1_000_000, 30)).toEqual({ currentGameDay: 30, dayProgressMs: 0, daysAdvanced: 30 });
  });

  it('ignoriert negative Zeitsprünge (Systemuhr zurückgestellt)', () => {
    expect(advanceClock(3, 100, 1000, -5000)).toEqual({ currentGameDay: 3, dayProgressMs: 100, daysAdvanced: 0 });
  });

  it('bildet Spieltage auf Kalenderdaten ab', () => {
    expect(gameDayToDate('2027-01-01', 31).toISOString().slice(0, 10)).toBe('2027-02-01');
    expect(isFirstOfMonth('2027-01-01', 59)).toBe(true); // 1. März 2027
  });

  it('enthält genau 30 Branchen mit eindeutigen IDs', () => {
    expect(INDUSTRIES).toHaveLength(30);
    expect(new Set(INDUSTRIES.map((i) => i.id)).size).toBe(30);
  });
});
