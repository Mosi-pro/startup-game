import { NavLink, Outlet } from 'react-router-dom';
import { GAME_NAME, GAME_VERSION } from '@startup-sim/shared';
import { useAuth } from '../state/auth';
import { useConnection } from '../state/connection';
import { Logo } from './ui';
import { isDesktop } from '../platform';

export function Layout() {
  const { user, logout } = useAuth();
  const { state, chooseServer } = useConnection();
  const isStaff = user?.role === 'ADMIN' || user?.role === 'MODERATOR';
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <Logo />
          <div className="brand__name">{GAME_NAME}</div>
        </div>
        <nav className="nav">
          <NavLink to="/" end className="nav__item">
            Weltenübersicht
          </NavLink>
          <NavLink to="/welten/neu" className="nav__item">
            Neue Welt erstellen
          </NavLink>
          <NavLink to="/profil" className="nav__item">
            Profil & Sicherheit
          </NavLink>
          {isStaff && (
            <NavLink to="/admin" className="nav__item">
              Admin-Panel
            </NavLink>
          )}
        </nav>
        <div className="sidebar__foot">
          <div className="user-chip">
            <div className="avatar">{user?.displayName.slice(0, 1).toUpperCase()}</div>
            <div>
              <div className="user-chip__name">{user?.displayName}</div>
              <div className="user-chip__role">@{user?.username}</div>
            </div>
          </div>
          <button className="btn btn--ghost btn--sm" onClick={() => void logout()}>
            Abmelden
          </button>
          <div className="version-line left">
            v{GAME_VERSION} · {state.phase === 'ready' ? new URL(state.serverUrl).host : 'offline'}
            {isDesktop && (
              <>
                <br />
                <button className="linklike" onClick={chooseServer}>
                  Server wechseln
                </button>
              </>
            )}
          </div>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
