/**
 * Einkauf & Lager sowie Auto-Bremse des Zeitraffers.
 */
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { deliveryPlan, purchaseUnitCents, suppliersFor, usesInventory } from '@startup-sim/shared';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { clockEngine } from '../src/game/clock.js';
import { runDayHandlers } from '../src/game/dayHandlers.js';

const app = createApp();
const uid = () => crypto.randomBytes(4).toString('hex');
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function setup(industryId: string, cityId: string) {
  const name = `inv_${uid()}`;
  const reg = await request(app).post('/api/auth/register').send({ email: `${name}@test.local`, username: name, password: 'Testpasswort123' }).expect(201);
  const token = reg.body.accessToken as string;
  const w = await request(app)
    .post('/api/worlds')
    .set(auth(token))
    .send({ name: `Inv ${uid()}`, visibility: 'PRIVATE', mode: 'CAREER', difficulty: 'EASY', maxPlayers: 4, speed: 'NORMAL', gameStartDate: '2027-01-01' })
    .expect(201);
  const worldId = w.body.world.id as string;
  await clockEngine.removeWorld(worldId);
  const g = api(token, worldId);
  await g.post('/company', { name: `Laden ${uid()}`, legalForm: 'EINZELUNTERNEHMEN', industryId, cityId }).expect(201);
  return { g, token, worldId };
}

async function advance(worldId: string, days: number) {
  const w = await prisma.world.findUniqueOrThrow({ where: { id: worldId } });
  const start = w.gameStartDate.toISOString().slice(0, 10);
  for (let d = w.currentGameDay + 1; d <= w.currentGameDay + days; d++) {
    await prisma.$transaction(
      async (tx) => {
        await tx.world.update({ where: { id: worldId }, data: { currentGameDay: d } });
        await runDayHandlers(tx, worldId, start, d);
      },
      { timeout: 30_000 },
    );
  }
}

const api = (token: string, worldId: string) => ({
  get: (p: string) => request(app).get(`/api/worlds/${worldId}/game${p}`).set(auth(token)),
  post: (p: string, body: object = {}) => request(app).post(`/api/worlds/${worldId}/game${p}`).set(auth(token)).send(body),
});

afterAll(async () => {
  await clockEngine.stop();
  await prisma.$disconnect();
});

describe('Lager-Logik', () => {
  it('nur Warenbranchen haben ein Lager; Lieferanten unterscheiden sich klar', () => {
    expect(usesInventory('einzelhandel')).toBe(true);
    expect(usesInventory('beratung')).toBe(false);
    const s = suppliersFor('w', 'einzelhandel', 'berlin');
    expect(s).toHaveLength(4);
    const imp = s.find((x) => x.kind === 'IMPORT')!;
    const reg = s.find((x) => x.kind === 'REGIONAL')!;
    expect(purchaseUnitCents(1000, imp, imp.minOrderUnits)).toBeLessThan(purchaseUnitCents(1000, reg, reg.minOrderUnits));
    expect(imp.paymentDays).toBe(0);
    expect(imp.minOrderUnits).toBeGreaterThan(reg.minOrderUnits);
    // Mengenrabatt
    const gh = s.find((x) => x.kind === 'GROSSHANDEL')!;
    expect(purchaseUnitCents(1000, gh, gh.tiers[1].fromUnits)).toBeLessThan(purchaseUnitCents(1000, gh, gh.minOrderUnits));
    const p = deliveryPlan('x', imp, 10);
    expect(p.actualGameDay).toBeGreaterThanOrEqual(p.expectedGameDay);
  });
});

describe('Einkauf & Lager über die API', () => {
  it('bestellt, liefert, verkauft aus dem Lager und bezahlt Rechnungen', async () => {
    const { g, worldId } = await setup('einzelhandel', 'berlin');
    await advance(worldId, 25);
    const company = await prisma.company.findFirstOrThrow({ where: { worldId } });
    expect(company.status).toBe('ACTIVE');
    await prisma.company.update({ where: { id: company.id }, data: { bankBalanceCents: 20_000_000n } });
    let inv = (await g.get('/inventory').expect(200)).body;
    expect(inv.stocked).toBe(true);
    expect(inv.suppliers).toHaveLength(4);
    // Automatische Nachbestellung hat bereits Ware geholt
    expect(inv.orders.length).toBeGreaterThan(0);
    // Manuelle Bestellung beim regionalen Händler (unter Mindestmenge abgelehnt)
    const reg = inv.suppliers.find((s: { kind: string }) => s.kind === 'REGIONAL');
    await g.post('/inventory/orders', { supplierKey: reg.key, units: Math.max(1, reg.minOrderUnits - 1) }).expect(reg.minOrderUnits > 1 ? 400 : 200);
    await g.post('/inventory/orders', { supplierKey: reg.key, units: reg.minOrderUnits * 5 }).expect(200);
    await g.post('/inventory/settings', { autoReorder: false, reorderPoint: 0, reorderQty: 0, supplierKey: 'S1' }).expect(200);
    await advance(worldId, 20);
    inv = (await g.get('/inventory')).body;
    expect(inv.orders.some((o: { status: string }) => o.status === 'PAID' || o.status === 'DELIVERED')).toBe(true);
    const stats = await prisma.companyMonthStat.findMany({ where: { companyId: company.id } });
    expect(stats.reduce((a, s) => a + s.units, 0)).toBeGreaterThan(0);
    expect(stats.reduce((a, s) => a + Number(s.cogsNetCents), 0)).toBeGreaterThan(0);
    // Ohne Nachbestellung läuft das Lager irgendwann leer
    await prisma.inventory.update({ where: { companyId: company.id }, data: { stockUnits: 0, stockValueCents: 0n } });
    await advance(worldId, 2);
    const st = (await g.get('/state')).body;
    expect(st.stockAlert).toBe('EMPTY');
    inv = (await g.get('/inventory')).body;
    expect(inv.stockoutUnitsMonth).toBeGreaterThan(0);
    // Offene Rechnung manuell bezahlen
    const open = inv.orders.find((o: { status: string }) => o.status === 'DELIVERED');
    if (open) await g.post(`/inventory/orders/${open.id}/pay`).expect(200);
  }, 240_000);

  it('Dienstleister haben kein Lager', async () => {
    const { g } = await setup('beratung', 'mainz');
    const inv = (await g.get('/inventory').expect(200)).body;
    expect(inv.stocked).toBe(false);
    await g.post('/inventory/orders', { supplierKey: 'S1', units: 10 }).expect(400);
  });
});

describe('Auto-Bremse', () => {
  it('bremst den Zeitraffer bei wichtiger Post und lässt sich abschalten', async () => {
    const { token, worldId } = await setup('beratung', 'mainz');
    await prisma.world.update({ where: { id: worldId }, data: { timeScale: 100 } });
    const before = await prisma.worldEvent.count({ where: { worldId, type: 'alert.slowdown' } });
    await advance(worldId, 25); // Gründung erzeugt Aufforderungen (Fragebogen usw.)
    expect(await prisma.worldEvent.count({ where: { worldId, type: 'alert.slowdown' } })).toBe(before); // advance() schreibt keine Ereignisse
    const evs = await prisma.$transaction(async (tx) => {
      const w = await tx.world.findUniqueOrThrow({ where: { id: worldId } });
      const m = await tx.worldMember.findFirstOrThrow({ where: { worldId } });
      await tx.letter.create({ data: { worldId, memberId: m.id, sender: 'Test', kind: 'MAHNUNG', subject: 'Testmahnung', body: 'x', gameDay: w.currentGameDay + 1 } });
      await tx.world.update({ where: { id: worldId }, data: { currentGameDay: w.currentGameDay + 1 } });
      return runDayHandlers(tx, worldId, w.gameStartDate.toISOString().slice(0, 10), w.currentGameDay + 1);
    });
    expect(evs.some((e) => e.type === 'alert.slowdown' && e.data?.important === true)).toBe(true);
    await request(app).patch(`/api/worlds/${worldId}/auto-slowdown`).set(auth(token)).send({ autoSlowdown: false }).expect(200);
    const w = (await request(app).get(`/api/worlds/${worldId}`).set(auth(token)).expect(200)).body.world;
    expect(w.autoSlowdown).toBe(false);
  }, 120_000);
});
