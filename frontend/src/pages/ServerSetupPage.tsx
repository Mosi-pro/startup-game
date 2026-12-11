import { useEffect, useState, type FormEvent } from 'react';
import { GAME_NAME, GAME_VERSION } from '@startup-sim/shared';
import { desktop, normalizeServerUrl, type ConnectionTestResult } from '../platform';
import { useConnection } from '../state/connection';
import { Alert, Logo } from '../components/ui';

/** Desktop: Serverauswahl, Verbindungstest und Versionsanzeige. */
export function ServerSetupPage({ reason }: { reason?: string }) {
  const { connectTo } = useConnection();
  const [url, setUrl] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConnectionTestResult | null>(null);
  const [appInfo, setAppInfo] = useState<{ version: string; electron: string } | null>(null);

  useEffect(() => {
    void desktop?.getRecentServers().then((r) => {
      setRecent(r);
      if (r[0]) setUrl(r[0]);
    });
    void desktop?.getAppInfo().then(setAppInfo);
  }, []);

  const test = async () => {
    if (!desktop || !url.trim()) return;
    setBusy(true);
    setResult(await desktop.testConnection(normalizeServerUrl(url)));
    setBusy(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    setResult(await connectTo(normalizeServerUrl(url)));
    setBusy(false);
  };

  return (
    <div className="center-screen">
      <div className="auth-card">
        <div className="brand brand--big">
          <Logo size={44} />
          <div>
            <div className="brand__name">{GAME_NAME}</div>
            <div className="brand__sub">Serververbindung</div>
          </div>
        </div>
        {reason && <Alert kind="warning">{reason}</Alert>}
        <form onSubmit={submit} className="form">
          <label className="field">
            <span className="field__label">Serveradresse</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://spiel.meine-domain.de" autoFocus />
            <span className="field__hint">Adresse deines STARTUP-SIMULATOR-Servers (VPS). Spielstände werden ausschließlich dort gespeichert.</span>
          </label>
          {recent.length > 0 && (
            <div className="chips">
              {recent.map((r) => (
                <button type="button" key={r} className="chip" onClick={() => setUrl(r)}>
                  {r}
                </button>
              ))}
            </div>
          )}
          {result && !result.ok && <Alert>{result.error ?? 'Verbindung fehlgeschlagen.'}</Alert>}
          {result?.ok && result.health && (
            <Alert kind="success">
              Verbunden mit {result.health.name} v{result.health.version} · Datenbank: {result.health.database === 'ok' ? 'OK' : 'Fehler'} · Antwortzeit {result.latencyMs} ms
            </Alert>
          )}
          <div className="row gap">
            <button type="button" className="btn btn--ghost" onClick={test} disabled={busy}>
              Verbindung testen
            </button>
            <button type="submit" className="btn btn--primary grow" disabled={busy}>
              {busy ? 'Verbinde …' : 'Verbinden'}
            </button>
          </div>
        </form>
        <div className="version-line">
          Client v{GAME_VERSION}
          {appInfo && ` · Desktop v${appInfo.version} · Electron ${appInfo.electron}`}
        </div>
      </div>
    </div>
  );
}

export function ServerErrorPage({ message }: { message: string }) {
  const { retry } = useConnection();
  return (
    <div className="center-screen">
      <div className="auth-card">
        <div className="brand brand--big">
          <Logo size={44} />
          <div>
            <div className="brand__name">{GAME_NAME}</div>
            <div className="brand__sub">Server nicht erreichbar</div>
          </div>
        </div>
        <Alert>{message}</Alert>
        <p className="muted">Der Spielserver antwortet derzeit nicht. Dein Spielstand ist sicher auf dem Server gespeichert. Bitte versuche es in Kürze erneut.</p>
        <button className="btn btn--primary" onClick={retry}>
          Erneut versuchen
        </button>
        <div className="version-line">Client v{GAME_VERSION}</div>
      </div>
    </div>
  );
}
