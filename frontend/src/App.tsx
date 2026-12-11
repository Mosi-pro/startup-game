import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ConnectionProvider, useConnection } from './state/connection';
import { AuthProvider, useAuth } from './state/auth';
import { ServerErrorPage, ServerSetupPage } from './pages/ServerSetupPage';
import { AuthPage } from './pages/AuthPage';
import { Layout } from './components/Layout';
import { LobbyPage } from './pages/LobbyPage';
import { CreateWorldPage } from './pages/CreateWorldPage';
import { WorldPage } from './pages/WorldPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPage } from './pages/AdminPage';
import { Spinner } from './components/ui';

function Authed() {
  const { user, initializing } = useAuth();
  if (initializing) return <div className="center-screen"><Spinner label="Sitzung wird wiederhergestellt …" /></div>;
  if (!user) return <AuthPage />;
  const staff = user.role === 'ADMIN' || user.role === 'MODERATOR';
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<LobbyPage />} />
          <Route path="welten/neu" element={<CreateWorldPage />} />
          <Route path="welten/:id" element={<WorldPage />} />
          <Route path="profil" element={<ProfilePage />} />
          {staff && <Route path="admin" element={<AdminPage />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

function Gate() {
  const { state } = useConnection();
  if (state.phase === 'checking') return <div className="center-screen"><Spinner label="Verbinde mit Server …" /></div>;
  if (state.phase === 'setup') return <ServerSetupPage reason={state.reason} />;
  if (state.phase === 'error') return <ServerErrorPage message={state.message} />;
  return (
    <AuthProvider>
      <Authed />
    </AuthProvider>
  );
}

export function App() {
  return (
    <ConnectionProvider>
      <Gate />
    </ConnectionProvider>
  );
}
