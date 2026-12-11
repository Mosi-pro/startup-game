import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { PROTOCOL_VERSION, type HealthResponse } from '@startup-sim/shared';
import { desktop, type ConnectionTestResult, type GameMode } from '../platform';
import { setBaseUrl } from '../api/client';

type ConnState =
  | { phase: 'checking' }
  | { phase: 'choose' }
  | { phase: 'offline'; message: string; serverUrl: string; versionMismatch: boolean; mode: GameMode }
  | { phase: 'ready'; serverUrl: string; health: HealthResponse; mode: GameMode };

interface ConnectionCtx {
  state: ConnState;
  /** Web: immer online. Desktop: gewählter Modus. */
  mode: GameMode | null;
  retry: () => void;
  switchMode: (mode: GameMode) => Promise<string | null>;
  /** Zur Moduswahl zurückkehren. */
  chooseMode: () => void;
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
 * Verbindung zum Spielserver.
 * Desktop: Beim ersten Start wählt der Spieler „Offline“ (Server auf diesem PC) oder „Online“
 * (offizieller Spielserver). Online wird bei Ausfall alle 15 Sekunden erneut versucht.
 */
export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ConnState>({ phase: 'checking' });
  const [mode, setMode] = useState<GameMode | null>(desktop ? null : 'online');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const check = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    let m: GameMode = 'online';
    if (desktop) {
      const cur = await desktop.getMode();
      if (!cur.mode) {
        setMode(null);
        setState({ phase: 'choose' });
        return;
      }
      m = cur.mode;
      setMode(m);
    }
    setState((s) => (s.phase === 'offline' ? s : { phase: 'checking' }));
    const r = desktop ? await desktop.testConnection() : await testWeb();
    const serverUrl = desktop ? await desktop.getServerUrl() : window.location.origin;
    const mismatch = !!r.health && r.health.protocolVersion !== PROTOCOL_VERSION;
    if (!r.ok || !r.health || mismatch) {
      setState({
        phase: 'offline',
        mode: m,
        serverUrl,
        versionMismatch: mismatch,
        message: mismatch
          ? `Deine Version ist nicht mehr aktuell (Server: v${r.health!.version}). Bitte lade die neue Version herunter.`
          : (r.error ?? 'Der Spielserver ist nicht erreichbar.'),
      });
      if (!mismatch && m === 'online') timer.current = setTimeout(() => void check(), 15_000);
      return;
    }
    setBaseUrl(desktop ? serverUrl : '');
    setState({ phase: 'ready', serverUrl, health: r.health, mode: m });
  }, []);

  const switchMode = useCallback(
    async (next: GameMode) => {
      if (!desktop) return null;
      if (timer.current) clearTimeout(timer.current);
      setState({ phase: 'checking' });
      const res = await desktop.setMode(next);
      if (!res.ok) {
        setState({ phase: 'offline', mode: next, serverUrl: '', versionMismatch: false, message: res.error ?? 'Moduswechsel fehlgeschlagen.' });
        return res.error ?? 'Moduswechsel fehlgeschlagen.';
      }
      await check();
      return null;
    },
    [check],
  );

  useEffect(() => {
    void check();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [check]);

  return (
    <Ctx.Provider value={{ state, mode, retry: () => void check(), switchMode, chooseMode: () => setState({ phase: 'choose' }) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useConnection() {
  const c = useContext(Ctx);
  if (!c) throw new Error('ConnectionProvider fehlt');
  return c;
}
