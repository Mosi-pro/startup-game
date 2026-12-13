/**
 * Integrationstests gegen eine echte MySQL-Datenbank (DATABASE_URL).
 * In CI stellt GitHub Actions einen MySQL-8.4-Service bereit.
 */
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { clockEngine } from '../src/game/clock.js';

const app = createApp();
const uid = () => crypto.randomBytes(4).toString('hex');

async function registerUser(prefix = 'spieler') {
  const name = `${prefix}_${uid()}`;
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `${name}@test.local`, username: name, password: 'Testpasswort123' })
    .expect(201);
  return { token: res.body.accessToken as string, refresh: res.body.refreshToken as string, user: res.body.user, name };
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

const worldBody = (over: Record<string, unknown> = {}) => ({
  name: `Welt ${uid()}`,
  visibility: 'PUBLIC',
  mode: 'CAREER',
  difficulty: 'NORMAL',
  maxPlayers: 2,
  speed: 'VERY_FAST',
  ...over,
});

beforeAll(async () => {
  await prisma.$queryRaw`SELECT 1`;
});

afterAll(async () => {
  await clockEngine.stop();
  await prisma.$disconnect();
});

describe('Health', () => {
  it('meldet Version und Datenbankstatus', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body.database).toBe('ok');
    expect(res.body.protocolVersion).toBe(1);
  });
});

describe('Accounts', () => {
  it('registriert, meldet an, erneuert und beendet Sitzungen', async () => {
    const u = await registerUser();
    const me = await request(app).get('/api/auth/me').set(auth(u.token)).expect(200);
    expect(me.body.user.username).toBe(u.name);
    expect(me.body.user).not.toHaveProperty('passwordHash');

    const login = await request(app).post('/api/auth/login').send({ login: u.name, password: 'Testpasswort123' }).expect(200);
    const refreshed = await request(app).post('/api/auth/refresh').send({ refreshToken: login.body.refreshToken }).expect(200);
    // Rotation: altes Refresh-Token ist danach ungültig
    await request(app).post('/api/auth/refresh').send({ refreshToken: login.body.refreshToken }).expect(401);

    await request(app).post('/api/auth/logout').set(auth(refreshed.body.accessToken)).expect(200);
    await request(app).get('/api/auth/me').set(auth(refreshed.body.accessToken)).expect(401);
  });

  it('lehnt falsche Passwörter, doppelte Namen und schwache Passwörter ab', async () => {
    const u = await registerUser();
    await request(app).post('/api/auth/login').send({ login: u.name, password: 'falschfalsch1' }).expect(401);
    await request(app)
      .post('/api/auth/register')
      .send({ email: `x${uid()}@test.local`, username: u.name, password: 'Testpasswort123' })
      .expect(409);
    await request(app).post('/api/auth/register').send({ email: `y${uid()}@test.local`, username: `n_${uid()}`, password: 'kurz' }).expect(400);
  });
});

describe('Spielwelten', () => {
  it('erstellt öffentliche Welten, erlaubt Beitritt und begrenzt die Spielerzahl', async () => {
    const owner = await registerUser('owner');
    const p1 = await registerUser();
    const p2 = await registerUser();
    const created = await request(app).post('/api/worlds').set(auth(owner.token)).send(worldBody()).expect(201);
    const id = created.body.world.id;
    expect(created.body.world.myRole).toBe('OWNER');

    const pub = await request(app).get('/api/worlds?scope=public').set(auth(p1.token)).expect(200);
    expect(pub.body.worlds.some((w: { id: string }) => w.id === id)).toBe(true);

    await request(app).post(`/api/worlds/${id}/join`).set(auth(p1.token)).send({}).expect(200);
    await request(app).post(`/api/worlds/${id}/join`).set(auth(p1.token)).send({}).expect(409);
    await request(app).post(`/api/worlds/${id}/join`).set(auth(p2.token)).send({}).expect(422); // maxPlayers = 2

    const detail = await request(app).get(`/api/worlds/${id}`).set(auth(p1.token)).expect(200);
    expect(detail.body.world.members).toHaveLength(2);
    await request(app).post(`/api/worlds/${id}/leave`).set(auth(owner.token)).expect(422);
  });

  it('schützt private Welten und löst Einladungscodes atomar ein', async () => {
    const owner = await registerUser('owner');
    const stranger = await registerUser();
    const guest = await registerUser();
    const created = await request(app)
      .post('/api/worlds')
      .set(auth(owner.token))
      .send(worldBody({ visibility: 'PRIVATE', maxPlayers: 10 }))
      .expect(201);
    const id = created.body.world.id;

    // Fremde sehen private Welten nicht
    await request(app).get(`/api/worlds/${id}`).set(auth(stranger.token)).expect(404);
    const pub = await request(app).get('/api/worlds?scope=public').set(auth(stranger.token)).expect(200);
    expect(pub.body.worlds.some((w: { id: string }) => w.id === id)).toBe(false);
    await request(app).post(`/api/worlds/${id}/join`).set(auth(stranger.token)).send({}).expect(403);

    // Nur Besitzer darf Einladungen verwalten
    await request(app).post(`/api/worlds/${id}/invites`).set(auth(stranger.token)).send({ maxUses: 1 }).expect(403);
    const inv = await request(app).post(`/api/worlds/${id}/invites`).set(auth(owner.token)).send({ maxUses: 1 }).expect(201);
    const code = inv.body.invite.code;

    await request(app).post('/api/worlds/join-by-code').set(auth(guest.token)).send({ inviteCode: code.toLowerCase() }).expect(200);
    // Code ist erschöpft
    await request(app).post('/api/worlds/join-by-code').set(auth(stranger.token)).send({ inviteCode: code }).expect(403);
  });

  it('pausiert und setzt Welten fort (nur Besitzer)', async () => {
    const owner = await registerUser('owner');
    const other = await registerUser();
    const { body } = await request(app).post('/api/worlds').set(auth(owner.token)).send(worldBody()).expect(201);
    const id = body.world.id;
    await request(app).post(`/api/worlds/${id}/join`).set(auth(other.token)).send({}).expect(200);
    await request(app).patch(`/api/worlds/${id}/status`).set(auth(other.token)).send({ status: 'PAUSED' }).expect(403);
    await request(app).patch(`/api/worlds/${id}/status`).set(auth(owner.token)).send({ status: 'PAUSED' }).expect(200);
    const d = await request(app).get(`/api/worlds/${id}`).set(auth(owner.token)).expect(200);
    expect(d.body.world.status).toBe('PAUSED');
    expect(d.body.world.clock.paused).toBe(true);
    await request(app).patch(`/api/worlds/${id}/status`).set(auth(owner.token)).send({ status: 'ACTIVE' }).expect(200);
  });
});

describe('Spielzeit-Engine', () => {
  it('holt nach einem Neustart verpasste Spieltage genau einmal nach', async () => {
    const owner = await registerUser('owner');
    const { body } = await request(app).post('/api/worlds').set(auth(owner.token)).send(worldBody({ gameStartDate: '2027-01-29' })).expect(201);
    const id = body.world.id;
    await clockEngine.removeWorld(id);
    // Server war 65 Sekunden "offline" (VERY_FAST = 20 s pro Spieltag) -> 3 Spieltage
    await prisma.world.update({ where: { id }, data: { lastTickAt: new Date(Date.now() - 65_000), dayProgressMs: 0, currentGameDay: 0 } });
    const w = await prisma.world.findUniqueOrThrow({ where: { id } });
    await clockEngine.addWorld(w, { catchUp: true });
    const after = await prisma.world.findUniqueOrThrow({ where: { id } });
    expect(after.currentGameDay).toBe(3);
    // Startdatum 29.01. + 3 Tage überschreitet den 1. Februar -> Monatsereignis genau einmal
    const monthEvents = await prisma.worldEvent.count({ where: { worldId: id, type: 'calendar.new_month' } });
    expect(monthEvents).toBe(1);
    // Erneutes Hinzufügen verarbeitet keine Tage doppelt
    await clockEngine.removeWorld(id);
    const w2 = await prisma.world.findUniqueOrThrow({ where: { id } });
    await clockEngine.addWorld(w2, { catchUp: true });
    expect((await prisma.world.findUniqueOrThrow({ where: { id } })).currentGameDay).toBe(3);
    await clockEngine.removeWorld(id);
  });

  it('spult mit Zeitraffer vor (nur Besitzer, nur erlaubte Faktoren)', async () => {
    const owner = await registerUser('owner');
    const other = await registerUser();
    const { body } = await request(app).post('/api/worlds').set(auth(owner.token)).send(worldBody({ gameStartDate: '2027-03-01' })).expect(201);
    const id = body.world.id;
    await request(app).post(`/api/worlds/${id}/join`).set(auth(other.token)).send({}).expect(200);
    await request(app).patch(`/api/worlds/${id}/time-scale`).set(auth(other.token)).send({ timeScale: 50 }).expect(403);
    await request(app).patch(`/api/worlds/${id}/time-scale`).set(auth(owner.token)).send({ timeScale: 7 }).expect(400);
    await request(app).patch(`/api/worlds/${id}/time-scale`).set(auth(owner.token)).send({ timeScale: 360 }).expect(200);
    const d = await request(app).get(`/api/worlds/${id}`).set(auth(owner.token)).expect(200);
    expect(d.body.world.clock.timeScale).toBe(360);
    expect((await prisma.world.findUniqueOrThrow({ where: { id } })).timeScale).toBe(360);

    // Neustart-Szenario: 6 Sekunden Echtzeit x50 bei 20 s/Spieltag = 15 Spieltage
    await request(app).patch(`/api/worlds/${id}/time-scale`).set(auth(owner.token)).send({ timeScale: 50 }).expect(200);
    await clockEngine.removeWorld(id);
    await prisma.world.update({ where: { id }, data: { lastTickAt: new Date(Date.now() - 6_000), dayProgressMs: 0, currentGameDay: 0 } });
    await clockEngine.addWorld(await prisma.world.findUniqueOrThrow({ where: { id } }), { catchUp: true });
    expect((await prisma.world.findUniqueOrThrow({ where: { id } })).currentGameDay).toBe(15);

    await request(app).patch(`/api/worlds/${id}/time-scale`).set(auth(owner.token)).send({ timeScale: 1 }).expect(200);
    expect((await prisma.world.findUniqueOrThrow({ where: { id } })).timeScale).toBe(1);
    // Auch eine pausierte Welt merkt sich den Faktor
    await request(app).patch(`/api/worlds/${id}/status`).set(auth(owner.token)).send({ status: 'PAUSED' }).expect(200);
    await request(app).patch(`/api/worlds/${id}/time-scale`).set(auth(owner.token)).send({ timeScale: 100 }).expect(200);
    const p = await request(app).get(`/api/worlds/${id}`).set(auth(owner.token)).expect(200);
    expect(p.body.world.clock).toMatchObject({ paused: true, timeScale: 100 });
  });
});

describe('Admin-Panel', () => {
  it('ist für normale Spieler gesperrt und für Admins nutzbar', async () => {
    const player = await registerUser();
    await request(app).get('/api/admin/overview').set(auth(player.token)).expect(403);
    await request(app).get('/api/admin/overview').expect(401);

    const admin = await registerUser('admin');
    await prisma.user.update({ where: { id: admin.user.id }, data: { role: 'ADMIN' } });
    const ov = await request(app).get('/api/admin/overview').set(auth(admin.token)).expect(200);
    expect(ov.body.users).toBeGreaterThan(0);

    // Sperre wirkt sofort auf bestehende Sitzungen
    await request(app).patch(`/api/admin/users/${player.user.id}`).set(auth(admin.token)).send({ status: 'BANNED' }).expect(200);
    await request(app).get('/api/auth/me').set(auth(player.token)).expect(401);
    await request(app).post('/api/auth/login').send({ login: player.name, password: 'Testpasswort123' }).expect(403);
    // Admin kann sich nicht selbst sperren
    await request(app).patch(`/api/admin/users/${admin.user.id}`).set(auth(admin.token)).send({ status: 'BANNED' }).expect(403);
  });
});
