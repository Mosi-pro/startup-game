import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { UserDto, WorldSummaryDto } from '@startup-sim/shared';
import { api } from '../api/client';
import { useAuth } from '../state/auth';
import { useAsync } from '../state/useAsync';
import { Alert, Card, Spinner, Stat, WorldBadges, fmtDateTime } from '../components/ui';
import { GameClock } from '../components/GameClock';

interface Overview {
  users: number;
  worlds: number;
  activeWorlds: number;
  runningClocks: number;
  activeSessions: number;
  companies: number;
  onlineUsers: number;
  uptimeSeconds: number;
  memoryMb: number;
  nodeVersion: string;
  dayHandlers: string[];
}
interface AuditEntry {
  id: string;
  action: string;
  username: string | null;
  worldName: string | null;
  details: unknown;
  ipAddress: string | null;
  createdAt: string;
}

const fmtUptime = (s: number) => `${Math.floor(s / 86400)} T ${Math.floor((s % 86400) / 3600)} Std ${Math.floor((s % 3600) / 60)} Min`;

export function AdminPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [tab, setTab] = useState<'overview' | 'users' | 'worlds' | 'audit'>('overview');
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const overview = useAsync(() => api<Overview>('GET', '/admin/overview'), []);
  const users = useAsync(() => api<{ users: UserDto[] }>('GET', `/admin/users?q=${encodeURIComponent(q)}`), [q]);
  const worlds = useAsync(() => api<{ worlds: WorldSummaryDto[] }>('GET', '/admin/worlds'), []);
  const audit = useAsync(() => api<{ logs: AuditEntry[] }>('GET', '/admin/audit-logs'), []);

  const act = async (fn: () => Promise<unknown>, after: () => Promise<void>) => {
    setErr(null);
    try {
      await fn();
      await after();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h1>Admin-Panel</h1>
          <p className="muted">Serverstatus, Benutzer, Spielwelten und Protokolle. {!isAdmin && 'Moderatoren haben nur Lesezugriff.'}</p>
        </div>
      </header>
      <div className="tabs tabs--line">
        {(
          [
            ['overview', 'Übersicht'],
            ['users', 'Benutzer'],
            ['worlds', 'Spielwelten'],
            ['audit', 'Audit-Log'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={`tab ${tab === k ? 'tab--active' : ''}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>
      <Alert>{err}</Alert>

      {tab === 'overview' &&
        (overview.data ? (
          <>
            <div className="stats">
              <Stat label="Benutzer" value={overview.data.users} hint={`${overview.data.onlineUsers} online`} />
              <Stat label="Spielwelten" value={overview.data.worlds} hint={`${overview.data.activeWorlds} aktiv · ${overview.data.runningClocks} Uhren laufen`} />
              <Stat label="Aktive Sitzungen" value={overview.data.activeSessions} />
              <Stat label="Unternehmen" value={overview.data.companies} />
            </div>
            <Card title="Server">
              <dl className="kv">
                <dt>Laufzeit</dt>
                <dd>{fmtUptime(overview.data.uptimeSeconds)}</dd>
                <dt>Speicher</dt>
                <dd>{overview.data.memoryMb} MB</dd>
                <dt>Node.js</dt>
                <dd>{overview.data.nodeVersion}</dd>
                <dt>Tages-Handler</dt>
                <dd className="mono small">{overview.data.dayHandlers.join(', ')}</dd>
              </dl>
              <button className="btn btn--ghost btn--sm" onClick={() => void overview.reload()}>
                Aktualisieren
              </button>
            </Card>
          </>
        ) : overview.error ? <Alert>{overview.error}</Alert> : <Spinner />)}

      {tab === 'users' && (
        <Card title="Benutzer" actions={<input placeholder="Suchen …" value={q} onChange={(e) => setQ(e.target.value)} />}>
          {users.loading && !users.data ? (
            <Spinner />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Benutzer</th>
                  <th>E-Mail</th>
                  <th>Rolle</th>
                  <th>Status</th>
                  <th>Letzter Login</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.data?.users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      {u.displayName} <span className="muted small">@{u.username}</span>
                    </td>
                    <td className="small">{u.email}</td>
                    <td>
                      {isAdmin && u.id !== user?.id ? (
                        <select value={u.role} onChange={(e) => void act(() => api('PATCH', `/admin/users/${u.id}`, { role: e.target.value }), users.reload)}>
                          <option value="PLAYER">Spieler</option>
                          <option value="MODERATOR">Moderator</option>
                          <option value="ADMIN">Admin</option>
                        </select>
                      ) : (
                        u.role
                      )}
                    </td>
                    <td>
                      <span className={`badge ${u.status === 'BANNED' ? 'badge--danger' : 'badge--ok'}`}>{u.status === 'BANNED' ? 'Gesperrt' : 'Aktiv'}</span>
                    </td>
                    <td className="small">{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : '–'}</td>
                    <td className="right">
                      {isAdmin && u.id !== user?.id && (
                        <button
                          className={`btn btn--sm ${u.status === 'BANNED' ? '' : 'btn--danger'}`}
                          onClick={() => void act(() => api('PATCH', `/admin/users/${u.id}`, { status: u.status === 'BANNED' ? 'ACTIVE' : 'BANNED' }), users.reload)}
                        >
                          {u.status === 'BANNED' ? 'Entsperren' : 'Sperren'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === 'worlds' && (
        <Card title="Alle Spielwelten">
          <table className="table">
            <thead>
              <tr>
                <th>Welt</th>
                <th>Besitzer</th>
                <th>Spieler</th>
                <th>Spielzeit</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {worlds.data?.worlds.map((w) => (
                <tr key={w.id}>
                  <td>
                    <Link to={`/welten/${w.id}`}>{w.name}</Link>
                    <WorldBadges visibility={w.visibility} mode={w.mode} difficulty={w.difficulty} status={w.status} />
                  </td>
                  <td>@{w.owner.username}</td>
                  <td>
                    {w.memberCount}/{w.maxPlayers}
                  </td>
                  <td>
                    <GameClock clock={w.clock} compact />
                  </td>
                  <td className="right nowrap">
                    {isAdmin && w.status === 'ACTIVE' && (
                      <button className="btn btn--sm" onClick={() => void act(() => api('PATCH', `/admin/worlds/${w.id}/status`, { status: 'PAUSED' }), worlds.reload)}>
                        Pausieren
                      </button>
                    )}
                    {isAdmin && w.status !== 'ACTIVE' && (
                      <button className="btn btn--sm btn--primary" onClick={() => void act(() => api('PATCH', `/admin/worlds/${w.id}/status`, { status: 'ACTIVE' }), worlds.reload)}>
                        Aktivieren
                      </button>
                    )}{' '}
                    {isAdmin && w.status !== 'ARCHIVED' && (
                      <button
                        className="btn btn--sm btn--danger"
                        onClick={() => confirm(`„${w.name}“ archivieren?`) && void act(() => api('PATCH', `/admin/worlds/${w.id}/status`, { status: 'ARCHIVED' }), worlds.reload)}
                      >
                        Archivieren
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'audit' && (
        <Card title="Audit-Log (letzte 200 Einträge)" actions={<button className="btn btn--ghost btn--sm" onClick={() => void audit.reload()}>Aktualisieren</button>}>
          <table className="table">
            <thead>
              <tr>
                <th>Zeit</th>
                <th>Aktion</th>
                <th>Benutzer</th>
                <th>Welt</th>
                <th>Details</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {audit.data?.logs.map((l) => (
                <tr key={l.id}>
                  <td className="nowrap small">{fmtDateTime(l.createdAt)}</td>
                  <td className="mono small">{l.action}</td>
                  <td>{l.username ?? '–'}</td>
                  <td>{l.worldName ?? '–'}</td>
                  <td className="mono small ellipsis">{l.details ? JSON.stringify(l.details) : ''}</td>
                  <td className="small">{l.ipAddress ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
