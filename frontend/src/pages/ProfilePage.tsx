import { useState, type FormEvent } from 'react';
import { api } from '../api/client';
import { useAuth } from '../state/auth';
import { useAsync } from '../state/useAsync';
import { Alert, Card, Field, fmtDateTime } from '../components/ui';

interface SessionInfo {
  id: string;
  clientType: 'WEB' | 'DESKTOP';
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

export function ProfilePage() {
  const { user } = useAuth();
  const sessions = useAsync(() => api<{ sessions: SessionInfo[] }>('GET', '/auth/sessions'), []);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', repeat: '' });
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const change = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.newPassword !== pw.repeat) return setMsg({ kind: 'error', text: 'Die neuen Passwörter stimmen nicht überein.' });
    try {
      await api('POST', '/auth/change-password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: '', newPassword: '', repeat: '' });
      setMsg({ kind: 'success', text: 'Passwort geändert. Alle anderen Sitzungen wurden abgemeldet.' });
      await sessions.reload();
    } catch (err) {
      setMsg({ kind: 'error', text: (err as Error).message });
    }
  };

  return (
    <div className="page narrow">
      <header className="page__head">
        <div>
          <h1>Profil & Sicherheit</h1>
          <p className="muted">Kontodaten, Passwort und aktive Sitzungen.</p>
        </div>
      </header>
      <Card title="Konto">
        <dl className="kv">
          <dt>Anzeigename</dt>
          <dd>{user?.displayName}</dd>
          <dt>Benutzername</dt>
          <dd>@{user?.username}</dd>
          <dt>E-Mail</dt>
          <dd>{user?.email}</dd>
          <dt>Rolle</dt>
          <dd>{user?.role === 'ADMIN' ? 'Administrator' : user?.role === 'MODERATOR' ? 'Moderator' : 'Spieler'}</dd>
          <dt>Registriert</dt>
          <dd>{user && fmtDateTime(user.createdAt)}</dd>
        </dl>
      </Card>
      <Card title="Passwort ändern">
        <form className="form" onSubmit={change}>
          <Field label="Aktuelles Passwort">
            <input type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required autoComplete="current-password" />
          </Field>
          <div className="grid2">
            <Field label="Neues Passwort" hint="Mind. 10 Zeichen, Buchstaben und Ziffern.">
              <input type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required minLength={10} autoComplete="new-password" />
            </Field>
            <Field label="Wiederholen">
              <input type="password" value={pw.repeat} onChange={(e) => setPw({ ...pw, repeat: e.target.value })} required autoComplete="new-password" />
            </Field>
          </div>
          {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
          <div className="row end">
            <button className="btn btn--primary">Passwort ändern</button>
          </div>
        </form>
      </Card>
      <Card title="Aktive Sitzungen">
        <table className="table">
          <thead>
            <tr>
              <th>Client</th>
              <th>Gerät</th>
              <th>Angemeldet</th>
              <th>Zuletzt aktiv</th>
            </tr>
          </thead>
          <tbody>
            {sessions.data?.sessions.map((s) => (
              <tr key={s.id}>
                <td>
                  {s.clientType === 'DESKTOP' ? 'Windows-App' : 'Browser'} {s.current && <span className="badge badge--accent">diese Sitzung</span>}
                </td>
                <td className="small muted ellipsis">{s.userAgent ?? '–'}</td>
                <td>{fmtDateTime(s.createdAt)}</td>
                <td>{fmtDateTime(s.lastUsedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
