/**
 * Team & Personal, Website & Onlineshop, Standort & Bau: reine Spiellogik und Abläufe über die API.
 */
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import {
  askDiscount,
  contractor,
  defaultWebsite,
  draftQuote,
  legalGaps,
  marketSalaryCents,
  payslip,
  premisesListings,
  referenceCostCents,
  respondToJobOffer,
  teamEffects,
  websiteQuality,
  type WebsiteConfig,
} from '@startup-sim/shared';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { clockEngine } from '../src/game/clock.js';
import { runDayHandlers } from '../src/game/dayHandlers.js';

const app = createApp();
const uid = () => crypto.randomBytes(4).toString('hex');
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function setup(industryId: string, cityId: string) {
  const name = `twb_${uid()}`;
  const reg = await request(app).post('/api/auth/register').send({ email: `${name}@test.local`, username: name, password: 'Testpasswort123' }).expect(201);
  const token = reg.body.accessToken as string;
  const w = await request(app)
    .post('/api/worlds')
    .set(auth(token))
    .send({ name: `TWB ${uid()}`, visibility: 'PRIVATE', mode: 'CAREER', difficulty: 'EASY', maxPlayers: 4, speed: 'NORMAL', gameStartDate: '2027-01-01' })
    .expect(201);
  const worldId = w.body.world.id as string;
  await clockEngine.removeWorld(worldId);
  const g = api(token, worldId);
  await g.post('/company', { name: `Test ${uid()}`, legalForm: 'EINZELUNTERNEHMEN', industryId, cityId }).expect(201);
  await advance(worldId, 25);
  const company = await prisma.company.findFirstOrThrow({ where: { worldId } });
  expect(company.status).toBe('ACTIVE');
  // Genug Geld, damit die Abläufe nicht an der Liquidität scheitern
  await prisma.company.update({ where: { id: company.id }, data: { bankBalanceCents: 50_000_000n } });
  return { g, worldId, companyId: company.id };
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

describe('Personal-Logik', () => {
  it('rechnet Lohnabrechnungen realistisch', () => {
    const p = payslip(350_000, 'VOLLZEIT');
    expect(p.netCents).toBeGreaterThan(220_000);
    expect(p.netCents).toBeLessThan(260_000);
    expect(p.totalCostCents).toBeGreaterThan(410_000);
    expect(p.totalCostCents).toBeLessThan(440_000);
    const m = payslip(55_600, 'MINIJOB');
    expect(m.netCents).toBe(55_600);
    expect(m.totalCostCents).toBeGreaterThan(70_000);
  });

  it('Marktgehalt folgt Branche und Lohnniveau, Bewerber reagieren aufs Angebot', () => {
    expect(marketSalaryCents('ENTWICKLUNG', 'software', 120)).toBeGreaterThan(marketSalaryCents('ENTWICKLUNG', 'software', 90));
    expect(respondToJobOffer({ salaryWishCents: 400_000, trait: 'zuverlaessig' }, 420_000, 0, 'x').result).toBe('ACCEPT');
    expect(respondToJobOffer({ salaryWishCents: 400_000, trait: 'zuverlaessig' }, 250_000, 0, 'x').result).not.toBe('ACCEPT');
  });

  it('Team wirkt auf Kapazität, Werbung und Website; ohne Verwaltung und Platz sinkt die Produktivität', () => {
    const m = (role: 'FACHKRAFT' | 'MARKETING', _i: number) => ({ role, contract: 'VOLLZEIT' as const, skill: 70, morale: 70, absent: false });
    const small = teamEffects([m('FACHKRAFT', 1), m('MARKETING', 1)], 4);
    expect(small.capacityFactor).toBeGreaterThan(1.5);
    expect(small.marketingEquivalentCents).toBeGreaterThan(0);
    const crowded = teamEffects(Array.from({ length: 8 }, (_, i) => m('FACHKRAFT', i)), 3);
    expect(crowded.productivity).toBeLessThan(0.8);
  });
});

describe('Website-Logik', () => {
  it('bewertet Inhalt, Recht und Technik nachvollziehbar', () => {
    const base = defaultWebsite('Muster GmbH', 'ecommerce');
    const empty = websiteQuality(base, 'ecommerce', 'START').score;
    const good: WebsiteConfig = {
      ...base,
      slogan: 'Gute Dinge, schnell geliefert',
      heroTitle: 'Nachhaltige Haushaltswaren online kaufen',
      heroText: 'Wir verkaufen langlebige Produkte für Küche und Bad – fair produziert, in zwei Tagen bei dir und mit 30 Tagen Rückgaberecht.',
      aboutText: 'Wir sind ein kleines Team aus Mainz und haben 2027 angefangen, weil wir keine Lust mehr auf Wegwerfprodukte hatten. Jedes Produkt testen wir selbst.',
      sections: { ...base.sections, testimonials: true },
      contact: { phone: '06131 123456', email: 'hallo@muster.de', address: 'Große Bleiche 1, Mainz' },
      legal: { impressum: true, datenschutz: true, cookieBanner: true, agb: true, widerruf: true },
      seo: { title: 'Muster – nachhaltige Haushaltswaren', description: 'Langlebige Haushaltswaren, fair produziert und schnell geliefert. Jetzt im Onlineshop von Muster entdecken.', keywords: 'haushaltswaren, nachhaltig, küche' },
      shop: { ...base.shop, enabled: true, payments: ['PAYPAL', 'KREDITKARTE', 'RECHNUNG'] },
    };
    const score = websiteQuality(good, 'ecommerce', 'BUSINESS').score;
    expect(score).toBeGreaterThan(80);
    expect(score).toBeGreaterThan(empty + 30);
    expect(legalGaps(base, false).length).toBeGreaterThan(0);
    expect(legalGaps(good, true)).toHaveLength(0);
    // Unlesbarer Kontrast kostet Punkte
    expect(websiteQuality({ ...good, textColor: '#fefefe' }, 'ecommerce', 'BUSINESS').score).toBeLessThan(score);
  });
});

describe('Bau-Logik', () => {
  it('liefert Mietangebote und Handwerkerangebote rund um den Richtwert', () => {
    const l = premisesListings('w1', 'mainz', 105, 'software', 3);
    expect(l).toHaveLength(5);
    for (const x of l) expect(x.depositCents).toBe(x.coldRentCents * 3);
    const scope = { type: 'UMBAU' as const, size: 80, standard: 1 as const };
    const ref = referenceCostCents('software', scope);
    let quotes = 0;
    for (let i = 0; i < 20; i++) {
      const q = draftQuote(`q${i}`, scope, ref, contractor(`c${i}`, 'UMBAU'));
      if (q.declined) continue;
      quotes++;
      expect(q.priceNetCents).toBeGreaterThan(ref * 0.7);
      expect(q.priceNetCents).toBeLessThan(ref * 1.6);
    }
    expect(quotes).toBeGreaterThan(10);
    const d = askDiscount('d', contractor('c1', 'UMBAU'), 500);
    expect(['GRANTED', 'PARTIAL', 'REFUSED', 'WITHDRAWN']).toContain(d.result);
  });
});

describe('Team über die API', () => {
  it('schreibt aus, führt Gespräche, stellt ein und rechnet Lohn ab', async () => {
    const { g, worldId, companyId } = await setup('software', 'berlin');
    const market = (await g.get('/team').expect(200)).body.marketSalaries.FACHKRAFT as number;
    await g.post('/team/postings', { role: 'FACHKRAFT', contract: 'VOLLZEIT', channel: 'JOBPORTAL', salaryCents: Math.round(market * 1.1), title: 'Softwareentwickler (m/w/d)' }).expect(200);
    // Betriebsnummer wird automatisch beantragt
    expect(await prisma.authorityCase.count({ where: { companyId, kind: 'BETRIEBSNUMMER' } })).toBe(1);

    let team = (await g.get('/team')).body;
    for (let i = 0; i < 30 && team.applicants.length === 0; i++) {
      await advance(worldId, 1);
      team = (await g.get('/team')).body;
    }
    expect(team.applicants.length).toBeGreaterThan(0);
    const a = team.applicants[0];
    await g.post(`/team/applicants/${a.id}/interview`, { questions: ['FACH', 'GEHALT'] }).expect(200);
    team = (await g.get('/team')).body;
    const wish = team.applicants.find((x: { id: string }) => x.id === a.id).salaryWishCents as number;
    expect(wish).toBeGreaterThan(0);
    // Zweites Gespräch nicht möglich
    await g.post(`/team/applicants/${a.id}/interview`, { questions: ['TEAM'] }).expect(409);
    const offer = await g.post(`/team/applicants/${a.id}/offer`, { salaryCents: Math.round(wish * 1.08), contract: 'VOLLZEIT' }).expect(200);
    expect(offer.body.message).toContain('beginnt');

    const emp = await prisma.employee.findFirstOrThrow({ where: { companyId } });
    expect(emp.status).toBe('UPCOMING');
    // Bis zum Arbeitsbeginn (inkl. Betriebsnummer) und zur nächsten Lohnabrechnung vorspulen
    for (let i = 0; i < 130; i++) {
      await advance(worldId, 1);
      const e = await prisma.employee.findUniqueOrThrow({ where: { id: emp.id } });
      const lst = await prisma.taxLiability.count({ where: { companyId, taxType: 'LOHNSTEUER' } });
      if (e.status === 'ACTIVE' && lst > 0) break;
    }
    const c = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(c.employerNumber).toBeTruthy();
    expect((await prisma.employee.findUniqueOrThrow({ where: { id: emp.id } })).status).toBe('ACTIVE');
    expect(await prisma.taxLiability.count({ where: { companyId, taxType: 'LOHNSTEUER' } })).toBeGreaterThan(0);
    expect(await prisma.bankTransaction.count({ where: { companyId, category: 'PERSONAL' } })).toBeGreaterThan(0);
    const stats = await prisma.companyMonthStat.findMany({ where: { companyId } });
    expect(stats.some((s) => Number(s.personnelCents) > 0)).toBe(true);

    // BG-Anmeldung über die Behörden-Seite
    const bg = await prisma.authorityCase.findFirst({ where: { companyId, kind: 'BG_ANMELDUNG' } });
    expect(bg).not.toBeNull();
    if (bg && bg.status !== 'DONE') {
      await g.post(`/cases/${bg.id}/submit`).expect(200);
      expect((await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).bgRegistered).toBe(true);
    }

    // Kündigung mit Frist
    await g.post(`/team/employees/${emp.id}/terminate`).expect(200);
    const after = await prisma.employee.findUniqueOrThrow({ where: { id: emp.id } });
    expect(after.status).toBe('NOTICE');
    expect(after.endGameDay).toBeGreaterThan((await prisma.world.findUniqueOrThrow({ where: { id: worldId } })).currentGameDay);
  }, 240_000);
});

describe('Website über die API', () => {
  it('gestaltet, registriert Domain, veröffentlicht und verkauft online', async () => {
    const { g, worldId, companyId } = await setup('ecommerce', 'berlin');
    const w = (await g.get('/website').expect(200)).body;
    expect(w.published).toBe(false);
    const cfg: WebsiteConfig = {
      ...w.config,
      slogan: 'Alles für dein Zuhause',
      heroTitle: 'Schöne Wohnaccessoires direkt online bestellen',
      heroText: 'Handverlesene Wohnaccessoires aus Europa, in zwei Tagen bei dir, mit 30 Tagen Rückgaberecht und kostenlosem Versand ab 50 Euro.',
      aboutText: 'Wir sind ein junges Team aus Berlin und lieben gutes Design. Jedes Stück in unserem Shop haben wir selbst ausgesucht und getestet, bevor es online geht.',
      sections: { ...w.config.sections, testimonials: true },
      contact: { phone: '030 1234567', email: 'hallo@test.de', address: 'Torstraße 1, Berlin' },
      legal: { impressum: true, datenschutz: true, cookieBanner: true, agb: true, widerruf: true },
      seo: { title: 'Wohnaccessoires online kaufen', description: 'Handverlesene Wohnaccessoires aus Europa – schnell geliefert, 30 Tage Rückgaberecht, Versand ab 50 € frei.', keywords: 'wohnaccessoires, deko, berlin' },
      shop: { ...w.config.shop, enabled: true, payments: ['PAYPAL', 'KREDITKARTE', 'RECHNUNG'] },
    };
    // Shop mit Start-Hosting wird abgelehnt
    await g.post('/website/save', { config: cfg, hosting: 'START' }).expect(400);
    await g.post('/website/save', { config: cfg, hosting: 'BUSINESS' }).expect(200);
    await g.post('/website/publish').expect(400); // ohne Domain
    // Manche Domains sind (wie im echten Leben) schon vergeben – Varianten probieren
    let registered = false;
    for (let i = 0; i < 6 && !registered; i++) {
      const r = await g.post('/website/domain', { label: `wohnen-${uid()}` });
      expect([200, 409]).toContain(r.status);
      registered = r.status === 200;
    }
    expect(registered).toBe(true);
    await g.post('/website/domain', { label: 'shop' }).expect(409);
    await g.post('/website/publish').expect(200);
    const st = (await g.get('/state')).body;
    expect(st.websitePublished).toBe(true);
    await advance(worldId, 20);
    const site = await prisma.website.findUniqueOrThrow({ where: { companyId } });
    expect(site.ordersMonth + (await prisma.companyMonthStat.aggregate({ where: { companyId }, _sum: { onlineOrders: true } }))._sum.onlineOrders!).toBeGreaterThan(0);
    expect(site.abmahnungen).toBe(0);
    await g.post('/website/unpublish').expect(200);
  }, 240_000);
});

describe('Standort & Bau über die API', () => {
  it('mietet Räume, holt Angebote ein, vergibt, baut und nimmt ab', async () => {
    const { g, worldId, companyId } = await setup('beratung', 'mainz');
    let b = (await g.get('/build').expect(200)).body;
    expect(b.premises.kind).toBe('HOMEOFFICE');
    // Ohne eigene Räume kein Umbau
    await g.post('/build/projects', { type: 'UMBAU', size: 60, standard: 1, contractors: 3 }).expect(400);
    const listing = b.listings[0];
    await g.post('/build/rent', { listingId: listing.id }).expect(200);
    b = (await g.get('/build')).body;
    expect(b.premises.kind).toBe(listing.kind);
    expect(b.premises.sqm).toBe(listing.sqm);
    expect(await prisma.bankTransaction.count({ where: { companyId, purpose: { contains: 'Kaution' } } })).toBe(1);

    await g.post('/build/projects', { type: 'RENOVIERUNG', size: Math.min(200, listing.sqm), standard: 1, contractors: 4 }).expect(200);
    let p = (await g.get('/build')).body.projects[0];
    for (let i = 0; i < 20 && !p.quotes.some((q: { status: string }) => q.status === 'RECEIVED'); i++) {
      await advance(worldId, 1);
      p = (await g.get('/build')).body.projects[0];
    }
    const q = p.quotes.find((x: { status: string }) => x.status === 'RECEIVED');
    expect(q).toBeTruthy();
    await g.post(`/build/quotes/${q.id}/discount`, { bp: 500 }).expect(200);
    await g.post(`/build/quotes/${q.id}/discount`, { bp: 500 }).expect(409);
    p = (await g.get('/build')).body.projects[0];
    const q2 = p.quotes.find((x: { id: string }) => x.id === q.id);
    let pick = q2.status === 'RECEIVED' ? q2 : null;
    // Hat der Betrieb sein Angebot zurückgezogen, auf ein anderes warten
    for (let i = 0; i < 20 && !pick; i++) {
      pick = p.quotes.find((x: { status: string }) => x.status === 'RECEIVED') ?? null;
      if (!pick) {
        await advance(worldId, 1);
        p = (await g.get('/build')).body.projects[0];
      }
    }
    if (!pick) {
      // Alle haben abgesagt: neu ausschreiben
      await g.post(`/build/projects/${p.id}/cancel`).expect(200);
      await g.post('/build/projects', { type: 'RENOVIERUNG', size: Math.min(200, listing.sqm), standard: 1, contractors: 5 }).expect(200);
      for (let i = 0; i < 20 && !pick; i++) {
        await advance(worldId, 1);
        p = (await g.get('/build')).body.projects[0];
        pick = p.quotes.find((x: { status: string }) => x.status === 'RECEIVED') ?? null;
      }
    }
    expect(pick).toBeTruthy();
    await g.post(`/build/quotes/${pick.id}/award`).expect(200);
    p = (await g.get('/build')).body.projects[0];
    expect(p.status).toBe('BUILDING');
    expect(p.contractNetCents).toBeGreaterThan(0);
    const awarded = p.quotes.find((x: { status: string }) => x.status === 'ACCEPTED');
    expect(p.paidNetCents).toBe(Math.round((p.contractNetCents * awarded.plan[0]) / 100));

    for (let i = 0; i < 60 && p.status === 'BUILDING'; i++) {
      await advance(worldId, 1);
      p = (await g.get('/build')).body.projects[0];
    }
    expect(p.status).toBe('ACCEPTANCE');
    const before = (await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).reputation;
    await g.post(`/build/projects/${p.id}/accept`).expect(200);
    p = (await g.get('/build')).body.projects[0];
    expect(p.status).toBe('DONE');
    expect(p.paidNetCents).toBe(p.contractNetCents);
    const c = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(c.reputation).toBeGreaterThanOrEqual(before);
    // Renovierung = sofort Aufwand, keine Abschreibung
    const proj = await prisma.constructionProject.findUniqueOrThrow({ where: { id: p.id } });
    expect(proj.afaMonthsLeft).toBe(0);
  }, 240_000);
});
