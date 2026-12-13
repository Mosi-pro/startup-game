import { Router } from 'express';
import { z } from 'zod';
import { createInviteSchema, createWorldSchema, joinWorldSchema, updateWorldStatusSchema, updateWorldTimeScaleSchema, autoSlowdownSchema } from '@startup-sim/shared';
import { parseBody } from '../../http/errors.js';
import { requireAuth } from '../auth/middleware.js';
import { audit } from '../../audit.js';
import * as svc from './worlds.service.js';

export const worldsRouter = Router();
worldsRouter.use(requireAuth);

worldsRouter.get('/', async (req, res) => {
  const scope = req.query.scope === 'mine' ? 'mine' : 'public';
  res.json({ worlds: await svc.listWorlds(req.auth!.userId, scope) });
});

worldsRouter.post('/', async (req, res) => {
  const input = parseBody(createWorldSchema, req.body);
  const world = await svc.createWorld(req.auth!, input);
  await audit('world.create', { userId: req.auth!.userId, worldId: world.id, ip: req.ip, details: { name: world.name, visibility: world.visibility } });
  res.status(201).json({ world });
});

worldsRouter.post('/join-by-code', async (req, res) => {
  const { inviteCode } = parseBody(z.object({ inviteCode: z.string().trim().min(4).max(40) }), req.body);
  const worldId = await svc.joinByCode(req.auth!, inviteCode);
  res.json({ worldId });
});

worldsRouter.get('/:id', async (req, res) => {
  res.json({ world: await svc.getWorldDetail(req.auth!, req.params.id) });
});

worldsRouter.post('/:id/join', async (req, res) => {
  const { inviteCode } = parseBody(joinWorldSchema, req.body);
  await svc.joinWorld(req.auth!, req.params.id, inviteCode);
  res.json({ ok: true });
});

worldsRouter.post('/:id/leave', async (req, res) => {
  await svc.leaveWorld(req.auth!, req.params.id);
  res.json({ ok: true });
});

worldsRouter.patch('/:id/status', async (req, res) => {
  const { status } = parseBody(updateWorldStatusSchema, req.body);
  await svc.setWorldStatus(req.auth!, req.params.id, status);
  await audit('world.status', { userId: req.auth!.userId, worldId: req.params.id, ip: req.ip, details: { status } });
  res.json({ ok: true });
});

worldsRouter.patch('/:id/time-scale', async (req, res) => {
  const { timeScale } = parseBody(updateWorldTimeScaleSchema, req.body);
  await svc.setWorldTimeScale(req.auth!, req.params.id, timeScale);
  await audit('world.time_scale', { userId: req.auth!.userId, worldId: req.params.id, ip: req.ip, details: { timeScale } });
  res.json({ ok: true });
});

worldsRouter.patch('/:id/auto-slowdown', async (req, res) => {
  const { autoSlowdown } = parseBody(autoSlowdownSchema, req.body);
  await svc.setAutoSlowdown(req.auth!, req.params.id, autoSlowdown);
  res.json({ ok: true });
});

worldsRouter.get('/:id/invites', async (req, res) => {
  res.json({ invites: await svc.listInvites(req.auth!, req.params.id) });
});

worldsRouter.post('/:id/invites', async (req, res) => {
  const { maxUses, expiresInHours } = parseBody(createInviteSchema, req.body);
  const invite = await svc.createInvite(req.auth!, req.params.id, maxUses, expiresInHours);
  res.status(201).json({ invite: { ...invite, expiresAt: invite.expiresAt.toISOString(), createdAt: invite.createdAt.toISOString() } });
});

worldsRouter.delete('/:id/invites/:inviteId', async (req, res) => {
  await svc.revokeInvite(req.auth!, req.params.id, req.params.inviteId);
  res.json({ ok: true });
});

worldsRouter.delete('/:id/members/:userId', async (req, res) => {
  await svc.removeMember(req.auth!, req.params.id, req.params.userId);
  await audit('world.member_remove', { userId: req.auth!.userId, worldId: req.params.id, ip: req.ip, details: { target: req.params.userId } });
  res.json({ ok: true });
});

worldsRouter.patch('/:id/members/:userId', async (req, res) => {
  const { role } = parseBody(z.object({ role: z.enum(['ADMIN', 'PLAYER']) }), req.body);
  await svc.setMemberRole(req.auth!, req.params.id, req.params.userId, role);
  res.json({ ok: true });
});
