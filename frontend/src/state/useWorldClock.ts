import { useEffect, useState } from 'react';
import type { WorldClockState, WorldEventDto } from '@startup-sim/shared';
import { getSocket } from '../api/socket';

/**
 * Bezugszeitpunkt auf die eigene PC-Uhr setzen. Der Server rechnet den Fortschritt bis zum
 * Sendezeitpunkt hoch; würde der Client mit der Serverzeit rechnen, vervielfacht der Zeitraffer
 * jede Abweichung zwischen PC- und Serveruhr (bei x360 werden 5 s zu 30 Spielminuten).
 */
export function rebaseClock(c: WorldClockState | null): WorldClockState | null {
  return c ? { ...c, serverTime: new Date(Date.now()).toISOString() } : null;
}

/**
 * Abonniert eine Welt in Echtzeit: Spielzeit, Ereignisse, Anwesenheit.
 * Die Spielzeit selbst wird ausschließlich vom Server geführt.
 */
export function useWorldRealtime(worldId: string, initialClock: WorldClockState | null, onUpdate?: () => void) {
  const [clock, setClock] = useState<WorldClockState | null>(() => rebaseClock(initialClock));
  const [online, setOnline] = useState<string[]>([]);
  const [liveEvents, setLiveEvents] = useState<WorldEventDto[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    setClock((cur) => {
      // Kein Rückschritt: ein älterer REST-Stand ersetzt keinen neueren Live-Stand
      if (cur && initialClock && initialClock.currentGameDay < cur.currentGameDay && !initialClock.paused) return cur;
      return rebaseClock(initialClock);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialClock?.serverTime, initialClock?.paused]);

  useEffect(() => {
    const s = getSocket();
    const subscribe = () => {
      setConnected(true);
      s.emit('world:subscribe', worldId, (res) => {
        if (res.ok && res.clock) setClock(rebaseClock(res.clock));
      });
    };
    const onClock = (p: { worldId: string; clock: WorldClockState }) => p.worldId === worldId && setClock(rebaseClock(p.clock));
    const onEvent = (p: { worldId: string; event: WorldEventDto }) =>
      p.worldId === worldId && setLiveEvents((ev) => [p.event, ...ev].slice(0, 50));
    const onPresence = (p: { worldId: string; onlineUserIds: string[] }) => p.worldId === worldId && setOnline(p.onlineUserIds);
    const onUpdated = (p: { worldId: string }) => p.worldId === worldId && onUpdate?.();
    const onDisconnect = () => setConnected(false);

    s.on('connect', subscribe);
    s.on('disconnect', onDisconnect);
    s.on('world:clock', onClock);
    s.on('world:event', onEvent);
    s.on('world:presence', onPresence);
    s.on('world:updated', onUpdated);
    if (s.connected) subscribe();
    else s.connect();
    return () => {
      s.emit('world:unsubscribe', worldId);
      s.off('connect', subscribe);
      s.off('disconnect', onDisconnect);
      s.off('world:clock', onClock);
      s.off('world:event', onEvent);
      s.off('world:presence', onPresence);
      s.off('world:updated', onUpdated);
    };
  }, [worldId, onUpdate]);

  return { clock, online, liveEvents, connected };
}
