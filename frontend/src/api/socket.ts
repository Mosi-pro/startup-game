import { io, type Socket } from 'socket.io-client';
import { PROTOCOL_VERSION, type ClientToServerEvents, type ServerToClientEvents } from '@startup-sim/shared';
import { getAccessToken, getBaseUrl, refreshSession } from './client';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
let socket: GameSocket | null = null;

export function getSocket(): GameSocket {
  if (socket) return socket;
  socket = io(getBaseUrl() || undefined, {
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    auth: (cb) => cb({ token: getAccessToken(), protocolVersion: PROTOCOL_VERSION }),
    reconnectionDelayMax: 10_000,
  });
  socket.on('connect_error', async (err) => {
    if (err.message === 'UNAUTHORIZED') {
      // Token abgelaufen -> erneuern und erneut verbinden
      if (await refreshSession()) socket?.connect();
    }
  });
  return socket;
}

export function closeSocket() {
  socket?.disconnect();
  socket = null;
}
