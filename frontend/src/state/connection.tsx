import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { PROTOCOL_VERSION, type HealthResponse } from '@startup-sim/shared';
import { desktop, type ConnectionTestResult } from '../platform';
import { setBaseUrl } from '../api/client';

type ConnState =
  | { phase: 'checking' }
  | { phase: 'setup'; reason?: string } // Desktop: noch kein Server gewählt oder nicht erreichbar
  | { phase: 'error'; message: string }
  | { phase: 'ready'; serverUrl: string; health: HealthResponse };

interface ConnectionCtx {
  state: ConnState;
  retry: () => void;
  chooseServer: () => void;
  connectTo: (url: string) => Promise<ConnectionTestResult>;
}

const Ctx = createContext<ConnectionCtx | null>(null);

async function testWeb(): Promise<ConnectionTestResult> {
  const t0 = performance.now();
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    const health = (await res.json()) as HealthResponse;
    return { ok: res.ok, health, latencyMs: Math.round(performance.now() - t0), error: res.ok ? undefined : 'Datenbank des Servers nicht erreichbar.' };
  } catch {
    return { ok: false, error: 'Server nicht erreichbar.' };
  }
}

function protocolError(h?: HealthResponse) {
  if (h && h.protocolVersion !== PROTOCOL_VERSION) {
    return `Version passt nicht: Server v${h.version} (Protokoll ${h.protocolVersion}), Client Protokoll ${PROTOCOL_VERSION}. Bitte Client aktualisieren.`;
  }
  return null;
}

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ConnState>({ phase: 'checking' });

  const check = useCallback(async () => {
    setState({ phase: 'checking' });
    if (desktop) {
      const url = await desktop.getServerUrl();
      if (!url) return setState({ phase: 'setup' });
      const r = await desktop.testConnection(url);
      const pErr = protocolError(r.health);
      if (!r.ok || !r.health || pErr) return setState({ phase: 'setup', reason: pErr ?? r.error ?? 'Server nicht erreichbar.' });
      setBaseUrl(url);
      return setState({ phase: 'ready', serverUrl: url, health: r.health });
    }
    const r = await testWeb();
    const pErr = protocolError(r.health);
    if (!r.ok || !r.health || pErr) return setState({ phase: 'error', message: pErr ?? r.error ?? 'Server nicht erreichbar.' });
    setBaseUrl('');
    setState({ phase: 'ready', serverUrl: window.location.origin, health: r.health });
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  const connectTo = useCallback(async (url: string) => {
    if (!desktop) return { ok: false, error: 'Nur im Desktop-Client verfügbar.' };
    const r = await desktop.testConnection(url);
    const pErr = protocolError(r.health);
    if (r.ok && r.health && !pErr) {
      await desktop.setServerUrl(url);
      setBaseUrl(url);
      setState({ phase: 'ready', serverUrl: url, health: r.health });
    }
    return pErr ? { ...r, ok: false, error: pErr } : r;
  }, []);

  return (
    <Ctx.Provider value={{ state, retry: () => void check(), chooseServer: () => setState({ phase: 'setup' }), connectTo }}>
      {children}
    </Ctx.Provider>
  );
}

export function useConnection() {
  const c = useContext(Ctx);
  if (!c) throw new Error('ConnectionProvider fehlt');
  return c;
}
