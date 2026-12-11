import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { PROTOCOL_VERSION, type ClientToServerEvents, type ServerToClientEvents } from '@startup-sim/shared';
import { resolveAuth, type AuthContext } from '../modules/auth/middleware.js';
import { isWorldMember } from '../modules/worlds/worlds.service.js';
import { clockEngine, clockStateFromRow } from '../game/clock.js';
import { prisma } from '../db.js';
import { logger } from '../logger.js';
import { addPresence, onlineUsers, removePresence } from './presence.js';
import { bus } from './bus.js';
import { isOriginAllowed } from '../http/cors.js';

interface SocketData {
  auth: AuthContext;
  worlds: Set<string>;
}

export function createSocketServer(httpServer: HttpServer) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
    path: '/socket.io',
    cors: { origin: (origin, cb) => cb(null, isOriginAllowed(origin)), credentials: false },
    pingInterval: 20_000,
    pingTimeout: 20_000,
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const protocol = Number(socket.handshake.auth?.protocolVersion ?? PROTOCOL_VERSION);
      if (protocol !== PROTOCOL_VERSION) return next(new Error('PROTOCOL_MISMATCH'));
      if (typeof token !== 'string') return next(new Error('UNAUTHORIZED'));
      socket.data.auth = await resolveAuth(token);
      socket.data.worlds = new Set();
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  const broadcastPresence = (worldId: string) => io.to(`world:${worldId}`).emit('world:presence', { worldId, onlineUserIds: onlineUsers(worldId) });

  io.on('connection', (socket) => {
    const { userId } = socket.data.auth;
    void socket.join(`user:${userId}`);

    socket.on('world:subscribe', async (worldId, ack) => {
      try {
        if (typeof worldId !== 'string' || typeof ack !== 'function') return;
        if (!(await isWorldMember(worldId, userId))) return ack({ ok: false, error: 'Kein Mitglied dieser Welt.' });
        if (!socket.data.worlds.has(worldId)) {
          socket.data.worlds.add(worldId);
          await socket.join(`world:${worldId}`);
          addPresence(worldId, userId);
          broadcastPresence(worldId);
        }
        let clock = clockEngine.getState(worldId);
        if (!clock) {
          const w = await prisma.world.findUnique({ where: { id: worldId } });
          if (w) clock = clockStateFromRow(w);
        }
        ack({ ok: true, clock: clock ?? undefined });
      } catch (err) {
        logger.error({ err }, 'world:subscribe fehlgeschlagen');
        ack({ ok: false, error: 'Serverfehler' });
      }
    });

    socket.on('world:unsubscribe', (worldId) => {
      if (!socket.data.worlds.delete(worldId)) return;
      void socket.leave(`world:${worldId}`);
      removePresence(worldId, userId);
      broadcastPresence(worldId);
    });

    socket.on('disconnect', () => {
      for (const worldId of socket.data.worlds) {
        removePresence(worldId, userId);
        broadcastPresence(worldId);
      }
    });
  });

  clockEngine.on('clock', (worldId, clock) => io.to(`world:${worldId}`).emit('world:clock', { worldId, clock }));
  clockEngine.on('event', (worldId, event) => io.to(`world:${worldId}`).emit('world:event', { worldId, event }));
  bus.on('worldEvent', (worldId, event) => io.to(`world:${worldId}`).emit('world:event', { worldId, event }));
  bus.on('worldUpdated', (worldId) => io.to(`world:${worldId}`).emit('world:updated', { worldId }));
  bus.on('userKicked', async (worldId, kickedUserId) => {
    const sockets = await io.in(`user:${kickedUserId}`).fetchSockets();
    for (const s of sockets) {
      if (s.data.worlds?.delete(worldId)) {
        s.leave(`world:${worldId}`);
        removePresence(worldId, kickedUserId);
      }
      s.emit('system:notice', { level: 'warning', message: 'Du wurdest aus einer Welt entfernt.' });
    }
    broadcastPresence(worldId);
  });
  bus.on('userBanned', (bannedId) => {
    io.in(`user:${bannedId}`).disconnectSockets(true);
  });

  return io;
}
