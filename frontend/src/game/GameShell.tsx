import { Link, NavLink, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { currentGameDateTime, formatGameTime, TIME_SCALES, usesInventory, type WorldClockState } from '@startup-sim/shared';
import { useEffect, useRef, useState } from 'react';
import { GameProvider, useGame, type LoadResult } from './GameContext';
import { Money } from './widgets';
import { api } from '../api/client';
import { Logo, Spinner, Alert } from '../components/ui';
import { useAuth } from '../state/auth';
import { useConnection } from '../state/connection';
import { Cockpit } from './pages/Cockpit';
import { Founding } from './pages/Founding';
import { Operations } from './pages/Operations';
import { BankPage } from './pages/Bank';
import { TaxOffice } from './pages/TaxOffice';
import { Authorities } from './pages/Authorities';
import { Mail } from './pages/Mail';
import { Reports } from './pages/Reports';
import { Orders } from './pages/Orders';
import { TvPitch } from './pages/TvPitch';
import { Team } from './pages/Team';
import { Website } from './pages/Website';
import { Build } from './pages/Build';
import { Inventory } from './pages/Inventory';
import { Finance } from './pages/Finance';
import { Risks } from './pages/Risks';
import { WorldPage } from '../pages/WorldPage';

const LEGAL_SHORT: Record<string, string> = { EINZELUNTERNEHMEN: 'Einzelunternehmen', UG: 'UG (haftungsbeschränkt)', GMBH: 'GmbH' };

function Clock({ clock }: { clock: WorldClockState | null }) {
  const [, setT] = useState(0);
  const fast = (clock?.timeScale ?? 1) > 1;
  useEffect(() => {
    const i = setInterval(() => setT((x) => x + 1), fast ? 250 : 1000);
    return () => clearInterval(i);
  }, [fast]);
  if (!clock) return null;
  const d = currentGameDateTime(clock);
  const date = d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return (
    <div className="topbar__clock" title={`Spieltag ${clock.currentGameDay + 1}`}>
      <span className={`dot ${clock.paused ? 'dot--warn' : 'dot--ok'}`} />
      <span className="topbar__date">{date}</span>
      <span className="topbar__time num">{clock.paused ? 'pausiert' : formatGameTime(d)}</span>
    </div>
  );
}

/** Zeitsteuerung: Pause und Zeitraffer. Nur Besitzer/Welt-Admins dürfen sie bedienen. */
function TimeControl() {
  const g = useGame();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canManage = g.world.myRole === 'OWNER' || g.world.myRole === 'ADMIN';
  const paused = g.world.status !== 'ACTIVE';
  const scale = g.clock?.timeScale ?? 1;
  if (g.world.status === 'ARCHIVED') return null;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await g.reloadWorld();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const setPaused = (p: boolean) => run(() => api('PATCH', `/worlds/${g.worldId}/status`, { status: p ? 'PAUSED' : 'ACTIVE' }));
  const setScale = (s: number) =>
    run(async () => {
      if (paused) await api('PATCH', `/worlds/${g.worldId}/status`, { status: 'ACTIVE' });
      if (s !== scale) await api('PATCH', `/worlds/${g.worldId}/time-scale`, { timeScale: s });
    });

  if (!canManage) {
    return scale > 1 && !paused ? (
      <span className="timectl__badge" title="Der Besitzer der Welt hat den Zeitraffer eingeschaltet">
        Zeitraffer x{scale}
      </span>
    ) : null;
  }
  return (
    <div className="timectl" role="group" aria-label="Spielzeit steuern" title={error ?? 'Spielzeit anhalten oder vorspulen'}>
      <button type="button" className={`timectl__btn ${paused ? 'is-active' : ''}`} disabled={busy || paused} onClick={() => void setPaused(true)} aria-label="Pause">
        <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true">
          <rect x="0" y="0" width="3.5" height="12" rx="1" fill="currentColor" />
          <rect x="6.5" y="0" width="3.5" height="12" rx="1" fill="currentColor" />
        </svg>
      </button>
      {TIME_SCALES.map((s) => (
        <button
          key={s}
          type="button"
          className={`timectl__btn num ${!paused && scale === s ? 'is-active' : ''}`}
          disabled={busy || (!paused && scale === s)}
          onClick={() => void setScale(s)}
        >
          x{s}
        </button>
      ))}
      <button
        type="button"
        className={`timectl__btn timectl__brake ${g.world.autoSlowdown ? 'is-active' : ''}`}
        disabled={busy}
        title={g.world.autoSlowdown ? 'Auto-Bremse an: Bei Post vom Amt, Mahnungen, Kundenanfragen oder Bewerbungen schaltet der Zeitraffer auf x1' : 'Auto-Bremse aus'}
        onClick={() => void run(() => api('PATCH', `/worlds/${g.worldId}/auto-slowdown`, { autoSlowdown: !g.world.autoSlowdown }))}
      >
        Auto-Bremse {g.world.autoSlowdown ? 'an' : 'aus'}
      </button>
      {error && <span className="timectl__err">{error}</span>}
    </div>
  );
}

/** Hinweise bei wichtigen Ereignissen (z. B. wenn die Auto-Bremse den Zeitraffer stoppt). */
function Toasts() {
  const g = useGame();
  const [shown, setShown] = useState<{ id: string; text: string }[]>([]);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const fresh = g.liveEvents.filter((e) => e.type === 'alert.slowdown' && !seen.current.has(e.id));
    if (fresh.length === 0) return;
    for (const e of fresh) seen.current.add(e.id);
    setShown((s) => [...fresh.map((e) => ({ id: e.id, text: e.message })), ...s].slice(0, 3));
  }, [g.liveEvents]);
  useEffect(() => {
    if (shown.length === 0) return;
    const t = setTimeout(() => setShown((s) => s.slice(0, -1)), 9000);
    return () => clearTimeout(t);
  }, [shown]);
  if (shown.length === 0) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {shown.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.text}</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShown((s) => s.filter((x) => x.id !== t.id))} aria-label="Hinweis schließen">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

function NavItem({ to, label, badge, end }: { to: string; label: string; badge?: number; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className="gnav__item">
      <span>{label}</span>
      {!!badge && <span className="gnav__badge">{badge}</span>}
    </NavLink>
  );
}

function Shell() {
  const g = useGame();
  const offline = useConnection().mode === 'local';
  const { user } = useAuth();
  const c = g.state.company;
  const base = `/welten/${g.worldId}`;
  return (
    <div className="gshell">
      <aside className="gside">
        <Link to="/" className="gside__brand" title="Alle Spielwelten">
          <Logo size={26} />
          <div>
            <div className="gside__world">{g.world.name}</div>
            <div className="gside__sub">Spielwelt wechseln</div>
          </div>
        </Link>
        {c ? (
          <div className="gside__company">
            <div className="gside__company-name">{c.name}</div>
            <div className="gside__sub">
              {LEGAL_SHORT[c.legalForm] ?? c.legalForm} · {c.cityName}
            </div>
          </div>
        ) : (
          <div className="gside__company">
            <div className="gside__company-name">Noch kein Unternehmen</div>
            <div className="gside__sub">Privatperson</div>
          </div>
        )}
        <nav className="gnav">
          <div className="gnav__group">Unternehmen</div>
          <NavItem to={base} end label="Cockpit" />
          {c ? <NavItem to={`${base}/betrieb`} label="Betrieb & Preise" /> : <NavItem to={`${base}/gruendung`} label="Unternehmen gründen" />}
          {c && <NavItem to={`${base}/auftraege`} label="Kunden & Aufträge" badge={g.state.openDealRequests || undefined} />}
          {c && usesInventory(c.industryId) && <NavItem to={`${base}/lager`} label="Einkauf & Lager" badge={(g.state.stockAlert ? 1 : 0) + g.state.overdueSupplierInvoices || undefined} />}
          {c && <NavItem to={`${base}/team`} label="Team & Personal" badge={g.state.newApplicants || undefined} />}
          {c && <NavItem to={`${base}/website`} label="Website & Shop" />}
          {c && <NavItem to={`${base}/standort`} label="Standort & Bau" badge={g.state.projectActions || undefined} />}
          {c && <NavItem to={`${base}/tv-pitch`} label="TV-Pitch" badge={g.state.pitchAction ? 1 : undefined} />}
          <NavItem to={`${base}/auswertungen`} label="Auswertungen" />
          <div className="gnav__group">Finanzen & Verwaltung</div>
          <NavItem to={`${base}/bank`} label="Bank" />
          {c && <NavItem to={`${base}/finanzierung`} label="Finanzierung" badge={g.state.financeAlerts || undefined} />}
          {c && <NavItem to={`${base}/risiken`} label="Risiken & Versicherungen" badge={g.state.openEvents || undefined} />}
          <NavItem to={`${base}/finanzamt`} label="Finanzamt" badge={g.state.openFilings + g.state.overdueLiabilities || undefined} />
          <NavItem to={`${base}/behoerden`} label="Behörden" badge={g.state.openCases || undefined} />
          <NavItem to={`${base}/post`} label="Posteingang" badge={g.state.unreadLetters || undefined} />
          <div className="gnav__group">Welt</div>
          <NavItem to={`${base}/welt`} label="Mitspieler & Welt" />
        </nav>
        <div className="gside__foot">
          <div className="gside__user">
            <div className="avatar avatar--dark">{user?.displayName.slice(0, 1).toUpperCase()}</div>
            <div className="grow">
              <div className="gside__user-name">{user?.displayName}</div>
              <div className="gside__sub">
                <span className={`dot ${g.connected ? 'dot--ok' : 'dot--danger'}`} /> {g.connected ? (offline ? 'Offline-Modus' : 'Online · verbunden') : 'Verbindung wird aufgebaut'}
              </div>
            </div>
          </div>
        </div>
      </aside>
      <div className="gmain">
        <header className="topbar">
          <Clock clock={g.clock} />
          <TimeControl />
          <div className="topbar__spacer" />
          {c && c.demandBoostUntilDay != null && c.demandBoostUntilDay >= g.state.gameDay && (
            <span className="boost-badge" title={`TV-Effekt bis ${g.dayLabel(c.demandBoostUntilDay)}`}>
              TV-Effekt +{Math.round((c.demandBoostFactor - 1) * 100)} % Nachfrage
            </span>
          )}
          {c && (
            <Link to={`${base}/bank`} className="topbar__acct" title="Geschäftskonto">
              <span>Geschäftskonto</span>
              <Money cents={c.bankBalanceCents} strong />
            </Link>
          )}
          <Link to={`${base}/bank?konto=privat`} className="topbar__acct" title="Privatkonto">
            <span>Privatkonto</span>
            <Money cents={g.state.privateBalanceCents} strong />
          </Link>
          <Link to={`${base}/post`} className={`topbar__mail ${g.state.unreadLetters ? 'has' : ''}`} title="Posteingang">
            Post{g.state.unreadLetters ? ` (${g.state.unreadLetters})` : ''}
          </Link>
        </header>
        <Toasts />
        {g.world.status !== 'ACTIVE' && <div className="banner">Diese Welt ist {g.world.status === 'PAUSED' ? 'pausiert' : 'archiviert'} – die Spielzeit steht still.</div>}
        <main className="gcontent">
          <Routes>
            <Route index element={<Cockpit />} />
            <Route path="gruendung" element={c ? <Navigate to={base} replace /> : <Founding />} />
            <Route path="betrieb" element={c ? <Operations /> : <Navigate to={`${base}/gruendung`} replace />} />
            <Route path="bank" element={<BankPage />} />
            <Route path="finanzamt" element={<TaxOffice />} />
            <Route path="behoerden" element={<Authorities />} />
            <Route path="post" element={<Mail />} />
            <Route path="auswertungen" element={<Reports />} />
            <Route path="auftraege" element={c ? <Orders /> : <Navigate to={`${base}/gruendung`} replace />} />
            <Route path="finanzierung" element={c ? <Finance /> : <Navigate to={`${base}/gruendung`} replace />} />
            <Route path="risiken" element={c ? <Risks /> : <Navigate to={`${base}/gruendung`} replace />} />
            <Route path="lager" element={c ? <Inventory /> : <Navigate to={`${base}/gruendung`} replace />} />
            <Route path="team" element={c ? <Team /> : <Navigate to={`${base}/gruendung`} replace />} />
            <Route path="website" element={c ? <Website /> : <Navigate to={`${base}/gruendung`} replace />} />
            <Route path="standort" element={c ? <Build /> : <Navigate to={`${base}/gruendung`} replace />} />
            <Route path="tv-pitch" element={c ? <TvPitch /> : <Navigate to={`${base}/gruendung`} replace />} />
            <Route path="welt" element={<WorldPage embedded />} />
            <Route path="*" element={<Navigate to={base} replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

function Fallback({ r }: { r: LoadResult }) {
  if (r.kind === 'loading')
    return (
      <div className="status-screen">
        <Spinner label="Spielwelt wird geladen …" />
      </div>
    );
  if (r.kind === 'error' && r.notMember) return <Navigate to="/" replace />;
  return (
    <div className="status-screen">
      <div className="status-card">
        <Alert>{r.kind === 'error' ? r.message : ''}</Alert>
        <Link to="/" className="btn">
          Zurück zu den Spielwelten
        </Link>
      </div>
    </div>
  );
}

export function GameShell() {
  const { id = '' } = useParams();
  return (
    <GameProvider key={id} worldId={id} fallback={(r) => <Fallback r={r} />}>
      <Shell />
    </GameProvider>
  );
}
