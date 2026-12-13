import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { gameDayToDate, type CatalogDto, type GameStateDto, type WorldClockState, type WorldDetailDto, type WorldEventDto } from '@startup-sim/shared';
import { api, ApiError } from '../api/client';
import { useWorldRealtime } from '../state/useWorldClock';

interface GameCtx {
  worldId: string;
  world: WorldDetailDto;
  clock: WorldClockState | null;
  connected: boolean;
  online: string[];
  /** Live-Ereignisse der Welt (neueste zuerst) */
  liveEvents: WorldEventDto[];
  state: GameStateDto;
  catalog: CatalogDto | null;
  /** Erhöht sich bei jedem neuen Spieltag – Seiten laden damit ihre Daten neu */
  dayTick: number;
  reload: () => Promise<void>;
  reloadWorld: () => Promise<void>;
  dayLabel: (gameDay: number | null | undefined) => string;
}

const Ctx = createContext<GameCtx | null>(null);
let catalogCache: CatalogDto | null = null;

export type LoadResult = { kind: 'loading' } | { kind: 'error'; message: string; notMember: boolean } | { kind: 'ready' };

export function GameProvider({ worldId, children, fallback }: { worldId: string; children: ReactNode; fallback: (r: LoadResult) => ReactNode }) {
  const [world, setWorld] = useState<WorldDetailDto | null>(null);
  const [state, setState] = useState<GameStateDto | null>(null);
  const [catalog, setCatalog] = useState<CatalogDto | null>(catalogCache);
  const [error, setError] = useState<{ message: string; notMember: boolean } | null>(null);
  const [dayTick, setDayTick] = useState(0);

  const reloadWorld = useCallback(async () => {
    const r = await api<{ world: WorldDetailDto }>('GET', `/worlds/${worldId}`);
    setWorld(r.world);
  }, [worldId]);

  const reload = useCallback(async () => {
    try {
      setState(await api<GameStateDto>('GET', `/worlds/${worldId}/game/state`));
      setError(null);
    } catch (e) {
      setError({ message: (e as Error).message, notMember: e instanceof ApiError && e.status === 403 });
    }
  }, [worldId]);

  useEffect(() => {
    setState(null);
    setWorld(null);
    void reloadWorld().catch((e) => setError({ message: (e as Error).message, notMember: false }));
    void reload();
    if (!catalogCache) {
      void api<CatalogDto>('GET', `/worlds/${worldId}/game/catalog`).then((c) => {
        catalogCache = c;
        setCatalog(c);
      });
    }
  }, [worldId, reload, reloadWorld]);

  const onUpdate = useCallback(() => void reloadWorld(), [reloadWorld]);
  const rt = useWorldRealtime(worldId, world?.clock ?? null, onUpdate);

  // Neuer Spieltag -> Zustand neu laden. Im Zeitraffer wechseln die Tage im Sekundentakt:
  // Ladevorgänge werden deshalb gebündelt (nie zwei gleichzeitig, höchstens alle 1,5 s),
  // damit sich Anfragen nicht stauen und die Oberfläche flüssig bleibt.
  const lastDay = useRef<number | null>(null);
  const loading = useRef(false);
  const pending = useRef(false);
  const lastLoad = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runReload = useCallback(async () => {
    if (loading.current) {
      pending.current = true;
      return;
    }
    loading.current = true;
    pending.current = false;
    try {
      await reload();
      setDayTick((x) => x + 1);
    } finally {
      lastLoad.current = Date.now();
      loading.current = false;
      if (pending.current) schedule();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);
  const schedule = useCallback(() => {
    if (timer.current) return;
    const wait = Math.max(400, 1500 - (Date.now() - lastLoad.current));
    timer.current = setTimeout(() => {
      timer.current = null;
      void runReload();
    }, wait);
  }, [runReload]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    const day = rt.clock?.currentGameDay;
    if (day == null) return;
    if (lastDay.current != null && day !== lastDay.current) schedule();
    lastDay.current = day;
  }, [rt.clock?.currentGameDay, schedule]);

  const value = useMemo<GameCtx | null>(() => {
    if (!world || !state) return null;
    const fmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
    return {
      worldId,
      world,
      clock: rt.clock ?? world.clock,
      connected: rt.connected,
      online: rt.online,
      liveEvents: rt.liveEvents,
      state,
      catalog,
      dayTick,
      reload,
      reloadWorld,
      dayLabel: (d) => (d == null ? '–' : fmt.format(gameDayToDate(state.gameStartDate, d))),
    };
  }, [world, state, catalog, dayTick, reload, reloadWorld, rt.clock, rt.connected, rt.online, rt.liveEvents, worldId]);

  if (error && !state) return <>{fallback({ kind: 'error', ...error })}</>;
  if (!value) return <>{fallback({ kind: 'loading' })}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useGame() {
  const c = useContext(Ctx);
  if (!c) throw new Error('GameProvider fehlt');
  return c;
}
