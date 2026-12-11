/**
 * Durchgängiger Test der Wirtschaft: Gründung, Behördenwege, Geschäftsbetrieb,
 * Umsatzsteuer, Mahnwesen/Schätzung, Jahreserklärung und Bescheid.
 * Die Spieltage werden direkt über die Tages-Handler verarbeitet (wie die Spielzeit-Engine).
 */
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { soleProprietorIncomeTax } from '@startup-sim/shared';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { clockEngine } from '../src/game/clock.js';
import { runDayHandlers } from '../src/game/dayHandlers.js';

const app = createApp();
const uid = () => crypto.randomBytes(4).toString('hex');
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function setup(difficulty = 'NORMAL') {
  const name = `oeko_${uid()}`;
  const reg = await request(app).post('/api/auth/register').send({ email: `${name}@test.local`, username: name, password: 'Testpasswort123' }).expect(201);
  const token = reg.body.accessToken as string;
  const w = await request(app)
    .post('/api/worlds')
    .set(auth(token))
    .send({ name: `Wirtschaft ${uid()}`, visibility: 'PRIVATE', mode: 'CAREER', difficulty, maxPlayers: 4, speed: 'NORMAL', gameStartDate: '2027-01-01' })
    .expect(201);
  // Die Engine soll in diesem Test nicht selbstständig ticken
  await clockEngine.removeWorld(w.body.world.id);
  return { token, worldId: w.body.world.id as string };
}

async function advance(worldId: string, days: number) {
  const w = await prisma.world.findUniqueOrThrow({ where: { id: worldId } });
  const start = w.gameStartDate.toISOString().slice(0, 10);
  for (let d = w.currentGameDay + 1; d <= w.currentGameDay + days; d++) {
    await prisma.$transaction(async (tx) => {
      await tx.world.update({ where: { id: worldId }, data: { currentGameDay: d } });
      await runDayHandlers(tx, worldId, start, d);
    }, { timeout: 30_000 });
  }
}

const api = (token: string, worldId: string) => ({
  get: (p: string) => request(app).get(`/api/worlds/${worldId}/game${p}`).set(auth(token)),
  post: (p: string, body: object = {}) => request(app).post(`/api/worlds/${worldId}/game${p}`).set(auth(token)).send(body),
  patch: (p: string, body: object) => request(app).patch(`/api/worlds/${worldId}/game${p}`).set(auth(token)).send(body),
});

afterAll(async () => {
  await clockEngine.stop();
  await prisma.$disconnect();
});

describe('Steuerrecht (gemeinsame Spiellogik)', () => {
  it('berechnet Einkommensteuer 2025 mit Gewerbesteueranrechnung', () => {
    const r = soleProprietorIncomeTax(6_000_000, 400);
    expect(r.tarif).toBe(1_441_500); // § 32a EStG 2025: 60.000 € -> 14.415 €
    expect(r.gewst).toBeGreaterThan(0);
    expect(r.anrechnung).toBeLessThanOrEqual(r.gewst);
  });
});

describe('Wirtschaft – Einzelunternehmen von der Gründung bis zum Steuerbescheid', () => {
  it('durchläuft Gründung, Betrieb, Voranmeldungen, Schätzung und Jahresveranlagung', async () => {
    const { token, worldId } = await setup();
    const g = api(token, worldId);

    // Startguthaben und Katalog
    const s0 = await g.get('/state').expect(200);
    expect(s0.body.privateBalanceCents).toBe(2_500_000);
    expect(s0.body.company).toBeNull();
    const cat = await g.get('/catalog').expect(200);
    expect(cat.body.industries.length).toBe(30);
    expect(cat.body.cities.length).toBeGreaterThan(10);

    // Ungültige Gründung wird abgelehnt
    await g.post('/company', { name: 'X', legalForm: 'EINZELUNTERNEHMEN', industryId: 'beratung', cityId: 'mainz' }).expect(400);

    // Gründung Einzelunternehmen in Mainz (Hebesatz 310 %)
    const f = await g.post('/company', { name: 'Kanzlei Nord', legalForm: 'EINZELUNTERNEHMEN', industryId: 'beratung', cityId: 'mainz' }).expect(201);
    expect(f.body.company.status).toBe('FOUNDED');
    expect(f.body.company.name).toBe('Kanzlei Nord e. K.');
    await g.post('/company', { name: 'Zweitfirma', legalForm: 'EINZELUNTERNEHMEN', industryId: 'beratung', cityId: 'mainz' }).expect(409);

    // Gewerbeamt arbeitet -> aktiv, Fragebogen wartet
    await advance(worldId, 3);
    let st = await g.get('/state').expect(200);
    expect(st.body.company.status).toBe('ACTIVE');
    const cases = await g.get('/cases').expect(200);
    const fragebogen = cases.body.cases.find((c: { kind: string }) => c.kind === 'FRAGEBOGEN');
    expect(fragebogen.status).toBe('WAITING_PLAYER');

    // Marketing und Preis setzen
    await g.patch('/company', { marketingMonthlyCents: 50_000, priceCents: 90_000 }).expect(200);
    await g.post(`/cases/${fragebogen.id}/submit`, { expectedRevenueCents: 9_000_000, expectedProfitCents: 6_000_000, kleinunternehmer: false }).expect(200);

    // Etwas Startkapital ins Unternehmen
    await g.post('/bank/transfer', { direction: 'EINLAGE', amountCents: 500_000 }).expect(200);

    // 2 Monate Betrieb -> Steuernummer, Umsätze, Voranmeldungen
    await advance(worldId, 60);
    st = await g.get('/state').expect(200);
    expect(st.body.company.taxNumber).toMatch(/^\d+\/\d+\/\d+$/);
    expect(['MONTHLY', 'QUARTERLY']).toContain(st.body.company.vatPeriod);
    expect(st.body.company.prepayIncomeQuarterCents).toBeGreaterThan(0);
    const stats = await g.get('/stats').expect(200);
    const jan = stats.body.months.find((m: { month: number }) => m.month === 1);
    expect(jan.revenueNetCents).toBeGreaterThan(0);
    expect(jan.vatOutCents).toBe(Math.round(jan.revenueNetCents * 0.19));

    // Kontostand = Summe der Umsätze
    const company = await prisma.company.findFirstOrThrow({ where: { worldId } });
    const sum = await prisma.bankTransaction.aggregate({ where: { companyId: company.id, account: 'BUSINESS' }, _sum: { amountCents: true } });
    expect(sum._sum.amountCents).toBe(company.bankBalanceCents);

    // Erste Voranmeldung übermitteln
    let tax = await g.get('/tax').expect(200);
    const firstVa = tax.body.filings.filter((x: { taxType: string }) => x.taxType === 'UST_VA').sort((a: { dueGameDay: number }, b: { dueGameDay: number }) => a.dueGameDay - b.dueGameDay)[0];
    expect(firstVa).toBeTruthy();
    const preview = await g.get(`/tax/filings/${firstVa.id}/preview`).expect(200);
    expect(preview.body.taxCents).toBeGreaterThan(0);
    await g.post(`/tax/filings/${firstVa.id}/submit`).expect(200);
    await g.post(`/tax/filings/${firstVa.id}/submit`).expect(409);
    tax = await g.get('/tax').expect(200);
    expect(tax.body.liabilities.some((l: { label: string; status: string }) => l.label.startsWith('Umsatzsteuer') && l.status !== 'CANCELLED')).toBe(true);

    // Weitere Voranmeldungen bewusst nicht abgeben -> Erinnerung -> Schätzung mit Verspätungszuschlag
    await advance(worldId, 75);
    tax = await g.get('/tax').expect(200);
    expect(tax.body.filings.some((x: { status: string }) => x.status === 'ESTIMATED')).toBe(true);
    expect(tax.body.liabilities.some((l: { kind: string }) => l.kind === 'LATE_FEE')).toBe(true);
    const letters = await g.get('/letters').expect(200);
    const subjects = letters.body.letters.map((l: { subject: string }) => l.subject).join('\n');
    expect(subjects).toContain('Steuernummer');
    expect(subjects).toContain('Erinnerung');
    expect(subjects).toContain('Schätzungsbescheid');

    // Einspruch: geschätzte Voranmeldung nachreichen
    const estimated = tax.body.filings.find((x: { status: string; taxType: string }) => x.status === 'ESTIMATED' && x.taxType === 'UST_VA');
    await g.post(`/tax/filings/${estimated.id}/submit`).expect(200);

    // Alle offenen Voranmeldungen abgeben und Forderungen bezahlen, dann bis ins Folgejahr
    await g.post('/bank/transfer', { direction: 'EINLAGE', amountCents: 1_000_000 }).expect(200);
    for (let round = 0; round < 6; round++) {
      await advance(worldId, 50);
      tax = await g.get('/tax').expect(200);
      for (const x of tax.body.filings.filter((y: { status: string; taxType: string }) => y.status === 'OPEN' && y.taxType === 'UST_VA')) {
        await g.post(`/tax/filings/${x.id}/submit`);
      }
      for (const l of tax.body.liabilities.filter((y: { status: string; payer: string }) => y.status === 'OPEN' && y.payer === 'COMPANY')) {
        await g.post(`/tax/liabilities/${l.id}/pay`);
      }
    }
    st = await g.get('/state').expect(200);
    expect(st.body.gameDay).toBeGreaterThan(365);

    // Jahreserklärungen 2027
    tax = await g.get('/tax').expect(200);
    const est = tax.body.filings.find((x: { taxType: string; year: number }) => x.taxType === 'EST' && x.year === 2027);
    const gew = tax.body.filings.find((x: { taxType: string; year: number }) => x.taxType === 'GEWST' && x.year === 2027);
    const ust = tax.body.filings.find((x: { taxType: string; year: number }) => x.taxType === 'UST_JAHR' && x.year === 2027);
    expect(est && gew && ust).toBeTruthy();
    await g.post(`/tax/filings/${est.id}/submit`).expect(200);
    await g.post(`/tax/filings/${gew.id}/submit`).expect(200);
    await g.post(`/tax/filings/${ust.id}/submit`).expect(200);
    await advance(worldId, 50);
    tax = await g.get('/tax').expect(200);
    const assessed = tax.body.filings.filter((x: { year: number; period: number; status: string }) => x.year === 2027 && x.period === 0 && x.status === 'ASSESSED');
    expect(assessed.length).toBe(3);
    const estBescheid = assessed.find((x: { taxType: string }) => x.taxType === 'EST');
    expect(estBescheid.figures['Einkünfte aus Gewerbebetrieb (Anlage G/EÜR)']).toBeGreaterThan(0);
    const all = (await g.get('/letters').expect(200)).body.letters.map((l: { subject: string }) => l.subject).join('\n');
    expect(all).toContain('Bescheid Einkommensteuer 2027');

    // Privatkonto: Lebenshaltung und Krankenversicherung wurden abgebucht
    const priv = await g.get('/bank?account=PRIVATE').expect(200);
    expect(priv.body.transactions.some((t: { category: string }) => t.category === 'KRANKENVERSICHERUNG')).toBe(true);
    expect(priv.body.transactions.some((t: { category: string }) => t.category === 'LEBENSHALTUNG')).toBe(true);
  }, 300_000);
});

describe('Wirtschaft – UG mit Notar, Handelsregister und Transparenzregister', () => {
  it('gründet eine UG über Notar und Handelsregister und verhängt ein Bußgeld bei fehlender Meldung', async () => {
    const { token, worldId } = await setup('EASY');
    const g = api(token, worldId);
    await g.post('/company', { name: 'Datenwerk', legalForm: 'GMBH', industryId: 'software', cityId: 'berlin', capitalCents: 1_000_000 }).expect(400);
    const f = await g.post('/company', { name: 'Datenwerk', legalForm: 'UG', industryId: 'software', cityId: 'berlin', capitalCents: 500_000 }).expect(201);
    expect(f.body.company.name).toBe('Datenwerk UG (haftungsbeschränkt)');
    await advance(worldId, 25);
    const st = await g.get('/state').expect(200);
    expect(st.body.company.status).toBe('ACTIVE');
    expect(st.body.company.registerNumber).toMatch(/^HRB \d+ B$/);
    const biz = await g.get('/bank?account=BUSINESS').expect(200);
    expect(biz.body.transactions.some((t: { purpose: string }) => t.purpose.includes('Stammkapital'))).toBe(true);
    expect(biz.body.transactions.some((t: { purpose: string }) => t.purpose.includes('Gewerbeanmeldung'))).toBe(true);
    // Entnahme aus einer UG ist nicht zulässig
    await g.post('/bank/transfer', { direction: 'ENTNAHME', amountCents: 10_000 }).expect(400);
    await advance(worldId, 40);
    const tax = await g.get('/tax').expect(200);
    expect(tax.body.liabilities.some((l: { authority: string; kind: string }) => l.authority === 'TRANSPARENZREGISTER' && l.kind === 'PENALTY')).toBe(true);
  }, 120_000);
});
