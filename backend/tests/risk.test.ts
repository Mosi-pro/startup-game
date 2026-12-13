/**
 * Risiken: Saison/Konjunktur, Betriebsereignisse mit Entscheidungen,
 * Versicherungen (inkl. Unterversicherung) und Steuerberater-Mandat.
 */
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { claimPayoutCents, cycleIndex, cyclePhase, insurancePremiumCents, marketFactor, seasonFactor } from '@startup-sim/shared';
import type { Tx } from '../src/db.js';
import { createEvent, decideEvent, runRiskDay } from '../src/game/economy/risk.js';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { clockEngine } from '../src/game/clock.js';
import { runDayHandlers } from '../src/game/dayHandlers.js';

const n = (v: bigint | number | null | undefined) => Number(v ?? 0);

const app = createApp();
const uid = () => crypto.randomBytes(4).toString('hex');
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const api = (token: string, worldId: string) => ({
  get: (p: string) => request(app).get(`/api/worlds/${worldId}/game${p}`).set(auth(token)),
  post: (p: string, body: object = {}) => request(app).post(`/api/worlds/${worldId}/game${p}`).set(auth(token)).send(body),
});

async function setup(legalForm: 'EINZELUNTERNEHMEN' | 'UG' = 'EINZELUNTERNEHMEN') {
  const name = `risk_${uid()}`;
  const reg = await request(app).post('/api/auth/register').send({ email: `${name}@test.local`, username: name, password: 'Testpasswort123' }).expect(201);
  const token = reg.body.accessToken as string;
  const w = await request(app)
    .post('/api/worlds')
    .set(auth(token))
    .send({ name: `Risk ${uid()}`, visibility: 'PRIVATE', mode: 'CAREER', difficulty: 'EASY', maxPlayers: 4, speed: 'NORMAL', gameStartDate: '2027-01-01' })
    .expect(201);
  const worldId = w.body.world.id as string;
  await clockEngine.removeWorld(worldId);
  const g = api(token, worldId);
  await g.post('/company', { name: `Risiko ${uid()}`, legalForm: 'EINZELUNTERNEHMEN', industryId: 'beratung', cityId: 'berlin' }).expect(201);
  const c = await prisma.company.findFirstOrThrow({ where: { worldId } });
  // Abkürzung der Gründungsformalitäten: Unternehmen ist seit einem Jahr aktiv
  await prisma.company.update({ where: { id: c.id }, data: { status: 'ACTIVE', legalForm, operatingSinceDay: -400, foundedGameDay: -400, priceCents: 0n, shareCapitalCents: legalForm === 'UG' ? 100_000n : 0n } });
  return { g, token, worldId, companyId: c.id, memberId: c.ownerMemberId! };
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

afterAll(async () => {
  await clockEngine.stop();
  await prisma.$disconnect();
});

async function withCtx<T>(worldId: string, fn: (tx: Tx, ctx: { worldId: string; gameStartDate: string; gameDay: number }) => Promise<T>) {
  const w = await prisma.world.findUniqueOrThrow({ where: { id: worldId } });
  const ctx = { worldId, gameStartDate: w.gameStartDate.toISOString().slice(0, 10), gameDay: w.currentGameDay };
  return prisma.$transaction((tx) => fn(tx as unknown as Tx, ctx), { timeout: 30_000 });
}

const company = (id: string) => prisma.company.findUniqueOrThrow({ where: { id } });

describe('Saison und Konjunktur', () => {
  it('Eisdiele/Tourismus im Sommer stärker, Konjunktur deterministisch und begrenzt', () => {
    expect(seasonFactor('tourismus', 7)).toBeGreaterThan(seasonFactor('tourismus', 1));
    const a = cycleIndex('welt-1', 400);
    expect(cycleIndex('welt-1', 400)).toBe(a);
    for (let d = 0; d < 3000; d += 37) {
      const f = marketFactor('welt-1', 'gastronomie', d, ((d / 30) % 12 | 0) + 1);
      expect(f).toBeGreaterThan(0.5);
      expect(f).toBeLessThan(1.6);
      expect(['AUFSCHWUNG', 'BOOM', 'ABSCHWUNG', 'REZESSION', 'ERHOLUNG']).toContain(cyclePhase('welt-1', d));
    }
  });

  it('Versicherung: Selbstbehalt senkt Beitrag, Unterversicherung kürzt anteilig', () => {
    const p = { industryId: 'handel', regulation: 2, revenueYearCents: 20_000_000, premisesSqm: 80, stockValueCents: 1_000_000, employees: 2 };
    expect(insurancePremiumCents('HAFTPFLICHT', p, 100_000, 0, 0)).toBeLessThan(insurancePremiumCents('HAFTPFLICHT', p, 0, 0, 0));
    expect(insurancePremiumCents('HAFTPFLICHT', p, 0, 0, 2)).toBeGreaterThan(insurancePremiumCents('HAFTPFLICHT', p, 0, 0, 0));
    // halbe Versicherungssumme: nur die Hälfte des Schadens, abzüglich Selbstbehalt
    const r = claimPayoutCents('INHALT', 1_000_000, 25_000, 1_000_000, 2_000_000);
    expect(r.underinsuredBp).toBe(5000);
    expect(r.payout).toBe(500_000 - 25_000);
  });
});

describe('Betriebsereignisse', () => {
  it('Wasserschaden mit Inhaltsversicherung: Reparatur bezahlt, Erstattung nach 14 Tagen, Betriebsstörung', async () => {
    const s = await setup();
    await s.g.post('/risk/insurances', { kind: 'INHALT', deductibleCents: 25_000 }).expect(200);
    await prisma.company.update({ where: { id: s.companyId }, data: { premisesKind: 'BUERO', premisesSqm: 60, bankBalanceCents: 5_000_000n } });
    const ev = await withCtx(s.worldId, async (tx, ctx) => createEvent(tx, ctx, await company(s.companyId), 'WASSERSCHADEN'));
    expect(ev).toBeTruthy();
    const risk = (await s.g.get('/risk').expect(200)).body;
    expect(risk.events[0].status).toBe('OPEN');
    expect(risk.events[0].options).toContain('NOTDIENST');
    const st = await s.g.get('/state');
    expect(st.status, st.text).toBe(200);
    expect(st.body.openEvents).toBe(1);
    const before = n((await company(s.companyId)).bankBalanceCents);
    const res = await s.g.post(`/risk/events/${ev!.id}/decide`, { option: 'NOTDIENST' }).expect(200);
    expect(res.body.message).toContain('Inhaltsversicherung');
    const after = await company(s.companyId);
    expect(n(after.bankBalanceCents)).toBeLessThan(before);
    expect(after.disruptionBp).toBe(6000);
    await s.g.post(`/risk/events/${ev!.id}/decide`, { option: 'SELBST' }).expect(409);
    const decided = await prisma.businessEvent.findUniqueOrThrow({ where: { id: ev!.id } });
    expect(decided.status).toBe('DECIDED');
    expect(n(decided.claimPayoutCents)).toBeGreaterThan(0);
    await advance(s.worldId, 15);
    const done = await prisma.businessEvent.findUniqueOrThrow({ where: { id: ev!.id } });
    expect(done.status).toBe('DONE');
    const payout = await prisma.bankTransaction.findFirst({ where: { companyId: s.companyId, counterparty: 'Versicherung', amountCents: { gt: 0 } } });
    expect(n(payout?.amountCents)).toBe(n(decided.claimPayoutCents));
  });

  it('Haftpflichtfall ohne Versicherung: Anerkennen kostet den vollen Schaden', async () => {
    const s = await setup();
    await prisma.company.update({ where: { id: s.companyId }, data: { bankBalanceCents: 10_000_000n, insurancesInit: true } });
    const ev = await withCtx(s.worldId, async (tx, ctx) => createEvent(tx, ctx, await company(s.companyId), 'HAFTPFLICHTFALL'));
    const before = n((await company(s.companyId)).bankBalanceCents);
    await withCtx(s.worldId, async (tx, ctx) => decideEvent(tx, ctx, await company(s.companyId), ev!.id, 'ANERKENNEN'));
    expect(before - n((await company(s.companyId)).bankBalanceCents)).toBe(n(ev!.damageCents));
  });

  it('Kunde insolvent: Umsatz und Umsatzsteuer werden berichtigt, Quote nach 90 Tagen', async () => {
    const s = await setup();
    const deal = await prisma.customerDeal.create({
      data: {
        worldId: s.worldId, companyId: s.companyId, memberId: s.memberId, customerKind: 'FIRMA', customerName: 'Pleite GmbH', contactName: 'Herr Test', description: 'Testauftrag',
        units: 10, rating: 'D', budgetUnitCents: 100_000n, customerOfferUnitCents: 100_000n, wantedPaymentDays: 30, maxDeliveryDays: 30, patience: 3,
        status: 'INVOICED', deliveredUnits: 10, invoiceNetCents: 1_000_000n, invoiceVatCents: 190_000n, createdGameDay: 0, expiresGameDay: 10, log: [],
      },
    });
    const ev = await withCtx(s.worldId, async (tx, ctx) => createEvent(tx, ctx, await company(s.companyId), 'KUNDE_INSOLVENT', { dealId: deal.id }));
    expect(n(ev!.damageCents)).toBe(1_190_000);
    expect((await prisma.customerDeal.findUniqueOrThrow({ where: { id: deal.id } })).status).toBe('DEFAULTED');
    const stats = await prisma.companyMonthStat.findMany({ where: { companyId: s.companyId } });
    expect(stats.reduce((x, r) => x + n(r.vatOutCents), 0)).toBe(-190_000);
    await s.g.post(`/risk/events/${ev!.id}/decide`, { option: 'EIGENTUM' }).expect(400); // Beratung hat kein Warenlager
    await s.g.post(`/risk/events/${ev!.id}/decide`, { option: 'ANMELDEN' }).expect(200);
    const e = await prisma.businessEvent.findUniqueOrThrow({ where: { id: ev!.id } });
    expect(e.followUpGameDay).toBe(e.decidedGameDay! + 90);
  });

  it('Frist verstrichen: Standardentscheidung wird automatisch getroffen', async () => {
    const s = await setup();
    await prisma.company.update({ where: { id: s.companyId }, data: { bankBalanceCents: 5_000_000n } });
    const ev = await withCtx(s.worldId, async (tx, ctx) => createEvent(tx, ctx, await company(s.companyId), 'PRESSE'));
    const letter = await prisma.letter.findFirst({ where: { companyId: s.companyId, subject: { contains: 'Lokalzeitung' } } });
    expect(letter ?? (await prisma.letter.findFirst({ where: { companyId: s.companyId }, orderBy: { createdAt: 'desc' } }))).toBeTruthy();
    await advance(s.worldId, ev!.deadlineGameDay - ev!.createdGameDay + 1);
    const e = await prisma.businessEvent.findUniqueOrThrow({ where: { id: ev!.id } });
    expect(e.status).toBe('DONE');
    expect(e.outcome).toContain('Keine Entscheidung bis zur Frist');
  });

  it('Hackerangriff: Lösegeld ist nicht abziehbar und wird nicht erstattet', async () => {
    const s = await setup();
    await s.g.post('/risk/insurances', { kind: 'CYBER', deductibleCents: 0 }).expect(200);
    await prisma.company.update({ where: { id: s.companyId }, data: { bankBalanceCents: 5_000_000n } });
    const ev = await withCtx(s.worldId, async (tx, ctx) => createEvent(tx, ctx, await company(s.companyId), 'HACKERANGRIFF'));
    const msg = await withCtx(s.worldId, async (tx, ctx) => decideEvent(tx, ctx, await company(s.companyId), ev!.id, 'LOESEGELD'));
    expect(msg).toContain('erstattet Lösegeldzahlungen nicht');
    const stats = await prisma.companyMonthStat.findMany({ where: { companyId: s.companyId } });
    expect(stats.reduce((x, r) => x + n(r.nonDeductibleCents), 0)).toBeGreaterThanOrEqual(600_000);
  });

  it('Zufallsereignisse: nicht in den ersten 30 Betriebstagen, danach regelmäßig', async () => {
    const s = await setup();
    process.env.RISK_EVENTS = 'true';
    try {
      await prisma.company.update({ where: { id: s.companyId }, data: { operatingSinceDay: 0 } });
      for (let d = 1; d <= 25; d++) await prisma.$transaction((tx) => runRiskDay(tx as unknown as Tx, { worldId: s.worldId, gameStartDate: '2027-01-01', gameDay: d }));
      expect(await prisma.businessEvent.count({ where: { companyId: s.companyId } })).toBe(0);
      // Nach einem Jahr Betrieb treten über ein Jahr verteilt Ereignisse auf (ca. 1/52 je Tag, höchstens eins offen)
      await prisma.company.update({ where: { id: s.companyId }, data: { operatingSinceDay: -400, bankBalanceCents: 50_000_000n } });
      for (let d = 30; d <= 400; d++) await prisma.$transaction((tx) => runRiskDay(tx as unknown as Tx, { worldId: s.worldId, gameStartDate: '2027-01-01', gameDay: d }), { timeout: 30_000 });
      expect(await prisma.businessEvent.count({ where: { companyId: s.companyId } })).toBeGreaterThan(0);
    } finally {
      process.env.RISK_EVENTS = 'false';
    }
  });
});

describe('Versicherungen und Steuerberater', () => {
  it('Monatsbeitrag wird abgebucht, Kündigung zum Monatsende', async () => {
    const s = await setup();
    await prisma.company.update({ where: { id: s.companyId }, data: { bankBalanceCents: 5_000_000n } });
    await s.g.post('/risk/insurances', { kind: 'RECHTSSCHUTZ', deductibleCents: 25_000 }).expect(200);
    await s.g.post('/risk/insurances', { kind: 'RECHTSSCHUTZ', deductibleCents: 12_345 }).expect(400);
    await advance(s.worldId, 31);
    const tx = await prisma.bankTransaction.findMany({ where: { companyId: s.companyId, category: 'VERSICHERUNG' } });
    expect(tx.some((t) => t.purpose.startsWith('Firmenrechtsschutz'))).toBe(true);
    expect(tx.some((t) => t.purpose.startsWith('Betriebshaftpflicht'))).toBe(true);
    const risk = (await s.g.get('/risk').expect(200)).body;
    const rs = risk.insurances.find((i: { kind: string }) => i.kind === 'RECHTSSCHUTZ');
    const msg = (await s.g.post(`/risk/insurances/${rs.id}/cancel`).expect(200)).body.message;
    expect(msg).toContain('gekündigt');
  });

  it('Steuerberater übermittelt fällige Voranmeldungen automatisch und berechnet Honorar', async () => {
    const s = await setup();
    await prisma.company.update({ where: { id: s.companyId }, data: { bankBalanceCents: 5_000_000n, taxNumber: '11/222/33333', vatPeriod: 'MONTHLY', operatingSinceDay: 0 } });
    await s.g.post('/risk/advisor', { advisorKey: 'K2', package: 'LAUFEND' }).expect(200);
    await advance(s.worldId, 45);
    const filings = await prisma.taxFiling.findMany({ where: { companyId: s.companyId, taxType: 'UST_VA', periodEndDay: { lt: 43 } } });
    expect(filings.length).toBeGreaterThan(0);
    for (const f of filings) expect(f.status).not.toBe('OPEN');
    const fee = await prisma.bankTransaction.findFirst({ where: { companyId: s.companyId, purpose: { startsWith: 'Steuerberatung' } } });
    expect(fee).toBeTruthy();
    const msg = (await s.g.post('/risk/advisor/end').expect(200)).body.message;
    expect(msg).toContain('Quartalsende');
  });
});
