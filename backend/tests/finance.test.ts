/**
 * Finanzierung: Bankkredit mit Kreditgespräch, Tilgung, Kündigung/Ausfall;
 * Fördermittel; Zahlungsunfähigkeit und Insolvenzverfahren.
 */
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { annuityCents, assessCredit, liquidityStatus, loanSchedule, type CreditInputs } from '@startup-sim/shared';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { clockEngine } from '../src/game/clock.js';
import { runDayHandlers } from '../src/game/dayHandlers.js';

const app = createApp();
const uid = () => crypto.randomBytes(4).toString('hex');
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const api = (token: string, worldId: string) => ({
  get: (p: string) => request(app).get(`/api/worlds/${worldId}/game${p}`).set(auth(token)),
  post: (p: string, body: object = {}) => request(app).post(`/api/worlds/${worldId}/game${p}`).set(auth(token)).send(body),
});

async function setup(legalForm: 'EINZELUNTERNEHMEN' | 'UG' = 'EINZELUNTERNEHMEN') {
  const name = `fin_${uid()}`;
  const reg = await request(app).post('/api/auth/register').send({ email: `${name}@test.local`, username: name, password: 'Testpasswort123' }).expect(201);
  const token = reg.body.accessToken as string;
  const w = await request(app)
    .post('/api/worlds')
    .set(auth(token))
    .send({ name: `Fin ${uid()}`, visibility: 'PRIVATE', mode: 'CAREER', difficulty: 'EASY', maxPlayers: 4, speed: 'NORMAL', gameStartDate: '2027-01-01' })
    .expect(201);
  const worldId = w.body.world.id as string;
  await clockEngine.removeWorld(worldId);
  const g = api(token, worldId);
  await g.post('/company', { name: `Finanz ${uid()}`, legalForm: 'EINZELUNTERNEHMEN', industryId: 'beratung', cityId: 'berlin' }).expect(201);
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

/** Gute Monatszahlen der letzten drei Monate (für die Bonität). */
async function goodHistory(companyId: string, year: number, month: number) {
  for (let i = 1; i <= 3; i++) {
    let m = month - i;
    let y = year;
    if (m < 1) {
      m += 12;
      y -= 1;
    }
    await prisma.companyMonthStat.upsert({
      where: { companyId_year_month: { companyId, year: y, month: m } },
      create: { companyId, year: y, month: m, revenueNetCents: 2_000_000n, opexNetCents: 800_000n },
      update: { revenueNetCents: 2_000_000n, opexNetCents: 800_000n, cogsNetCents: 0n, personnelCents: 0n },
    });
  }
}

afterAll(async () => {
  await clockEngine.stop();
  await prisma.$disconnect();
});

const baseInputs: CreditInputs = {
  kind: 'BANK',
  purpose: 'INVESTITION',
  amountCents: 2_000_000,
  termMonths: 48,
  legalForm: 'UG',
  monthsOperating: 24,
  avgRevenueCents: 2_000_000,
  avgProfitCents: 600_000,
  planProfitCents: 600_000,
  businessBalanceCents: 1_000_000,
  shareCapitalCents: 100_000,
  privateBalanceCents: 2_000_000,
  overdueCount: 0,
  otherLoanPaymentCents: 0,
  schufaNegative: false,
  collateralCents: 500_000,
  personalGuarantee: true,
  answers: null,
};

describe('Kredit-Logik', () => {
  it('Tilgungsplan tilgt vollständig, tilgungsfreie Zeit nur Zinsen', () => {
    const s = loanSchedule(1_000_000, 600, 36, 6);
    expect(s).toHaveLength(36);
    expect(s.slice(0, 6).every((r) => r.principalCents === 0 && r.interestCents === 5_000)).toBe(true);
    expect(s.reduce((a, r) => a + r.principalCents, 0)).toBe(1_000_000);
    expect(s[35].remainingCents).toBe(0);
    expect(annuityCents(1_200_000, 0, 12)).toBe(100_000);
  });

  it('Bonität: gute Zahlen schlagen schlechte, Schönen wird bestraft', () => {
    const good = assessCredit(baseInputs);
    const bad = assessCredit({ ...baseInputs, avgProfitCents: -100_000, overdueCount: 3, schufaNegative: true, collateralCents: 0, businessBalanceCents: -300_000 });
    expect(good.decision).toBe('APPROVE');
    expect(bad.decision).toBe('REJECT');
    expect(good.rateBp).toBeLessThan(bad.rateBp);
    const honest = assessCredit({ ...baseInputs, answers: { umsatz: 'exakt', verwendung: 'plan', krise: 'szenario' } });
    const liar = assessCredit({ ...baseInputs, answers: { umsatz: 'geschoent', verwendung: 'loecher', krise: 'nie' } });
    expect(honest.score - liar.score).toBeGreaterThanOrEqual(30);
    // Bürgschaftsbank hilft ohne Sicherheiten
    const noColl = { ...baseInputs, collateralCents: 0, personalGuarantee: false, avgProfitCents: 150_000 };
    expect(assessCredit({ ...noColl, kind: 'BUERGSCHAFT' }).score).toBeGreaterThan(assessCredit(noColl).score);
  });

  it('Zahlungsunfähigkeit ab 10 % Deckungslücke', () => {
    expect(liquidityStatus(950_000, 1_000_000).illiquid).toBe(false);
    expect(liquidityStatus(800_000, 1_000_000).illiquid).toBe(true);
    expect(liquidityStatus(-200_000, 0).illiquid).toBe(false);
    expect(liquidityStatus(-900_000, 0).illiquid).toBe(true);
  });
});

describe('Kredit über die API', () => {
  it('Antrag, Gespräch, Angebot, Auszahlung, Rate, Sondertilgung, Freigabe der Sicherheit', async () => {
    const { g, worldId, companyId, memberId } = await setup();
    await goodHistory(companyId, 2027, 1);
    await prisma.company.update({ where: { id: companyId }, data: { bankBalanceCents: 1_500_000n } });
    const priv0 = Number((await prisma.founderSavings.findUniqueOrThrow({ where: { memberId } })).balanceCents);

    await g.post('/finance/loans', { kind: 'BANK', purpose: 'INVESTITION', amountCents: 2_000_000, termMonths: 36, planProfitCents: 600_000, collateralCents: 500_000, personalGuarantee: false }).expect(200);
    // zweiter Antrag parallel nicht möglich
    await g.post('/finance/loans', { kind: 'KFW', purpose: 'INVESTITION', amountCents: 1_000_000, termMonths: 36, planProfitCents: 600_000, collateralCents: 0, personalGuarantee: false }).expect(409);
    await advance(worldId, 6);
    let f = (await g.get('/finance').expect(200)).body;
    let loan = f.loans[0];
    expect(loan.status).toBe('INTERVIEW');
    await g.post(`/finance/loans/${loan.id}/interview`, { answers: { umsatz: 'exakt' } }).expect(400);
    await g.post(`/finance/loans/${loan.id}/interview`, { answers: { umsatz: 'exakt', verwendung: 'plan', krise: 'szenario' } }).expect(200);
    await advance(worldId, 5);
    f = (await g.get('/finance').expect(200)).body;
    loan = f.loans[0];
    expect(loan.status).toBe('OFFERED');
    expect(loan.principalCents).toBe(2_000_000);
    expect(loan.interestRateBp).toBeGreaterThan(400);
    const bal0 = Number((await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).bankBalanceCents);
    await g.post(`/finance/loans/${loan.id}/accept`).expect(200);
    const bal1 = Number((await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).bankBalanceCents);
    expect(bal1 - bal0).toBe(2_000_000);
    expect(Number((await prisma.founderSavings.findUniqueOrThrow({ where: { memberId } })).balanceCents)).toBeLessThanOrEqual(priv0 - 500_000);

    // bis nach dem nächsten Monatsersten (Spieltag 31 = 1. Februar)
    await advance(worldId, 25);
    let l = await prisma.loan.findUniqueOrThrow({ where: { id: loan.id } });
    expect(l.paidMonths).toBeGreaterThanOrEqual(1);
    expect(Number(l.outstandingCents)).toBeLessThan(2_000_000);
    expect(await prisma.bankTransaction.count({ where: { companyId, category: 'TILGUNG' } })).toBeGreaterThanOrEqual(1);

    // vollständige Sondertilgung, Sicherheit kommt zurück
    await prisma.company.update({ where: { id: companyId }, data: { bankBalanceCents: 5_000_000n } });
    const privBefore = Number((await prisma.founderSavings.findUniqueOrThrow({ where: { memberId } })).balanceCents);
    const res = await g.post(`/finance/loans/${loan.id}/pay`, { amountCents: Number(l.outstandingCents) }).expect(200);
    expect(res.body.message).toMatch(/vollständig/);
    l = await prisma.loan.findUniqueOrThrow({ where: { id: loan.id } });
    expect(l.status).toBe('REPAID');
    expect(Number((await prisma.founderSavings.findUniqueOrThrow({ where: { memberId } })).balanceCents)).toBe(privBefore + 500_000);
  }, 120_000);

  it('geplatzte Raten führen zu Kündigung, Verwertung und SCHUFA-Eintrag', async () => {
    const { worldId, companyId, memberId } = await setup();
    await prisma.loan.create({
      data: { worldId, companyId, lenderName: 'Hausbank', kind: 'BANK', requestedCents: 1_000_000n, principalCents: 1_000_000n, outstandingCents: 1_000_000n, interestRateBp: 700, termMonths: 24, monthlyPaymentCents: 45_000n, status: 'ACTIVE', startGameDay: -30, requestedGameDay: -40, collateralCents: 200_000n },
    });
    await prisma.company.update({ where: { id: companyId }, data: { bankBalanceCents: 0n } });
    await advance(worldId, 75);
    const l = await prisma.loan.findFirstOrThrow({ where: { companyId } });
    expect(['DEFAULTED', 'REPAID']).toContain(l.status);
    expect(l.terminatedGameDay).not.toBeNull();
    expect((await prisma.founderSavings.findUniqueOrThrow({ where: { memberId } })).schufaNegative).toBe(true);
    expect(await prisma.letter.count({ where: { companyId, subject: 'Kündigung des Darlehens' } })).toBe(1);
    // Einzelkaufmann haftet persönlich
    expect(await prisma.bankTransaction.count({ where: { memberId, account: 'PRIVATE', purpose: { contains: 'Persönliche Haftung' } } })).toBe(1);
  }, 180_000);
});

describe('Fördermittel', () => {
  it('Beratungsförderung: Antrag, Bewilligung, Beratung, Nachweis, Auszahlung', async () => {
    const { g, worldId, companyId } = await setup();
    await prisma.company.update({ where: { id: companyId }, data: { bankBalanceCents: 2_000_000n } });
    await g.post('/finance/grants', { program: 'BERATUNG' }).expect(200);
    await g.post('/finance/grants', { program: 'BERATUNG' }).expect(409);
    await advance(worldId, 11);
    let gr = await prisma.grant.findFirstOrThrow({ where: { companyId, program: 'BERATUNG' } });
    expect(gr.status).toBe('APPROVED');
    await g.post(`/finance/grants/${gr.id}/implement`).expect(200);
    expect(await prisma.letter.count({ where: { companyId, subject: 'Beratungsbericht' } })).toBe(1);
    await g.post(`/finance/grants/${gr.id}/proof`).expect(200);
    const before = Number((await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).bankBalanceCents);
    await advance(worldId, 15);
    gr = await prisma.grant.findUniqueOrThrow({ where: { id: gr.id } });
    expect(gr.status).toBe('PAID');
    expect(Number(gr.paidCents)).toBe(160_000);
    expect(await prisma.bankTransaction.count({ where: { companyId, category: 'FOERDERUNG', amountCents: 160_000n } })).toBe(1);
    void before;
  }, 120_000);

  it('vorzeitiger Maßnahmebeginn schließt Digitalbonus aus; Gründungszuschuss braucht tragfähigen Plan', async () => {
    const { g, worldId, companyId } = await setup();
    await prisma.company.update({ where: { id: companyId }, data: { bankBalanceCents: 3_000_000n, operatingSinceDay: 0 } });
    await g.post('/finance/grants', { program: 'DIGITALBONUS', measure: 'WAWI', plannedCents: 100 }).expect(400);
    await g.post('/finance/grants', { program: 'DIGITALBONUS', measure: 'WAWI', plannedCents: 800_000 }).expect(200);
    const gr = await prisma.grant.findFirstOrThrow({ where: { companyId, program: 'DIGITALBONUS' } });
    const cap0 = (await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).capacityBonusBp;
    await g.post(`/finance/grants/${gr.id}/implement`).expect(200);
    const after = await prisma.grant.findUniqueOrThrow({ where: { id: gr.id } });
    expect(after.status).toBe('REJECTED');
    expect(after.note).toMatch(/Vorzeitiger/);
    expect((await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).capacityBonusBp).toBe(cap0 + 400);

    await g.post('/finance/grants', { program: 'GRUENDUNGSZUSCHUSS', planProfitCents: 10_000 }).expect(200);
    await advance(worldId, 22);
    const gz = await prisma.grant.findFirstOrThrow({ where: { companyId, program: 'GRUENDUNGSZUSCHUSS' } });
    expect(gz.status).toBe('REJECTED');
    expect(gz.note).toMatch(/tragfähig/);
  }, 120_000);
});

describe('Zahlungsunfähigkeit & Insolvenz', () => {
  it('UG: Antragspflicht, Verschleppung, Eröffnung, Insolvenzplan mit Sanierung', async () => {
    const { g, worldId, companyId, memberId } = await setup('UG');
    await prisma.company.update({ where: { id: companyId }, data: { bankBalanceCents: 900_000n, autoDebit: false } });
    await prisma.taxLiability.create({ data: { worldId, memberId, companyId, payer: 'COMPANY', kind: 'TAX', taxType: 'UST_VA', label: 'Umsatzsteuer (Test)', amountCents: 3_000_000n, dueGameDay: -5, createdGameDay: -20 } });
    await advance(worldId, 1);
    let c = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(c.illiquidSinceDay).not.toBeNull();
    expect(await prisma.letter.count({ where: { companyId, subject: 'Achtung: Zahlungsunfähigkeit' } })).toBe(1);
    await advance(worldId, 23);
    expect(await prisma.letter.count({ where: { companyId, subject: 'Insolvenzantragsfrist abgelaufen' } })).toBe(1);

    await g.post('/finance/insolvency').expect(200);
    let ic = await prisma.insolvencyCase.findFirstOrThrow({ where: { companyId } });
    expect(ic.status).toBe('PRELIMINARY');
    expect(ic.delayedDays).toBeGreaterThan(0);
    // Vollstreckungsverbot: keine Pfändung während des Verfahrens
    await advance(worldId, 25);
    ic = await prisma.insolvencyCase.findUniqueOrThrow({ where: { id: ic.id } });
    expect(ic.status).toBe('OPENED');
    c = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(c.status).toBe('INSOLVENT');
    expect(await prisma.bankTransaction.count({ where: { companyId, purpose: { startsWith: 'Kontopfändung' }, gameDay: { gte: ic.filedGameDay } } })).toBe(0);

    await g.post('/finance/insolvency/plan', { contributionCents: 1_500_000 }).expect(200);
    await advance(worldId, 15);
    ic = await prisma.insolvencyCase.findUniqueOrThrow({ where: { id: ic.id } });
    expect(ic.status).toBe('CLOSED_PLAN');
    c = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(c.status).toBe('ACTIVE');
    // alle bis zur Aufhebung bestehenden Forderungen sind durch den Plan erledigt (spätere Bescheide sind neu)
    const left = await prisma.taxLiability.findMany({ where: { companyId, status: 'OPEN', payer: 'COMPANY', createdGameDay: { lte: ic.closedGameDay! } } });
    expect(left.map((x) => x.label)).toEqual([]);
    expect(await prisma.letter.count({ where: { companyId, subject: 'Strafbefehl wegen Insolvenzverschleppung' } })).toBe(1);
  }, 240_000);

  it('Einzelkaufmann: Abwicklung, persönliche Haftung, Neugründung möglich', async () => {
    const { g, worldId, companyId, memberId } = await setup();
    await prisma.company.update({ where: { id: companyId }, data: { bankBalanceCents: 600_000n, autoDebit: false } });
    await prisma.taxLiability.create({ data: { worldId, memberId, companyId, payer: 'COMPANY', kind: 'TAX', taxType: 'UST_VA', label: 'Umsatzsteuer (Test)', amountCents: 2_000_000n, dueGameDay: -5, createdGameDay: -20 } });
    await g.post('/finance/insolvency').expect(200);
    await advance(worldId, 25);
    const ic = await prisma.insolvencyCase.findFirstOrThrow({ where: { companyId } });
    if (ic.status === 'OPENED') await g.post('/finance/insolvency/liquidate').expect(200);
    const c = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(c.status).toBe('DISSOLVED');
    expect(await prisma.bankTransaction.count({ where: { memberId, account: 'PRIVATE', purpose: { contains: 'Restschulden' } } })).toBe(1);
    const st = (await g.get('/state').expect(200)).body;
    expect(st.company).toBeNull();
    await g.post('/company', { name: `Neustart ${uid()}`, legalForm: 'EINZELUNTERNEHMEN', industryId: 'beratung', cityId: 'berlin' }).expect(201);
  }, 180_000);
});
