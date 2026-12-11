import { useState } from 'react';
import { GAME_VERSION } from '@startup-sim/shared';
import { useConnection } from '../state/connection';
import { Wordmark } from '../components/ui';
import type { GameMode } from '../platform';

/** Moduswahl beim ersten Start der EXE (später jederzeit wechselbar). */
export function ModePage() {
  const { switchMode, mode } = useConnection();
  const [busy, setBusy] = useState<GameMode | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (m: GameMode) => {
    setBusy(m);
    setError(null);
    const err = await switchMode(m);
    if (err) setError(err);
    setBusy(null);
  };

  return (
    <div className="status-screen">
      <div className="mode-card">
        <Wordmark />
        <h1>Wie möchtest du spielen?</h1>
        <p className="text-2">Du kannst den Modus später jederzeit wechseln. Beide Spielstände bleiben getrennt erhalten.</p>
        <div className="mode-grid">
          <button className={`choice${mode === 'local' ? ' choice--active' : ''}`} disabled={!!busy} onClick={() => void pick('local')}>
            <span className="choice__meta">Einzelspieler · ohne Internet</span>
            <span className="choice__title">Offline spielen</span>
            <span className="muted small">
              Das komplette Spiel läuft auf diesem PC. Dein Spielstand wird hier gespeichert. Die Spielzeit läuft nur, solange das Spiel geöffnet ist.
            </span>
            <span className="btn btn--primary btn--sm mode-card__cta">{busy === 'local' ? 'Startet …' : 'Offline starten'}</span>
          </button>
          <button className={`choice${mode === 'online' ? ' choice--active' : ''}`} disabled={!!busy} onClick={() => void pick('online')}>
            <span className="choice__meta">Multiplayer · Internet nötig</span>
            <span className="choice__title">Online spielen</span>
            <span className="muted small">
              Gemeinsame Spielwelten mit anderen Spielern auf dem offiziellen Spielserver. Dafür brauchst du ein Konto.
            </span>
            <span className="btn btn--sm mode-card__cta">{busy === 'online' ? 'Verbinde …' : 'Online verbinden'}</span>
          </button>
        </div>
        {error && <div className="alert alert--error">{error}</div>}
        <div className="meta-line">Version {GAME_VERSION}</div>
      </div>
    </div>
  );
}
