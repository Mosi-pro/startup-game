import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthResponse, UserDto } from '@startup-sim/shared';
import { api, applyAuth, onAuthChange, refreshSession } from '../api/client';
import { closeSocket } from '../api/socket';
import { isDesktop } from '../platform';

interface AuthCtx {
  user: UserDto | null;
  initializing: boolean;
  login: (login: string, password: string) => Promise<void>;
  register: (data: { email: string; username: string; password: string; displayName?: string }) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDto | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    const off = onAuthChange((a) => {
      setUser(a?.user ?? null);
      if (!a) closeSocket();
    });
    // Automatische Anmeldung mit gespeicherter Sitzung
    void refreshSession().finally(() => setInitializing(false));
    return () => {
      off();
    };
  }, []);

  const login = useCallback(async (login: string, password: string) => {
    const res = await api<AuthResponse>('POST', '/auth/login', { login, password, clientType: isDesktop ? 'DESKTOP' : 'WEB' });
    await applyAuth(res);
  }, []);

  const register = useCallback(async (data: { email: string; username: string; password: string; displayName?: string }) => {
    const res = await api<AuthResponse>('POST', '/auth/register', data);
    await applyAuth(res);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('POST', '/auth/logout');
    } catch {
      /* Sitzung evtl. schon ungültig */
    }
    await applyAuth(null);
  }, []);

  return <Ctx.Provider value={{ user, initializing, login, register, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider fehlt');
  return c;
}
