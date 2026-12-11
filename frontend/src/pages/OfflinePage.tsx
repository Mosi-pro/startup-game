import { GAME_VERSION } from '@startup-sim/shared';
import { useConnection } from '../state/connection';
import { Wordmark } from '../components/ui';

/** Anzeige bei Serverausfall oder veralteter Client-Version. */
export function OfflinePage({ message, serverUrl, versionMismatch }: { message: string; serverUrl: string; versionMismatch: boolean }) {
  const { retry } = useConnection();
  return (
    <div className="status-screen">
      <div className="status-card">
        <Wordmark />
        <div className="status-card__icon" aria-hidden>
          <span className={versionMismatch ? 'dot dot--warn dot--lg' : 'dot dot--danger dot--lg'} />
        </div>
        <h1>{versionMismatch ? 'Update erforderlich' : 'Server nicht erreichbar'}</h1>
        <p className="text-2">{message}</p>
        {!versionMismatch && <p className="muted small">Dein Spielstand ist sicher auf dem Server gespeichert. Wir versuchen automatisch, die Verbindung wiederherzustellen.</p>}
        <div className="row gap center">
          {versionMismatch ? (
            <a className="btn btn--primary" href={`${serverUrl}/`} target="_blank" rel="noreferrer">
              Neue Version herunterladen
            </a>
          ) : (
            <button className="btn btn--primary" onClick={retry}>
              Erneut verbinden
            </button>
          )}
        </div>
        <div className="meta-line">
          Server {serverUrl.replace(/^https?:\/\//, '')} · Version {GAME_VERSION}
        </div>
      </div>
    </div>
  );
}
