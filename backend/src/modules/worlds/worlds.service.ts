import crypto from 'node:crypto';
import {
  GAME_SPEEDS,
  type CreateWorldInput,
  type WorldDetailDto,
  type WorldInviteDto,
  type WorldMemberRole,
  type WorldSummaryDto,
} from '@startup-sim/shared';
import { prisma } from '../../db.js';
import { config } from '../../config.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../http/errors.js';
import { clockEngine, clockStateFromRow } from '../../game/clock.js';
import { onlineUsers } from '../../realtime/presence.js';
import { bus } from '../../realtime/bus.js';
import type { AuthContext } from '../auth/middleware.js';
import { hasRole } from '../auth/middleware.js';
import type { Prisma } from '../../generated/prisma/client.js';

const worldInclude = {
  owner: { select: { id: true, username: true, displayName: true } },
  _count: { select: { members: true } },
} satisfies Prisma.WorldInclude;

type WorldWithOwner = Prisma.WorldGetPayload<{ include: typeof worldInclude }>;

function slugify(name: string) {
  const base = name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'welt'}-${crypto.randomBytes(3).toString('hex')}`;
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function generateInviteCode() {
  const bytes = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i++) s += INVITE_ALPHABET[bytes[i]! % INVITE_ALPHABET.length];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

export function toSummary(w: WorldWithOwner, myRole: WorldMemberRole | null): WorldSummaryDto {
  const running = clockEngine.getState(w.id);
  return {
    id: w.id,
    name: w.name,
    slug: w.slug,
    description: w.description,
    visibility: w.visibility,
    mode: w.mode,
    difficulty: w.difficulty,
    status: w.status,
    maxPlayers: w.maxPlayers,
    memberCount: w._count.members,
    owner: w.owner,
    myRole,
    autoSlowdown: w.autoSlowdown,
    clock: running ?? clockStateFromRow(w),
    createdAt: w.createdAt.toISOString(),
  };
}

export async function listWorlds(userId: string, scope: 'public' | 'mine') {
  if (scope === 'mine') {
    const memberships = await prisma.worldMember.findMany({
      where: { userId, world: { status: { not: 'ARCHIVED' } } },
      include: { world: { include: worldInclude } },
      orderBy: { lastSeenAt: 'desc' },
    });
    return memberships.map((m) => toSummary(m.world, m.role));
  }
  const worlds = await prisma.world.findMany({
    where: { visibility: 'PUBLIC', status: { in: ['ACTIVE', 'PAUSED'] } },
    include: { ...worldInclude, members: { where: { userId }, select: { role: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return worlds.map((w) => toSummary(w, w.members[0]?.role ?? null));
}

export async function createWorld(auth: AuthContext, input: CreateWorldInput) {
  const owned = await prisma.world.count({ where: { ownerId: auth.userId, status: { not: 'ARCHIVED' } } });
  if (owned >= config.MAX_OWNED_WORLDS_PER_USER && !hasRole(auth, 'ADMIN')) {
    throw new AppError(422, 'WORLD_LIMIT', `Du kannst höchstens ${config.MAX_OWNED_WORLDS_PER_USER} eigene Welten besitzen.`);
  }
  const speed = GAME_SPEEDS.find((s) => s.id === input.speed);
  if (!speed) throw badRequest('Unbekannte Spielgeschwindigkeit.');
  const startDate = input.gameStartDate ?? `${new Date().getUTCFullYear() + 1}-01-01`;
  const world = await prisma.$transaction(async (tx) => {
    const w = await tx.world.create({
      data: {
        name: input.name,
        slug: slugify(input.name),
        description: input.description ?? '',
        visibility: input.visibility,
        mode: input.mode,
        difficulty: input.difficulty,
        maxPlayers: input.maxPlayers,
        ownerId: auth.userId,
        gameStartDate: new Date(`${startDate}T00:00:00Z`),
        msPerGameDay: speed.msPerGameDay,
        lastTickAt: new Date(),
        settings: { speed: speed.id },
        members: { create: { userId: auth.userId, role: 'OWNER' } },
      },
      include: worldInclude,
    });
    await tx.worldEvent.create({
      data: { worldId: w.id, gameDay: 0, type: 'world.created', message: `Die Welt „${w.name}“ wurde gegründet.` },
    });
    if (input.visibility === 'PRIVATE') {
      await tx.worldInvite.create({
        data: { worldId: w.id, code: generateInviteCode(), createdById: auth.userId, maxUses: 25, expiresAt: new Date(Date.now() + 30 * 86_400_000) },
      });
    }
    return w;
  });
  await clockEngine.addWorld(world, { catchUp: false });
  return toSummary(world, 'OWNER');
}

async function getMembership(worldId: string, userId: string) {
  return prisma.worldMember.findUnique({ where: { worldId_userId: { worldId, userId } } });
}

/** Darf der Benutzer die Welt sehen? Private Welten nur für Mitglieder und Moderatoren/Admins. */
async function loadVisibleWorld(auth: AuthContext, worldId: string) {
  const world = await prisma.world.findUnique({ where: { id: worldId }, include: worldInclude });
  if (!world) throw notFound('Welt nicht gefunden.');
  const membership = await getMembership(worldId, auth.userId);
  if (world.visibility === 'PRIVATE' && !membership && !hasRole(auth, 'MODERATOR')) throw notFound('Welt nicht gefunden.');
  return { world, membership };
}

export async function getWorldDetail(auth: AuthContext, worldId: string): Promise<WorldDetailDto> {
  const { world, membership } = await loadVisibleWorld(auth, worldId);
  const [members, events] = await Promise.all([
    prisma.worldMember.findMany({
      where: { worldId },
      include: { user: { select: { username: true, displayName: true } } },
      orderBy: { joinedAt: 'asc' },
    }),
    prisma.worldEvent.findMany({ where: { worldId }, orderBy: { createdAt: 'desc' }, take: 30 }),
  ]);
  if (membership) {
    await prisma.worldMember.update({ where: { id: membership.id }, data: { lastSeenAt: new Date() } });
  }
  const online = new Set(onlineUsers(worldId));
  return {
    ...toSummary(world, membership?.role ?? null),
    members: members.map((m) => ({
      userId: m.userId,
      username: m.user.username,
      displayName: m.user.displayName,
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
      online: online.has(m.userId),
    })),
    events: events.map((e) => ({ id: e.id, gameDay: e.gameDay, type: e.type, message: e.message, createdAt: e.createdAt.toISOString() })),
  };
}

async function logWorldEvent(worldId: string, type: string, message: string) {
  const w = await prisma.world.findUnique({ where: { id: worldId }, select: { currentGameDay: true } });
  const ev = await prisma.worldEvent.create({ data: { worldId, gameDay: w?.currentGameDay ?? 0, type, message } });
  bus.emit('worldEvent', worldId, { id: ev.id, gameDay: ev.gameDay, type, message, createdAt: ev.createdAt.toISOString() });
}

/** Beitritt: öffentliche Welt direkt, private Welt nur mit gültigem Einladungscode. */
export async function joinWorld(auth: AuthContext, worldId: string, inviteCode?: string) {
  const world = await prisma.world.findUnique({ where: { id: worldId }, include: { _count: { select: { members: true } } } });
  if (!world || world.status === 'ARCHIVED') throw notFound('Welt nicht gefunden.');
  if (await getMembership(worldId, auth.userId)) throw conflict('Du bist bereits Mitglied dieser Welt.');
  if (world._count.members >= world.maxPlayers) throw new AppError(422, 'WORLD_FULL', 'Diese Welt hat die maximale Spielerzahl erreicht.');

  await prisma.$transaction(async (tx) => {
    if (world.visibility === 'PRIVATE') {
      if (!inviteCode) throw forbidden('Für diese private Welt wird ein Einladungscode benötigt.');
      // Atomare Einlösung: nur gültige, nicht erschöpfte Codes werden hochgezählt.
      // Bedingtes Update (MySQL und SQLite): zählt nur hoch, solange uses < maxUses gilt.
      const { count: used } = await tx.worldInvite.updateMany({
        where: {
          code: inviteCode.toUpperCase(),
          worldId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          uses: { lt: tx.worldInvite.fields.maxUses },
        },
        data: { uses: { increment: 1 } },
      });
      if (used !== 1) throw forbidden('Der Einladungscode ist ungültig oder abgelaufen.');
    }
    await tx.worldMember.create({ data: { worldId, userId: auth.userId, role: 'PLAYER' } });
  });
  await logWorldEvent(worldId, 'world.member_joined', `${auth.username} ist der Welt beigetreten.`);
  bus.emit('worldUpdated', worldId);
}

export async function joinByCode(auth: AuthContext, code: string) {
  const invite = await prisma.worldInvite.findUnique({ where: { code: code.trim().toUpperCase() } });
  if (!invite) throw forbidden('Der Einladungscode ist ungültig oder abgelaufen.');
  await joinWorld(auth, invite.worldId, invite.code);
  return invite.worldId;
}

export async function leaveWorld(auth: AuthContext, worldId: string) {
  const m = await getMembership(worldId, auth.userId);
  if (!m) throw notFound('Du bist kein Mitglied dieser Welt.');
  if (m.role === 'OWNER') throw new AppError(422, 'OWNER_CANNOT_LEAVE', 'Der Besitzer kann seine Welt nicht verlassen. Archiviere sie stattdessen.');
  await prisma.worldMember.delete({ where: { id: m.id } });
  await logWorldEvent(worldId, 'world.member_left', `${auth.username} hat die Welt verlassen.`);
  bus.emit('worldUpdated', worldId);
}

/** Welt-Verwaltung: Besitzer, Welt-Admins oder globale Admins. */
async function requireWorldManager(auth: AuthContext, worldId: string) {
  const world = await prisma.world.findUnique({ where: { id: worldId } });
  if (!world) throw notFound('Welt nicht gefunden.');
  const m = await getMembership(worldId, auth.userId);
  const isManager = m && (m.role === 'OWNER' || m.role === 'ADMIN');
  if (!isManager && !hasRole(auth, 'ADMIN')) throw forbidden('Nur Besitzer und Welt-Administratoren dürfen das.');
  return { world, membership: m };
}

export async function setWorldStatus(auth: AuthContext, worldId: string, status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED') {
  const { world } = await requireWorldManager(auth, worldId);
  if (world.status === status) return;
  if (world.status === 'ARCHIVED' && !hasRole(auth, 'ADMIN')) throw forbidden('Archivierte Welten kann nur ein Administrator reaktivieren.');
  if (world.status === 'ACTIVE') await clockEngine.removeWorld(worldId);
  const updated = await prisma.world.update({
    where: { id: worldId },
    // Bei Fortsetzung beginnt die Echtzeitmessung neu – pausierte Zeit wird nicht nachgeholt.
    data: { status, ...(status === 'ACTIVE' ? { lastTickAt: new Date() } : {}), clockVersion: { increment: 1 } },
  });
  if (status === 'ACTIVE') await clockEngine.addWorld(updated, { catchUp: false });
  const label = { ACTIVE: 'fortgesetzt', PAUSED: 'pausiert', ARCHIVED: 'archiviert' }[status];
  await logWorldEvent(worldId, `world.${status.toLowerCase()}`, `Die Welt wurde ${label}.`);
  bus.emit('worldUpdated', worldId);
}

export async function setWorldTimeScale(auth: AuthContext, worldId: string, timeScale: number) {
  const { world } = await requireWorldManager(auth, worldId);
  if (world.status === 'ARCHIVED') throw badRequest('Archivierte Welten können nicht vorgespult werden.');
  if (world.timeScale === timeScale) return;
  await clockEngine.setTimeScale(worldId, timeScale);
  await logWorldEvent(
    worldId,
    'world.time_scale',
    timeScale === 1 ? 'Die Spielzeit läuft wieder in normaler Geschwindigkeit.' : `Zeitraffer aktiviert: Die Spielzeit läuft ${timeScale}-mal so schnell.`,
  );
  bus.emit('worldUpdated', worldId);
}

export async function setAutoSlowdown(auth: AuthContext, worldId: string, autoSlowdown: boolean) {
  await requireWorldManager(auth, worldId);
  await prisma.world.update({ where: { id: worldId }, data: { autoSlowdown } });
  bus.emit('worldUpdated', worldId);
}

export async function listInvites(auth: AuthContext, worldId: string): Promise<WorldInviteDto[]> {
  await requireWorldManager(auth, worldId);
  const invites = await prisma.worldInvite.findMany({ where: { worldId, revokedAt: null }, orderBy: { createdAt: 'desc' } });
  return invites.map((i) => ({
    id: i.id,
    code: i.code,
    maxUses: i.maxUses,
    uses: i.uses,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
  }));
}

export async function createInvite(auth: AuthContext, worldId: string, maxUses: number, expiresInHours: number) {
  await requireWorldManager(auth, worldId);
  const invite = await prisma.worldInvite.create({
    data: { worldId, code: generateInviteCode(), createdById: auth.userId, maxUses, expiresAt: new Date(Date.now() + expiresInHours * 3_600_000) },
  });
  return invite;
}

export async function revokeInvite(auth: AuthContext, worldId: string, inviteId: string) {
  await requireWorldManager(auth, worldId);
  const res = await prisma.worldInvite.updateMany({ where: { id: inviteId, worldId, revokedAt: null }, data: { revokedAt: new Date() } });
  if (res.count === 0) throw notFound('Einladung nicht gefunden.');
}

export async function removeMember(auth: AuthContext, worldId: string, userId: string) {
  const { membership } = await requireWorldManager(auth, worldId);
  const target = await getMembership(worldId, userId);
  if (!target) throw notFound('Mitglied nicht gefunden.');
  if (target.role === 'OWNER') throw forbidden('Der Besitzer kann nicht entfernt werden.');
  if (target.role === 'ADMIN' && membership?.role !== 'OWNER' && !hasRole(auth, 'ADMIN')) throw forbidden('Nur der Besitzer kann Welt-Administratoren entfernen.');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { username: true } });
  await prisma.worldMember.delete({ where: { id: target.id } });
  await logWorldEvent(worldId, 'world.member_removed', `${user?.username ?? 'Ein Spieler'} wurde aus der Welt entfernt.`);
  bus.emit('userKicked', worldId, userId);
  bus.emit('worldUpdated', worldId);
}

export async function setMemberRole(auth: AuthContext, worldId: string, userId: string, role: 'ADMIN' | 'PLAYER') {
  const { membership } = await requireWorldManager(auth, worldId);
  if (membership?.role !== 'OWNER' && !hasRole(auth, 'ADMIN')) throw forbidden('Nur der Besitzer kann Rollen vergeben.');
  const target = await getMembership(worldId, userId);
  if (!target) throw notFound('Mitglied nicht gefunden.');
  if (target.role === 'OWNER') throw forbidden('Die Rolle des Besitzers kann nicht geändert werden.');
  await prisma.worldMember.update({ where: { id: target.id }, data: { role } });
  bus.emit('worldUpdated', worldId);
}

export async function isWorldMember(worldId: string, userId: string) {
  return !!(await getMembership(worldId, userId));
}
