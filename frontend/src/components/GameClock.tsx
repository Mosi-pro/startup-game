import { useEffect, useState } from 'react';
import { currentGameDateTime, formatGameDate, formatGameTime, type WorldClockState } from '@startup-sim/shared';

export function GameClock({ clock, compact = false }: { clock: WorldClockState | null; compact?: boolean }) {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!clock || clock.paused) return;
    const t = setInterval(() => setNow((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [clock]);
  if (!clock) return <span className="muted">–</span>;
  const d = currentGameDateTime(clock);
  if (compact) return <span className="mono">{formatGameDate(d)}</span>;
  return (
    <div className="game-clock">
      <div className="game-clock__date">{formatGameDate(d)}</div>
      <div className="game-clock__time mono">
        {formatGameTime(d)} <span className={`dot ${clock.paused ? 'dot--warn' : 'dot--ok'}`} /> {clock.paused ? 'pausiert' : `Tag ${clock.currentGameDay + 1}`}
      </div>
    </div>
  );
}
