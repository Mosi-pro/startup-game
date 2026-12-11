import { NavLink, Outlet } from 'react-router-dom';
import { GAME_VERSION } from '@startup-sim/shared';
import { useAuth } from '../state/auth';
import { useConnection } from '../state/connection';
import { useDownloads } from '../state/useDownloads';
import { Wordmark } from './ui';

export function Layout() {
  const { user, logout } = useAuth();
  const { state } = useConnection();
  const downloads = useDownloads();
  const setup = downloads?.files.find((f) => f.file.includes('Setup'));
  const isStaff = user?.role === 'ADMIN' || user?.role === 'MODERATOR';
  return (
    <div className="shell">
      <aside className="sidebar">
        <Wordmark size={26} />
        <nav className="nav">
          <div className="nav__group">Spiel</div>
          <NavLink to="/" end className="nav__item">
            Spielwelten
          </NavLink>
          <NavLink to="/welten/neu" className="nav__item">
            Neue Welt
          </NavLink>
          <div className="nav__group">Konto</div>
          <NavLink to="/profil" className="nav__item">
            Profil & Sicherheit
          </NavLink>
          {isStaff && (
            <NavLink to="/admin" className="nav__item">
              Administration
            </NavLink>
          )}
        </nav>
        <div className="sidebar__foot">
          {setup && (
            <a className="sidebar__download" href={setup.url}>
              Windows-App herunterladen
            </a>
          )}
          <div className="user-chip">
            <div className="avatar">{user?.displayName.slice(0, 1).toUpperCase()}</div>
            <div className="user-chip__text">
              <div className="user-chip__name">{user?.displayName}</div>
              <div className="user-chip__sub">@{user?.username}</div>
            </div>
            <button className="btn btn--ghost btn--sm" onClick={() => void logout()} title="Abmelden">
              Abmelden
            </button>
          </div>
          <div className="meta-line left">
            <span className={`dot ${state.phase === 'ready' ? 'dot--ok' : 'dot--danger'}`} /> {state.phase === 'ready' ? 'Verbunden' : 'Getrennt'} · v{GAME_VERSION}
          </div>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
