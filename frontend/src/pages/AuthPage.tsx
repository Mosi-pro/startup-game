import { useState, type FormEvent } from 'react';
import { GAME_VERSION } from '@startup-sim/shared';
import { useAuth } from '../state/auth';
import { useConnection } from '../state/connection';
import { useDownloads, fmtSize } from '../state/useDownloads';
import { Alert, Field, Wordmark } from '../components/ui';

const FACTS = [
  ['30 Branchen', 'Von SaaS über Maschinenbau bis Gastronomie – mit eigenen Marktbedingungen.'],
  ['Drei Wege zum Startkapital', 'Familie, eigenes Geld oder ein Pitch vor der Investorenjury.'],
  ['Eine gemeinsame Wirtschaft', 'Alle Spieler einer Welt teilen Märkte, Kunden und Konkurrenz.'],
] as const;

export function AuthPage() {
  const { login, register } = useAuth();
  const { state } = useConnection();
  const downloads = useDownloads();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ login: '', email: '', username: '', password: '', password2: '', displayName: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'register' && form.password !== form.password2) return setError('Die Passwörter stimmen nicht überein.');
    setBusy(true);
    try {
      if (mode === 'login') await login(form.login, form.password);
      else await register({ email: form.email, username: form.username, password: form.password, displayName: form.displayName || undefined });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <aside className="auth__brand">
        <Wordmark size={30} />
        <div className="auth__pitch">
          <h2>Aus einer Idee wird ein Unternehmen.</h2>
          <p>Gründe, finanziere und führe dein Start-up in einer realistischen Wirtschaftssimulation – gemeinsam mit anderen Spielern.</p>
          <ul className="facts">
            {FACTS.map(([t, d]) => (
              <li key={t}>
                <strong>{t}</strong>
                <span>{d}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="auth__foot">
          Version {GAME_VERSION}
          {state.phase === 'ready' && <> · Server online</>}
        </div>
      </aside>

      <main className="auth__main">
        <div className="auth__form">
          <h1>{mode === 'login' ? 'Willkommen zurück' : 'Konto erstellen'}</h1>
          <p className="text-2">
            {mode === 'login' ? 'Melde dich an, um weiterzuspielen.' : 'Ein Konto gilt für den Browser und die Windows-App.'}
          </p>
          <form onSubmit={submit} className="form">
            {mode === 'login' ? (
              <>
                <Field label="E-Mail oder Benutzername">
                  <input value={form.login} onChange={set('login')} autoComplete="username" required autoFocus />
                </Field>
                <Field label="Passwort">
                  <input type="password" value={form.password} onChange={set('password')} autoComplete="current-password" required />
                </Field>
              </>
            ) : (
              <>
                <Field label="E-Mail">
                  <input type="email" value={form.email} onChange={set('email')} autoComplete="email" required />
                </Field>
                <div className="grid2">
                  <Field label="Benutzername">
                    <input value={form.username} onChange={set('username')} autoComplete="username" required minLength={3} maxLength={32} />
                  </Field>
                  <Field label="Anzeigename (optional)">
                    <input value={form.displayName} onChange={set('displayName')} maxLength={60} />
                  </Field>
                </div>
                <Field label="Passwort" hint="Mindestens 10 Zeichen, mit Buchstaben und Ziffern.">
                  <input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" required minLength={10} />
                </Field>
                <Field label="Passwort wiederholen">
                  <input type="password" value={form.password2} onChange={set('password2')} autoComplete="new-password" required />
                </Field>
              </>
            )}
            <Alert>{error}</Alert>
            <button className="btn btn--primary btn--block" disabled={busy}>
              {busy ? 'Bitte warten …' : mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
            </button>
          </form>
          <p className="switch">
            {mode === 'login' ? 'Noch kein Konto?' : 'Bereits registriert?'}{' '}
            <button className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
              {mode === 'login' ? 'Jetzt registrieren' : 'Zur Anmeldung'}
            </button>
          </p>

          {downloads && downloads.files.length > 0 && (
            <div className="download-box">
              <div>
                <strong>Windows-App</strong>
                <span className="muted small"> {downloads.version ? `Version ${downloads.version}` : ''}</span>
                <p className="muted small">Verbindet sich beim Start automatisch mit diesem Server.</p>
              </div>
              <div className="download-box__links">
                {downloads.files.map((f) => (
                  <a key={f.file} className={`btn ${f.file.includes('Setup') ? 'btn--secondary' : 'btn--ghost'} btn--sm`} href={f.url} title={f.description}>
                    {f.label} · {fmtSize(f.sizeBytes)}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
