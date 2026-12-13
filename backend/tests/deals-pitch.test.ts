/**
 * Kundenverhandlungen und TV-Pitch-Show: reine Spiellogik und kompletter Ablauf über die API.
 */
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import {
  INVESTORS,
  askValuationCents,
  buildQuestions,
  demandBoostFactor,
  evaluatePitch,
  maybeGenerateRequest,
  minDeliveryDays,
  respondToCounter,
  respondToOffer,
  type NegotiationState,
  type PitchMetrics,
} from '@startup-sim/shared';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { clockEngine } from '../src/game/clock.js';
import { runDayHandlers } from '../src/game/dayHandlers.js';

const app = createApp();
const uid = () => crypto.randomBytes(4).toString('hex');
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function setup() {
  const name = `deal_${uid()}`;
  const reg = await request(app).post('/api/auth/register').send({ email: `${name}@test.local`, username: name, password: 'Testpasswort123' }).expect(201);
  const token = reg.body.accessToken as string;
  const w = await request(app)
    .post('/api/worlds')
    .set(auth(token))
    .send({ name: `Deals ${uid()}`, visibility: 'PRIVATE', mode: 'CAREER', difficulty: 'EASY', maxPlayers: 4, speed: 'NORMAL', gameStartDate: '2027-01-01' })
    .expect(201);
  await clockEngine.removeWorld(w.body.world.id);
  return { token, worldId: w.body.world.id as string };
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
const today = async (worldId: string) => (await prisma.world.findUniqueOrThrow({ where: { id: worldId } })).currentGameDay;

const api = (token: string, worldId: string) => ({
  get: (p: string) => request(app).get(`/api/worlds/${worldId}/game${p}`).set(auth(token)),
  post: (p: string, body: object = {}) => request(app).post(`/api/worlds/${worldId}/game${p}`).set(auth(token)).send(body),
  patch: (p: string, body: object) => request(app).patch(`/api/worlds/${worldId}/game${p}`).set(auth(token)).send(body),
});

afterAll(async () => {
  await clockEngine.stop();
  await prisma.$disconnect();
});

describe('Verhandlungslogik (gemeinsame Spiellogik)', () => {
  const base: NegotiationState = { kind: 'MITTELSTAND', budgetUnitCents: 100_000, customerOfferUnitCents: 80_000, wantedPaymentDays: 30, maxDeliveryDays: 20, patience: 4, mood: 100, round: 0 };

  it('nimmt Angebote innerhalb des Budgets an und kommt bei höheren Forderungen entgegen', () => {
    expect(respondToOffer(base, { unitPriceCents: 99_000, paymentDays: 30, deliveryDays: 20 }, 'a').result).toBe('ACCEPT');
    const r = respondToOffer(base, { unitPriceCents: 112_000, paymentDays: 30, deliveryDays: 20 }, 'a');
    expect(r.result).toBe('COUNTER');
    if (r.result === 'COUNTER') {
      expect(r.customerOfferUnitCents).toBeGreaterThan(80_000);
      expect(r.customerOfferUnitCents).toBeLessThanOrEqual(100_000);
      expect(r.patience).toBe(3);
      expect(r.mood).toBeLessThan(100);
    }
  });

  it('honoriert längere Zahlungsziele und schnellere Lieferung', () => {
    // 102 % des Budgets: bei 30 Tagen Ziel zu teuer, bei 90 Tagen Ziel und Expresslieferung akzeptabel
    expect(respondToOffer(base, { unitPriceCents: 102_000, paymentDays: 30, deliveryDays: 20 }, 'b').result).toBe('COUNTER');
    expect(respondToOffer(base, { unitPriceCents: 102_000, paymentDays: 90, deliveryDays: 8 }, 'b').result).toBe('ACCEPT');
  });

  it('bricht ab, wenn die Geduld aufgebraucht ist oder die Lieferzeit nicht passt', () => {
    expect(respondToOffer({ ...base, patience: 1 }, { unitPriceCents: 150_000, paymentDays: 30, deliveryDays: 20 }, 'c').result).toBe('WALKAWAY');
    const late = respondToOffer(base, { unitPriceCents: 90_000, paymentDays: 30, deliveryDays: 40 }, 'c');
    expect(late.result).toBe('COUNTER');
    expect(late.message).toContain('20 Tagen');
  });

  it('erzeugt Anfragen deterministisch und mit realistischer Lieferzeit', () => {
    const input = { companyId: 'x1', industryId: 'beratung', cityName: 'Mainz', purchasingPower: 105, reputation: 600, marketingMonthlyCents: 100_000, gameDay: 0, openRequests: 0 };
    let found = null;
    for (let d = 0; d < 200 && !found; d++) found = maybeGenerateRequest({ ...input, gameDay: d });
    expect(found).not.toBeNull();
    expect(found!.maxDeliveryDays).toBeGreaterThan(minDeliveryDays('beratung', found!.units));
    expect(found!.openingUnitCents).toBeLessThan(found!.budgetUnitCents);
    expect(maybeGenerateRequest({ ...input, openRequests: 3 })).toBeNull();
  });
});

describe('Pitch-Logik (gemeinsame Spiellogik)', () => {
  const m: PitchMetrics = { industryId: 'software', revenue3mCents: 6_000_000, profit3mCents: 1_500_000, growth: 0.2, reputation: 650, monthsActive: 6, bankBalanceCents: 2_000_000 };

  it('rechnet Bewertungen und stellt drei Fragen inklusive Bewertungsfrage', () => {
    expect(askValuationCents({ askCents: 10_000_000, askStakeBp: 1000 })).toBe(90_000_000);
    const q = buildQuestions(m, { askCents: 10_000_000, askStakeBp: 1000 }, 'p1');
    expect(q).toHaveLength(3);
    expect(q.some((x) => x.id === 'bewertung')).toBe(true);
  });

  it('macht bei solidem Pitch Angebote, die mindestens den geforderten Anteil verlangen', () => {
    const ask = { askCents: 5_000_000, askStakeBp: 1000 };
    const q = buildQuestions(m, ask, 'p2').map((x) => ({ ...x, answerId: x.options.find((o) => o.kind === 'HONEST')?.id ?? x.options[0].id }));
    const r = evaluatePitch(m, ask, q, 'p2');
    expect(r.offers).toHaveLength(INVESTORS.length);
    const offers = r.offers.filter((o) => o.status === 'OFFER');
    expect(offers.length).toBeGreaterThan(0);
    for (const o of offers) expect(o.stakeBp).toBeGreaterThanOrEqual(ask.askStakeBp);
    // Gegenangebot: gleicher Anteil wie angeboten wird immer angenommen
    const o = offers[0];
    const c = respondToCounter(m, o, { askCents: o.amountCents, askStakeBp: o.stakeBp }, 'p2');
    expect(c.status).toBe('OFFER');
    expect(c.countered).toBe(true);
  });

  it('schreckt mit absurder Bewertung ab', () => {
    const ask = { askCents: 100_000_000, askStakeBp: 250 };
    const q = buildQuestions(m, ask, 'p3').map((x) => ({ ...x, answerId: x.options[0].id }));
    const r = evaluatePitch({ ...m, revenue3mCents: 200_000, profit3mCents: -500_000 }, ask, q, 'p3');
    expect(r.offers.every((o) => o.status === 'OUT')).toBe(true);
  });

  it('lässt den TV-Effekt linear abklingen', () => {
    expect(demandBoostFactor(10_000, 10, 20, 0, 10)).toBeCloseTo(2);
    expect(demandBoostFactor(10_000, 10, 20, 0, 20)).toBeCloseTo(1.5);
    expect(demandBoostFactor(10_000, 10, 20, 1000, 40)).toBeCloseTo(1.1);
  });
});

describe('Kundenaufträge über die API', () => {
  it('verhandelt, liefert, stellt Rechnung, kassiert – und bucht Forderungsausfälle zurück', async () => {
    const { token, worldId } = await setup();
    const g = api(token, worldId);
    await g.post('/company', { name: 'Klartext Beratung', legalForm: 'EINZELUNTERNEHMEN', industryId: 'beratung', cityId: 'mainz' }).expect(201);
    await advance(worldId, 25);
    const st = await g.get('/state').expect(200);
    expect(st.body.company.status).toBe('ACTIVE');
    await g.patch('/company', { priceCents: 95_000 }).expect(200);
    const company = await prisma.company.findUniqueOrThrow({ where: { id: st.body.company.id } });
    const day = await today(worldId);

    // Bekannte Anfrage anlegen (die Erzeugung selbst ist oben getestet)
    const mk = (over: object = {}) =>
      prisma.customerDeal.create({
        data: {
          worldId, companyId: company.id, memberId: company.ownerMemberId!, customerKind: 'MITTELSTAND', customerName: 'Testkunde GmbH', contactName: 'Anna Test', description: 'Test',
          units: 3, rating: 'A', budgetUnitCents: 100_000n, customerOfferUnitCents: 80_000n, wantedPaymentDays: 30, maxDeliveryDays: 10, patience: 4,
          createdGameDay: day, expiresGameDay: day + 7, log: [], ...over,
        },
      });
    const d1 = await mk();

    const list = await g.get('/deals').expect(200);
    const dto = list.body.deals.find((x: { id: string }) => x.id === d1.id);
    expect(dto.rating).toBeNull(); // Bonität erst nach Auskunft sichtbar
    expect(dto).not.toHaveProperty('budgetUnitCents');

    // Bonitätsauskunft kostet 25 € + USt
    const before = (await prisma.company.findUniqueOrThrow({ where: { id: company.id } })).bankBalanceCents;
    await g.post(`/deals/${d1.id}/credit-check`).expect(200);
    expect(Number(before) - Number((await prisma.company.findUniqueOrThrow({ where: { id: company.id } })).bankBalanceCents)).toBe(2975);

    const c1 = await g.post(`/deals/${d1.id}/offer`, { unitPriceCents: 130_000, paymentDays: 30, deliveryDays: 10 }).expect(200);
    expect(c1.body.result).toBe('COUNTER');
    await g.post(`/deals/${d1.id}/offer`, { unitPriceCents: 99_000, paymentDays: 30, deliveryDays: 10 }).expect(200).expect((r) => expect(r.body.result).toBe('ACCEPT'));
    await g.post(`/deals/${d1.id}/offer`, { unitPriceCents: 99_000, paymentDays: 30, deliveryDays: 10 }).expect(409);

    // Lieferung (1 Beratertag je Werktag) -> Rechnung
    await advance(worldId, 6);
    let row = await prisma.customerDeal.findUniqueOrThrow({ where: { id: d1.id } });
    expect(row.status).toBe('INVOICED');
    expect(Number(row.invoiceNetCents)).toBe(297_000);
    expect(Number(row.invoiceVatCents)).toBe(56_430);
    const letters = await g.get('/letters').expect(200);
    expect(letters.body.letters.some((l: { subject: string }) => l.subject.includes('Auftrag abgeschlossen'))).toBe(true);

    // Zahlung zum (vorgezogenen) Zahlungstag
    const bal = Number((await prisma.company.findUniqueOrThrow({ where: { id: company.id } })).bankBalanceCents);
    await prisma.customerDeal.update({ where: { id: d1.id }, data: { payGameDay: (await today(worldId)) + 1 } });
    await advance(worldId, 1);
    row = await prisma.customerDeal.findUniqueOrThrow({ where: { id: d1.id } });
    expect(row.status).toBe('PAID');
    const tx = await prisma.bankTransaction.findFirst({ where: { companyId: company.id, counterparty: 'Testkunde GmbH' } });
    expect(Number(tx?.amountCents)).toBe(353_430);
    expect(Number((await prisma.company.findUniqueOrThrow({ where: { id: company.id } })).bankBalanceCents)).toBeGreaterThan(bal);

    // Forderungsausfall: Umsatz und USt werden berichtigt
    const now = await today(worldId);
    const d2 = await mk({ status: 'INVOICED', units: 1, deliveredUnits: 1, agreedUnitCents: 100_000n, invoicedGameDay: now - 50, paymentDueGameDay: now - 44, payGameDay: null, invoiceNetCents: 100_000n, invoiceVatCents: 19_000n });
    await advance(worldId, 1);
    expect((await prisma.customerDeal.findUniqueOrThrow({ where: { id: d2.id } })).status).toBe('DEFAULTED');
    const all = await g.get('/letters').expect(200);
    expect(all.body.letters.some((l: { subject: string }) => l.subject.includes('Insolvenzverfahren'))).toBe(true);

    // Ablehnen
    const d3 = await mk({ createdGameDay: await today(worldId), expiresGameDay: (await today(worldId)) + 7 });
    await g.post(`/deals/${d3.id}/decline`).expect(200);
    expect((await prisma.customerDeal.findUniqueOrThrow({ where: { id: d3.id } })).status).toBe('DECLINED');
  }, 120_000);
});

describe('TV-Pitch-Show über die API', () => {
  it('führt von der Bewerbung über den Drehtag bis zu Deal und Ausstrahlung', async () => {
    const { token, worldId } = await setup();
    const g = api(token, worldId);
    await g.post('/company', { name: 'Pitchwerk', legalForm: 'EINZELUNTERNEHMEN', industryId: 'software', cityId: 'berlin' }).expect(201);
    await advance(worldId, 25);
    // Einzelunternehmen dürfen nicht pitchen
    const blocked = await g.get('/pitch').expect(200);
    expect(blocked.body.canApply).toBe(false);
    expect(blocked.body.applyBlockedReason).toContain('Kapitalgesellschaften');
    await g.post('/pitch/apply').expect(400);

    // Als UG
    const company = await prisma.company.findFirstOrThrow({ where: { worldId } });
    await prisma.company.update({ where: { id: company.id }, data: { legalForm: 'UG', shareCapitalCents: 500_000n, totalShares: 10_000 } });
    await g.patch('/company', { priceCents: 25_000 }).expect(200);
    await advance(worldId, 30);
    await g.post('/pitch/apply').expect(200);
    await g.post('/pitch/apply').expect(400);
    let p = await prisma.tvPitch.findFirstOrThrow({ where: { companyId: company.id } });
    expect(p.status).toBe('APPLIED');

    // Casting-Entscheidung
    await prisma.tvPitch.update({ where: { id: p.id }, data: { decisionGameDay: (await today(worldId)) + 1 } });
    await advance(worldId, 1);
    p = await prisma.tvPitch.findUniqueOrThrow({ where: { id: p.id } });
    expect(['INVITED', 'REJECTED']).toContain(p.status);
    const now = await today(worldId);
    if (p.status === 'REJECTED') p = await prisma.tvPitch.update({ where: { id: p.id }, data: { status: 'INVITED', recordingGameDay: now, broadcastGameDay: now + 30 } });
    else p = await prisma.tvPitch.update({ where: { id: p.id }, data: { recordingGameDay: now } });

    // Ohne Forderung kein Start; dann vorbereiten und vor die Investoren
    await g.post('/pitch/start').expect(400);
    await g.post('/pitch/prepare', { askCents: 1_000_000, askStakeBp: 100 }).expect(400);
    await g.post('/pitch/prepare', { askCents: 2_000_000, askStakeBp: 1500 }).expect(200);
    expect((await g.get('/state').expect(200)).body.pitchAction).toBe(true);
    await g.post('/pitch/start').expect(200);
    let dto = (await g.get('/pitch').expect(200)).body;
    expect(dto.pitch.status).toBe('IN_SHOW');
    expect(dto.pitch.questions).toHaveLength(3);
    expect(dto.pitch.questions[0].options[0]).not.toHaveProperty('kind');
    for (const q of dto.pitch.questions) await g.post('/pitch/answer', { questionId: q.id, optionId: q.options[q.options.length - 1].id }).expect(200);
    dto = (await g.get('/pitch').expect(200)).body;
    expect(dto.pitch.offers).toHaveLength(INVESTORS.length);

    // Sicherstellen, dass ein Angebot vorliegt (Interesse hängt vom Zufall ab)
    let offer = dto.pitch.offers.find((o: { status: string }) => o.status === 'OFFER');
    if (!offer) {
      const raw = (await prisma.tvPitch.findUniqueOrThrow({ where: { id: p.id } })).offers as { investorKey: string }[];
      raw[0] = { ...raw[0], status: 'OFFER', amountCents: 2_000_000, stakeBp: 2000, score: 0.6, countered: false, message: 'Test' } as never;
      await prisma.tvPitch.update({ where: { id: p.id }, data: { offers: raw as object[] } });
      offer = { investorKey: raw[0].investorKey };
    }
    await g.post('/pitch/counter', { investorKey: offer.investorKey, askCents: 2_000_000, askStakeBp: 5000 }).expect(200);
    const after = (await g.get('/pitch').expect(200)).body.pitch.offers.find((o: { investorKey: string }) => o.investorKey === offer.investorKey);
    expect(after.countered).toBe(true);
    // 50 % sind mehr als jeder Investor verlangt -> angenommen
    expect(after.status).toBe('OFFER');
    expect(after.stakeBp).toBe(5000);
    await g.post('/pitch/counter', { investorKey: offer.investorKey, askCents: 2_000_000, askStakeBp: 4000 }).expect(409);
    await g.post('/pitch/accept', { investorKey: offer.investorKey }).expect(200);
    p = await prisma.tvPitch.findUniqueOrThrow({ where: { id: p.id } });
    expect(p.status).toBe('DUE_DILIGENCE');

    // Due Diligence und Ausstrahlung
    const bal = Number((await prisma.company.findUniqueOrThrow({ where: { id: company.id } })).bankBalanceCents);
    await prisma.tvPitch.update({ where: { id: p.id }, data: { hype: 0, ddEndGameDay: (await today(worldId)) + 1, broadcastGameDay: (await today(worldId)) + 2 } });
    await advance(worldId, 2);
    p = await prisma.tvPitch.findUniqueOrThrow({ where: { id: p.id } });
    expect(['DEAL_CLOSED', 'DEAL_FAILED']).toContain(p.status);
    const c2 = await prisma.company.findUniqueOrThrow({ where: { id: company.id } });
    if (p.status === 'DEAL_CLOSED') {
      const holding = await prisma.shareholding.findFirstOrThrow({ where: { companyId: company.id, holderType: 'INVESTOR' } });
      expect(holding.shares).toBe(10_000); // 50 % -> gleich viele neue Anteile
      expect(c2.totalShares).toBe(20_000);
      expect(Number(c2.shareCapitalCents)).toBe(1_000_000);
      const inflow = await prisma.bankTransaction.findFirstOrThrow({ where: { companyId: company.id, category: 'EIGENKAPITAL' } });
      expect(Number(inflow.amountCents)).toBe(2_000_000);
      expect(Number(c2.bankBalanceCents)).toBeGreaterThan(bal);
      expect((await g.get('/pitch').expect(200)).body.founderStakeBp).toBe(5000);
    }
    expect(p.broadcastDone).toBe(true);
    expect(c2.demandBoostBp).toBeGreaterThan(0);
    const s = (await g.get('/state').expect(200)).body;
    expect(s.company.demandBoostFactor).toBeGreaterThan(1);
  }, 180_000);
});
