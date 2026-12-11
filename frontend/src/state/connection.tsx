import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { PROTOCOL_VERSION, type HealthResponse } from '@startup-sim/shared';
import { desktop, type ConnectionTestResult } from '../platform';
import { setBaseUrl } from '../api/client';

type ConnState =
  | { phase: 'checking' }
  | { phase: 'offline'; message: string; serverUrl: string; versionMismatch: boolean }
  | { phase: 'ready'; serverUrl: string; health: HealthResponse };

interface ConnectionCtx {
  state: ConnState;
  retry: () => void;
}

const Ctx = createContext<ConnectionCtx | null>(null);

async function testWeb(): Promise<ConnectionTestResult> {
  const t0 = performance.now();
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    const health = (await res.json()) as HealthResponse;
    return { ok: res.ok, health, latencyMs: Math.round(performance.now() - t0), error: res.ok ? undefined : 'Die Datenbank des Spielservers antwortet nicht.' };
  } catch {
    return { ok: false, error: 'Der Spielserver ist nicht erreichbar.' };
  }
}

/**
 * Verbindung zum Spielserver. Web: gleicher Ursprung. Desktop: fest eingebaute
 * Serveradresse – Spieler müssen nichts konfigurieren. Ist der Server nicht
 * erreichbar, wird automatisch alle 15 Sekunden erneut versucht.
 */
export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ConnState>({ phase: 'checking' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const check = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    setState((s) => (s.phase === 'offline' ? s : { phase: 'checking' }));
    const serverUrl = desktop ? await desktop.getServerUrl() : window.location.origin;
    const r = desktop ? await desktop.testConnection() : await testWeb();
    const mismatch = !!r.health && r.health.protocolVersion !== PROTOCOL_VERSION;
    if (!r.ok || !r.health || mismatch) {
      setState({
        phase: 'offline',
        serverUrl,
        versionMismatch: mismatch,
        message: mismatch
          ? `Deine Version ist nicht mehr aktuell (Server: v${r.health!.version}). Bitte lade die neue Version herunter.`
          : (r.error ?? 'Der Spielserver ist nicht erreichbar.'),
      });
      if (!mismatch) timer.current = setTimeout(() => void check(), 15_000);
      return;
    }
    setBaseUrl(desktop ? serverUrl : '');
    setState({ phase: 'ready', serverUrl, health: r.health });
  }, []);

  useEffect(() => {
    void check();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [check]);

  return <Ctx.Provider value={{ state, retry: () => void check() }}>{children}</Ctx.Provider>;
}

export function useConnection() {
  const c = useContext(Ctx);
  if (!c) throw new Error('ConnectionProvider fehlt');
  return c;
}
