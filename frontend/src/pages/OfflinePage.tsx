import { useState } from 'react';
import { GAME_VERSION } from '@startup-sim/shared';
import { useConnection } from '../state/connection';
import { Wordmark } from '../components/ui';
import { isDesktop, type GameMode } from '../platform';

/** Anzeige bei Serverausfall, Startfehler des Offline-Servers oder veralteter Client-Version. */
export function OfflinePage({ message, serverUrl, versionMismatch, mode }: { message: string; serverUrl: string; versionMismatch: boolean; mode: GameMode }) {
  const { retry, switchMode, chooseMode } = useConnection();
  const [busy, setBusy] = useState(false);
  const local = mode === 'local';
  return (
    <div className="status-screen">
      <div className="status-card">
        <Wordmark />
        <div className="status-card__icon" aria-hidden>
          <span className={versionMismatch ? 'dot dot--warn dot--lg' : 'dot dot--danger dot--lg'} />
        </div>
        <h1>{versionMismatch ? 'Update erforderlich' : local ? 'Offline-Spiel konnte nicht starten' : 'Server nicht erreichbar'}</h1>
        <p className="text-2">{message}</p>
        {!versionMismatch && !local && (
          <p className="muted small">Dein Online-Spielstand ist sicher auf dem Server gespeichert. Wir versuchen automatisch, die Verbindung wiederherzustellen – oder du spielst so lange offline.</p>
        )}
        <div className="row gap center">
          {versionMismatch ? (
            <a className="btn btn--primary" href="https://github.com/mosi-pro/startup-game/releases/latest" target="_blank" rel="noreferrer">
              Neue Version herunterladen
            </a>
          ) : (
            <button className="btn btn--primary" onClick={retry}>
              {local ? 'Erneut starten' : 'Erneut verbinden'}
            </button>
          )}
          {isDesktop && !local && (
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void switchMode('local').finally(() => setBusy(false));
              }}
            >
              {busy ? 'Startet …' : 'Offline spielen'}
            </button>
          )}
          {isDesktop && local && (
            <button className="btn" onClick={chooseMode}>
              Modus wählen
            </button>
          )}
        </div>
        <div className="meta-line">
          {local ? 'Offline-Modus' : `Server ${serverUrl.replace(/^https?:\/\//, '')}`} · Version {GAME_VERSION}
        </div>
      </div>
    </div>
  );
}
