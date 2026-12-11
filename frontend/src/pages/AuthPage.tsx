import { useState, type FormEvent } from 'react';
import { GAME_NAME, GAME_SLOGAN, GAME_VERSION } from '@startup-sim/shared';
import { useAuth } from '../state/auth';
import { useConnection } from '../state/connection';
import { Alert, Field, Logo } from '../components/ui';
import { isDesktop } from '../platform';

export function AuthPage() {
  const { login, register } = useAuth();
  const { state, chooseServer } = useConnection();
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
    <div className="center-screen auth-bg">
      <div className="auth-card">
        <div className="brand brand--big">
          <Logo size={44} />
          <div>
            <div className="brand__name">{GAME_NAME}</div>
            <div className="brand__sub">{GAME_SLOGAN}</div>
          </div>
        </div>
        <div className="tabs">
          <button className={`tab ${mode === 'login' ? 'tab--active' : ''}`} onClick={() => setMode('login')}>
            Anmelden
          </button>
          <button className={`tab ${mode === 'register' ? 'tab--active' : ''}`} onClick={() => setMode('register')}>
            Konto erstellen
          </button>
        </div>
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
          <button className="btn btn--primary" disabled={busy}>
            {busy ? 'Bitte warten …' : mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
          </button>
        </form>
        <div className="version-line">
          {state.phase === 'ready' && (
            <>
              Server: {state.serverUrl} · v{state.health.version}
              {isDesktop && (
                <>
                  {' · '}
                  <button className="linklike" onClick={chooseServer}>
                    Server wechseln
                  </button>
                </>
              )}
              <br />
            </>
          )}
          Client v{GAME_VERSION}
        </div>
      </div>
    </div>
  );
}
