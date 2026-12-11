import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ConnectionProvider, useConnection } from './state/connection';
import { AuthProvider, useAuth } from './state/auth';
import { OfflinePage } from './pages/OfflinePage';
import { ModePage } from './pages/ModePage';
import { AuthPage } from './pages/AuthPage';
import { Layout } from './components/Layout';
import { LobbyPage } from './pages/LobbyPage';
import { CreateWorldPage } from './pages/CreateWorldPage';
import { GameShell } from './game/GameShell';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPage } from './pages/AdminPage';
import { Spinner } from './components/ui';

function Authed() {
  const { user, initializing } = useAuth();
  if (initializing) return <div className="status-screen"><Spinner label="Anmeldung wird wiederhergestellt …" /></div>;
  if (!user) return <AuthPage />;
  const staff = user.role === 'ADMIN' || user.role === 'MODERATOR';
  return (
    <HashRouter>
      <Routes>
        <Route path="welten/:id/*" element={<GameShell />} />
        <Route element={<Layout />}>
          <Route index element={<LobbyPage />} />
          <Route path="welten/neu" element={<CreateWorldPage />} />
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
  if (state.phase === 'choose') return <ModePage />;
  if (state.phase === 'checking') return <div className="status-screen"><Spinner label="Spiel wird geladen …" /></div>;
  if (state.phase === 'offline') return <OfflinePage message={state.message} serverUrl={state.serverUrl} versionMismatch={state.versionMismatch} mode={state.mode} />;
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
