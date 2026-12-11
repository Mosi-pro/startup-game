import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { GAME_SPEEDS, type WorldDetailDto, type WorldInviteDto } from '@startup-sim/shared';
import { api } from '../api/client';
import { useAsync } from '../state/useAsync';
import { useAuth } from '../state/auth';
import { useWorldRealtime } from '../state/useWorldClock';
import { Alert, Card, Spinner, Stat, WorldBadges, fmtDateTime } from '../components/ui';
import { GameClock } from '../components/GameClock';

const ROLE_LABEL = { OWNER: 'Besitzer', ADMIN: 'Welt-Admin', PLAYER: 'Spieler' } as const;

function InvitesPanel({ worldId }: { worldId: string }) {
  const invites = useAsync(() => api<{ invites: WorldInviteDto[] }>('GET', `/worlds/${worldId}/invites`), [worldId]);
  const [maxUses, setMaxUses] = useState(10);
  const [hours, setHours] = useState(168);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const create = async () => {
    setErr(null);
    try {
      await api('POST', `/worlds/${worldId}/invites`, { maxUses, expiresInHours: hours });
      await invites.reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const revoke = async (id: string) => {
    await api('DELETE', `/worlds/${worldId}/invites/${id}`);
    await invites.reload();
  };
  const copy = async (code: string) => {
    await navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopied(code);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <Card title="Einladungscodes">
      <Alert>{err}</Alert>
      {invites.data?.invites.length ? (
        <table className="table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Nutzung</th>
              <th>Gültig bis</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {invites.data.invites.map((i) => {
              const expired = new Date(i.expiresAt) < new Date() || i.uses >= i.maxUses;
              return (
                <tr key={i.id} className={expired ? 'dim' : ''}>
                  <td className="mono">{i.code}</td>
                  <td>
                    {i.uses}/{i.maxUses}
                  </td>
                  <td>{fmtDateTime(i.expiresAt)}</td>
                  <td className="right nowrap">
                    <button className="btn btn--ghost btn--sm" onClick={() => void copy(i.code)}>
                      {copied === i.code ? 'Kopiert' : 'Kopieren'}
                    </button>{' '}
                    <button className="btn btn--danger btn--sm" onClick={() => void revoke(i.id)}>
                      Widerrufen
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="muted small">Keine aktiven Einladungscodes.</p>
      )}
      <div className="row gap wrap top-gap">
        <label className="inline-field">
          Max. Nutzungen <input type="number" min={1} max={1000} value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value))} />
        </label>
        <label className="inline-field">
          Gültigkeit
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            <option value={24}>1 Tag</option>
            <option value={168}>7 Tage</option>
            <option value={720}>30 Tage</option>
            <option value={2160}>90 Tage</option>
          </select>
        </label>
        <button className="btn btn--primary btn--sm" onClick={() => void create()}>
          Neuen Code erzeugen
        </button>
      </div>
    </Card>
  );
}

export function WorldPage({ embedded = false }: { embedded?: boolean }) {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const world = useAsync(() => api<{ world: WorldDetailDto }>('GET', `/worlds/${id}`).then((r) => r.world), [id]);
  const reload = world.reload;
  const onUpdate = useCallback(() => void reload(), [reload]);
  const rt = useWorldRealtime(id, world.data?.clock ?? null, onUpdate);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const events = useMemo(() => {
    const seen = new Set<string>();
    return [...rt.liveEvents, ...(world.data?.events ?? [])].filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
  }, [rt.liveEvents, world.data?.events]);

  if (world.loading && !world.data) return <div className="page"><Spinner /></div>;
  if (world.error || !world.data) return <div className="page"><Alert>{world.error ?? 'Welt nicht gefunden.'}</Alert></div>;

  const w = world.data;
  const onlineSet = new Set(rt.online.length ? rt.online : w.members.filter((m) => m.online).map((m) => m.userId));
  const isManager = w.myRole === 'OWNER' || w.myRole === 'ADMIN' || user?.role === 'ADMIN';
  const speed = GAME_SPEEDS.find((s) => s.msPerGameDay === w.clock.msPerGameDay);

  const act = async (fn: () => Promise<unknown>) => {
    setActionErr(null);
    try {
      await fn();
      await world.reload();
    } catch (e) {
      setActionErr((e as Error).message);
    }
  };

  const setStatus = (status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED') => {
    if (status === 'ARCHIVED' && !confirm('Welt wirklich archivieren? Die Spielzeit wird angehalten und die Welt ist für Spieler nicht mehr betretbar.')) return;
    void act(() => api('PATCH', `/worlds/${id}/status`, { status }));
  };
  const leave = async () => {
    if (!confirm('Diese Welt wirklich verlassen?')) return;
    try {
      await api('POST', `/worlds/${id}/leave`);
      nav('/');
    } catch (e) {
      setActionErr((e as Error).message);
    }
  };

  return (
    <div className={embedded ? 'gpage' : 'page'}>
      <header className="page__head world-head">
        <div>
          {!embedded && (
            <div className="crumbs">
              <Link to="/">Spielwelten</Link> / <span>{w.name}</span>
            </div>
          )}
          <h1>{w.name}</h1>
          <WorldBadges visibility={w.visibility} mode={w.mode} difficulty={w.difficulty} status={w.status} />
          {w.description && <p className="muted">{w.description}</p>}
        </div>
        <GameClock clock={rt.clock ?? w.clock} />
      </header>
      {!rt.connected && <Alert kind="warning">Echtzeitverbindung wird aufgebaut …</Alert>}
      <Alert>{actionErr}</Alert>

      <div className="stats">
        <Stat label="Spieltag" value={(rt.clock ?? w.clock).currentGameDay + 1} hint={`Start: ${new Date(w.clock.gameStartDate).toLocaleDateString('de-DE')}`} />
        <Stat label="Spieler" value={`${w.memberCount} / ${w.maxPlayers}`} hint={`${onlineSet.size} online`} />
        <Stat label="Geschwindigkeit" value={speed ? speed.label.split(' (')[0] : '–'} hint={speed?.label.match(/\((.*)\)/)?.[1]} />
        <Stat label="Deine Rolle" value={w.myRole ? ROLE_LABEL[w.myRole] : 'Beobachter'} />
      </div>

      <div className="grid-main">
        <Card title="Ereignisprotokoll">
          {events.length === 0 ? (
            <p className="muted">Noch keine Ereignisse.</p>
          ) : (
            <ul className="timeline">
              {events.map((e) => (
                <li key={e.id}>
                  <span className="timeline__day">Tag {e.gameDay + 1}</span>
                  <span>{e.message}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={`Mitspieler (${w.members.length})`}>
          <ul className="members">
            {w.members.map((m) => (
              <li key={m.userId}>
                <span className={`dot ${onlineSet.has(m.userId) ? 'dot--ok' : 'dot--off'}`} title={onlineSet.has(m.userId) ? 'online' : 'offline'} />
                <div className="grow">
                  <div>{m.displayName}</div>
                  <div className="muted small">
                    @{m.username} · {ROLE_LABEL[m.role]}
                  </div>
                </div>
                {isManager && m.role !== 'OWNER' && m.userId !== user?.id && (
                  <div className="row gap-sm">
                    {w.myRole === 'OWNER' && (
                      <button className="btn btn--ghost btn--sm" onClick={() => void act(() => api('PATCH', `/worlds/${id}/members/${m.userId}`, { role: m.role === 'ADMIN' ? 'PLAYER' : 'ADMIN' }))}>
                        {m.role === 'ADMIN' ? 'Zu Spieler' : 'Zu Admin'}
                      </button>
                    )}
                    <button
                      className="btn btn--danger btn--sm"
                      onClick={() => confirm(`${m.displayName} aus der Welt entfernen?`) && void act(() => api('DELETE', `/worlds/${id}/members/${m.userId}`))}
                    >
                      Entfernen
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {w.myRole && w.myRole !== 'OWNER' && (
            <button className="btn btn--ghost btn--sm top-gap" onClick={() => void leave()}>
              Welt verlassen
            </button>
          )}
        </Card>
      </div>

      {isManager && (
        <div className="grid-main">
          {w.visibility === 'PRIVATE' ? <InvitesPanel worldId={id} /> : (
            <Card title="Zugang">
              <p className="muted">Diese Welt ist öffentlich. Spieler können ihr bis zur Maximalzahl direkt beitreten.</p>
            </Card>
          )}
          <Card title="Weltverwaltung">
            <p className="muted small">Pausierte Welten halten die Spielzeit an. Beim Fortsetzen wird die Pausenzeit nicht nachgeholt.</p>
            <div className="row gap wrap">
              {w.status === 'ACTIVE' && (
                <button className="btn" onClick={() => setStatus('PAUSED')}>
                  Spielzeit pausieren
                </button>
              )}
              {w.status !== 'ACTIVE' && (
                <button className="btn btn--primary" onClick={() => setStatus('ACTIVE')}>
                  Spielzeit fortsetzen
                </button>
              )}
              {w.status !== 'ARCHIVED' && w.myRole === 'OWNER' && (
                <button className="btn btn--danger" onClick={() => setStatus('ARCHIVED')}>
                  Welt archivieren
                </button>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
