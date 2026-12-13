/**
 * Täglicher Wirtschaftslauf einer Welt (läuft in der Spielzeit-Transaktion).
 * Speicherschonend: je Unternehmen und Tag höchstens 2 Kontoumsätze und 1 Monatswert-Update.
 */
import {
  KLEINUNTERNEHMER_LAUFEND_CENTS,
  KLEINUNTERNEHMER_VORJAHR_CENTS,
  MONTH_NAMES,
  demandBoostFactor,
  awareness,
  capacityPerDay,
  fittingPremises,
  healthInsuranceMonthly,
  industryEconomics,
  websiteEffects,
  monthlyFixedCosts,
  cycleFactor,
  marketFactor,
  seededRng,
  simulateBusinessDay,
  vatPeriodForPriorYearTax,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import { config } from '../../config.js';
import type { NewWorldEvent } from '../dayHandlers.js';
import { addStat, cities, eur, gameDate, moveBusiness, movePrivate, n, sendLetter } from './core.js';
import { processCasesDay } from './cases.js';
import { runDealsDay } from './deals.js';
import { runPitchDay } from './pitch.js';
import { buildingCapacityFactor, runBuildDay, runPremisesMonth } from './build.js';
import { runMoraleMonth, runPayroll, runTeamDay, teamFor, utilizationOf } from './team.js';
import { runFinanceDay } from './finance.js';
import { disruptionFactor, runInsuranceMonth, runRiskDay } from './risk.js';
import { closeStock, openStock, runInventoryDay, runInventoryMonth, takeStock } from './inventory.js';
import { runAbmahnungCheck, runShopDay, runWebsiteMonth, scoreOf } from './website.js';
import { createAnnualFilings, ensureVatFilings, processTaxDay, sumStats, type WorldCtx } from './taxes.js';

const OVERDRAFT_RATE = 0.13;
const PRIVATE_OVERDRAFT_RATE = 0.12;

export async function runEconomyDay(tx: Tx, ctx: WorldCtx): Promise<NewWorldEvent[]> {
  const events: NewWorldEvent[] = [];
  const date = gameDate(ctx.gameStartDate, ctx.gameDay);

  // 1) Behörden arbeiten Vorgänge ab
  await processCasesDay(tx, ctx);

  // 2) Monatsanfang: Fixkosten, Lebenshaltung, Abschluss Vormonat, Voranmeldungen
  if (date.day === 1) await runMonthStart(tx, ctx, events);

  // 3) Personal, Baustellen, Bewerbungen
  await runOpsDay(tx, ctx);

  // 3a) Geschäftstag aller aktiven Unternehmen (inkl. Großaufträge und Onlineshop)
  await runBusinessDay(tx, ctx);

  // 3b) TV-Show: Casting, Due Diligence, Ausstrahlung
  await runPitchDay(tx, ctx, events);

  // 3c) Finanzierung: Kreditanträge, Raten, Fördermittel, Liquidität, Insolvenzverfahren
  await runFinanceDay(tx, ctx);

  // 3d) Betriebsereignisse, Versicherungsfälle, Steuerberater
  await runRiskDay(tx, ctx);

  // 4) Finanzamt: Fristen, Bescheide, Lastschriften, Mahnwesen
  await processTaxDay(tx, ctx);

  // 5) Zeitraffer-Bremse: Wichtiges unterbricht den schnellen Vorlauf
  const alert = await importantToday(tx, ctx);
  if (alert) events.push(alert);
  return events;
}

/** Wichtige Vorgänge des Tages (Aufforderungen, Mahnungen, Warnungen, neue Kundenanfragen, Bewerbungen). */
async function importantToday(tx: Tx, ctx: WorldCtx): Promise<NewWorldEvent | null> {
  const w = await tx.world.findUnique({ where: { id: ctx.worldId }, select: { timeScale: true, autoSlowdown: true } });
  if (!w || w.timeScale <= 1 || !w.autoSlowdown) return null;
  const letter = await tx.letter.findFirst({ where: { worldId: ctx.worldId, gameDay: ctx.gameDay, kind: { in: ['AUFFORDERUNG', 'MAHNUNG', 'WARNUNG'] } }, include: { company: { select: { name: true } } }, orderBy: { createdAt: 'asc' } });
  let reason: string | null = letter ? `${letter.subject}${letter.company ? ` (${letter.company.name})` : ''}` : null;
  if (!reason) {
    const deal = await tx.customerDeal.findFirst({ where: { worldId: ctx.worldId, createdGameDay: ctx.gameDay }, include: { company: { select: { name: true } } } });
    if (deal) reason = `Neue Kundenanfrage von ${deal.customerName} (${deal.company.name})`;
  }
  if (!reason) {
    const app = await tx.applicant.findFirst({ where: { worldId: ctx.worldId, appliedGameDay: ctx.gameDay }, include: { company: { select: { name: true } } } });
    if (app) reason = `Neue Bewerbung von ${app.name} (${app.company.name})`;
  }
  if (!reason) return null;
  return { type: 'alert.slowdown', message: `Zeitraffer gebremst: ${reason}`, data: { important: true } };
}

async function runOpsDay(tx: Tx, ctx: WorldCtx) {
  const companies = await tx.company.findMany({ where: { worldId: ctx.worldId, status: { in: ['FOUNDED', 'ACTIVE'] }, isNpc: false }, include: { industry: { select: { grossMarginBp: true } } } });
  for (const c of companies) {
    if (!c.ownerMemberId) continue;
    await runTeamDay(tx, ctx, c);
    await runBuildDay(tx, ctx, c);
    await runInventoryDay(tx, ctx, { ...c, grossMarginBp: c.industry.grossMarginBp });
  }
}

/** Kunden sehen den Standort: Lage und Ladenbau wirken vor allem bei Laufkundschaft. */
function locationFactor(industryId: string, locationBp: number) {
  const k = fittingPremises(industryId);
  const share = k === 'LADEN' || k === 'GASTRO' || k === 'PRAXIS' ? 1 : 0.3;
  return 1 + (locationBp * share) / 10000;
}

async function runBusinessDay(tx: Tx, ctx: WorldCtx) {
  const companies = await tx.company.findMany({
    where: { worldId: ctx.worldId, status: 'ACTIVE', isNpc: false, operatingSinceDay: { lte: ctx.gameDay }, priceCents: { gt: 0 } },
    include: { industry: { select: { grossMarginBp: true } } },
  });
  if (companies.length === 0) return;
  const cityMap = await cities();
  const states = await tx.worldCityState.findMany({ where: { worldId: ctx.worldId } });
  const demandIdx = new Map(states.map((s) => [s.cityId, s.demandIndex]));
  const competitorCount = new Map<string, number>();
  for (const c of companies) {
    const k = `${c.headquartersCityId}|${c.industryId}`;
    competitorCount.set(k, (competitorCount.get(k) ?? 0) + 1);
  }
  const date = gameDate(ctx.gameStartDate, ctx.gameDay);

  for (const c of companies) {
    const city = cityMap.get(c.headquartersCityId ?? '');
    if (!city || !c.ownerMemberId) continue;
    const eco = industryEconomics(c.industryId);
    // Team, Ausstattung, Baustellen und Website bestimmen Kapazität und Reichweite
    const team = await teamFor(tx, c, ctx.gameDay);
    const site = await tx.website.findUnique({ where: { companyId: c.id } });
    const web = websiteEffects(!!site?.published, site?.score ?? 0, c.industryId);
    const capMult = team.effects.capacityFactor * (1 + c.capacityBonusBp / 10000) * (await buildingCapacityFactor(tx, c.id, ctx.gameDay)) * disruptionFactor(c, ctx.gameDay);
    // Saison und Konjunktur
    const market = marketFactor(ctx.worldId, c.industryId, ctx.gameDay, date.month);
    const marketing = n(c.marketingMonthlyCents) + team.effects.marketingEquivalentCents;
    const boost = demandBoostFactor(c.demandBoostBp, c.demandBoostStartDay, c.demandBoostDays, c.investorDemandBp, ctx.gameDay);
    // Warenlager: Verkäufe, Shop und Aufträge sind durch den Bestand begrenzt
    const stock = await openStock(tx, ctx, { ...c, grossMarginBp: c.industry.grossMarginBp });
    // Großaufträge haben Vorrang und belegen Kapazität; der Rest bleibt für Laufkundschaft
    const orderShare = await runDealsDay(tx, ctx, { ...c, grossMarginBp: c.industry.grossMarginBp }, city.name, city.purchasingPower, date.weekday, {
      capMult,
      requestFactor: team.effects.requestFactor * web.requestFactor * cycleFactor(ctx.worldId, c.industryId, ctx.gameDay),
      budgetBonusBp: team.effects.dealBudgetBp,
      stock,
    });
    const reputationNow = (await tx.company.findUniqueOrThrow({ where: { id: c.id }, select: { reputation: true } })).reputation;
    c.reputation = reputationNow;
    const r = simulateBusinessDay(
      {
        industryId: c.industryId,
        grossMarginBp: c.industry.grossMarginBp,
        priceCents: n(c.priceCents),
        marketingMonthlyCents: marketing,
        reputation: c.reputation,
        cityPopulation: city.population,
        purchasingPower: city.purchasingPower,
        demandIndex: demandIdx.get(city.id) ?? 100,
        competitors: (competitorCount.get(`${c.headquartersCityId}|${c.industryId}`) ?? 1) - 1,
        weekday: date.weekday,
        boostFactor: boost * market * web.awarenessFactor * locationFactor(c.industryId, c.premisesLocationBp),
        capacityFactor: capMult * (1 - orderShare),
      },
      c.id,
      ctx.gameDay,
    );
    // Lagerbestand begrenzt den Verkauf
    if (stock.stocked && r.units > 0) {
      const sold = takeStock(stock, r.units);
      if (sold < r.units) {
        const ratio = sold / r.units;
        r.revenueNetCents = Math.round(r.revenueNetCents * ratio);
        r.lostUnits += r.units - sold;
        r.units = sold;
        r.reputationDelta -= 1;
      }
      r.cogsNetCents = 0;
    }
    if (stock.stocked && r.units > 0) {
      // Warenqualität wirkt auf den Ruf
      const q = seededRng('quality', c.id, ctx.gameDay)();
      if (stock.quality < 55 && q < 0.2) r.reputationDelta -= 1;
      else if (stock.quality > 84 && q < 0.12) r.reputationDelta += 1;
    }
    // Kundenservice stärkt den Ruf
    const service = team.effects.serviceRepPerDay;
    const serviceDelta = service > 0 && seededRng('service', c.id, ctx.gameDay)() < service - Math.floor(service) ? Math.floor(service) + 1 : Math.floor(service);
    const repDelta = r.reputationDelta + (r.reputationDelta < 0 && service > 0 ? 1 : 0) + serviceDelta;
    if (repDelta !== 0) {
      const rep = Math.max(0, Math.min(1000, c.reputation + repDelta));
      if (rep !== c.reputation) await tx.company.update({ where: { id: c.id }, data: { reputation: rep } });
      c.reputation = rep;
    }
    // Onlineshop: nutzt die verbleibende Kapazität
    if (site?.published) {
      const free = capacityPerDay(c.industryId) * capMult * (1 - orderShare) - r.units;
      await runShopDay(tx, ctx, { ...c, grossMarginBp: c.industry.grossMarginBp }, site, {
        freeCapacity: free,
        purchasingPower: city.purchasingPower,
        awareness: awareness(c.industryId, marketing) * (0.5 + c.reputation / 1000),
        boostFactor: boost * market,
        returnReduction: Math.min(0.25, service * 0.2),
        stock,
      });
      await runAbmahnungCheck(tx, ctx, c, site);
    }
    await closeStock(tx, ctx, c, stock);
    if (r.demandUnits === 0) continue;

    // Umsatzsteuer: Kleinunternehmer und steuerfreie Umsätze ohne USt; Vorsteuer nur bei Regelbesteuerung
    const chargesVat = !c.kleinunternehmer && !eco.vatExempt;
    const deductible = !c.kleinunternehmer && !eco.vatExempt;
    const vatOut = chargesVat ? Math.round((r.revenueNetCents * eco.vatRateBp) / 10000) : 0;
    const inputRate = eco.vatRateBp === 700 ? 700 : 1900;
    const vatOnCogs = Math.round((r.cogsNetCents * inputRate) / 10000);
    const base = { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay };

    if (r.units > 0) {
      await moveBusiness(tx, c.id, { ...base, amountCents: r.revenueNetCents + vatOut, counterparty: 'Kunden', purpose: `Zahlungseingänge ${r.units} × ${eco.unitLabel}`, category: 'ERLOESE' });
      if (r.cogsNetCents > 0)
        await moveBusiness(tx, c.id, { ...base, amountCents: -(r.cogsNetCents + vatOnCogs), counterparty: 'Lieferanten', purpose: `Wareneinsatz/Fremdleistungen ${r.units} × ${eco.unitLabel}`, category: 'WARENEINSATZ' });
    }
    await addStat(tx, c.id, date.year, date.month, {
      revenueNetCents: r.revenueNetCents,
      vatOutCents: vatOut,
      cogsNetCents: deductible ? r.cogsNetCents : r.cogsNetCents + vatOnCogs,
      vatInCents: deductible ? vatOnCogs : 0,
      units: r.units,
      demandUnits: r.demandUnits,
      lostUnits: r.lostUnits,
    });

    // Kleinunternehmer: Überschreiten von 100.000 € im laufenden Jahr beendet die Regelung sofort
    if (c.kleinunternehmer && r.revenueNetCents > 0) {
      const ytd = await sumStats(tx, c.id, date.year, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      if (ytd.revenueNet > KLEINUNTERNEHMER_LAUFEND_CENTS) {
        await tx.company.update({ where: { id: c.id }, data: { kleinunternehmer: false, vatPeriod: c.taxNumber ? 'MONTHLY' : 'NONE' } });
        await sendLetter(tx, { ...base, companyId: c.id, authority: 'FINANZAMT', kind: 'WARNUNG', subject: 'Wegfall der Kleinunternehmerregelung', body: `Ihr Umsatz im laufenden Jahr hat 100.000 € überschritten. Ab sofort unterliegen alle Umsätze von ${c.name} der Regelbesteuerung: Sie müssen Umsatzsteuer ausweisen und monatliche Voranmeldungen abgeben.` });
      }
    }
  }
}

async function runMonthStart(tx: Tx, ctx: WorldCtx, events: NewWorldEvent[]) {
  const date = gameDate(ctx.gameStartDate, ctx.gameDay);
  const prev = date.month === 1 ? { year: date.year - 1, month: 12 } : { year: date.year, month: date.month - 1 };
  const label = `${MONTH_NAMES[date.month - 1]} ${date.year}`;

  const companies = await tx.company.findMany({ where: { worldId: ctx.worldId, status: { in: ['FOUNDED', 'ACTIVE'] }, isNpc: false }, include: { industry: { select: { regulation: true } } } });
  for (const c of companies) {
    if (!c.ownerMemberId) continue;
    const base = { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay };
    // Abschluss Vormonat
    await tx.companyMonthStat.upsert({
      where: { companyId_year_month: { companyId: c.id, year: prev.year, month: prev.month } },
      create: { companyId: c.id, year: prev.year, month: prev.month, endBalanceCents: c.bankBalanceCents, reputation: c.reputation },
      update: { endBalanceCents: c.bankBalanceCents, reputation: c.reputation },
    });
    // Überziehungszinsen
    const bal = n(c.bankBalanceCents);
    let opex = 0;
    let vatIn = 0;
    if (bal < 0) {
      const interest = Math.round((-bal * OVERDRAFT_RATE) / 12);
      await moveBusiness(tx, c.id, { ...base, amountCents: -interest, counterparty: 'Hausbank', purpose: `Zinsen geduldete Überziehung (13,0 % p. a.)`, category: 'ZINSEN' });
      opex += interest;
      if (bal < -500_000) await sendLetter(tx, { ...base, companyId: c.id, authority: 'BANK', kind: 'WARNUNG', subject: 'Kontoüberziehung – bitte umgehend ausgleichen', body: `Ihr Geschäftskonto ist mit ${eur(-bal)} überzogen. Bitte gleichen Sie das Konto aus. ${c.legalForm === 'UG' || c.legalForm === 'GMBH' ? 'Hinweis: Bei Zahlungsunfähigkeit besteht für Geschäftsführer einer Kapitalgesellschaft eine Insolvenzantragspflicht (§ 15a InsO).' : ''}` });
    }
    const fixed = monthlyFixedCosts(c.industry.regulation);
    await moveBusiness(tx, c.id, { ...base, amountCents: -fixed.bankFeeCents, counterparty: 'Hausbank', purpose: `Kontoführung ${label}`, category: 'BANKGEBUEHREN' });
    opex += fixed.bankFeeCents;
    if (c.status === 'ACTIVE') {
      const deductible = !c.kleinunternehmer && !industryEconomics(c.industryId).vatExempt;
      const sw = fixed.softwareNetCents;
      const swVat = Math.round(sw * 0.19);
      await moveBusiness(tx, c.id, { ...base, amountCents: -(sw + swVat), counterparty: 'Telekom/Software', purpose: `Telefon, Internet, Software ${label}`, category: 'BUEROKOSTEN' });
      opex += (deductible ? sw : sw + swVat) + (await runInsuranceMonth(tx, ctx, c, label));
      vatIn += deductible ? swVat : 0;
      const mkt = n(c.marketingMonthlyCents);
      if (mkt > 0) {
        const mktGross = mkt + Math.round(mkt * 0.19);
        const balNow = n((await tx.company.findUniqueOrThrow({ where: { id: c.id }, select: { bankBalanceCents: true } })).bankBalanceCents);
        if (balNow >= mktGross) {
          await moveBusiness(tx, c.id, { ...base, amountCents: -mktGross, counterparty: 'Werbeagentur', purpose: `Marketingbudget ${label}`, category: 'MARKETING' });
          opex += deductible ? mkt : mktGross;
          vatIn += deductible ? mktGross - mkt : 0;
        } else {
          await tx.company.update({ where: { id: c.id }, data: { marketingMonthlyCents: 0 } });
          await sendLetter(tx, { ...base, companyId: c.id, sender: 'Werbeagentur', kind: 'WARNUNG', subject: 'Kampagnen pausiert – Budget nicht gedeckt', body: `Ihr Marketingbudget von ${eur(mktGross)} (brutto) konnte nicht abgebucht werden. Alle Kampagnen wurden pausiert. Sie können das Budget im Unternehmen wieder aktivieren.` });
        }
      }
    }
    // Miete, Abschreibungen, Hosting, Löhne
    const prem = await runPremisesMonth(tx, ctx, c, label);
    const webCost = await runWebsiteMonth(tx, ctx, c, label);
    opex += prem.opex + webCost.opex;
    vatIn += prem.vatIn + webCost.vatIn;
    await runPayroll(tx, ctx, c);
    await runInventoryMonth(tx, c);
    const prevStat = await tx.companyMonthStat.findUnique({ where: { companyId_year_month: { companyId: c.id, year: prev.year, month: prev.month } } });
    const team = await teamFor(tx, c, ctx.gameDay);
    await runMoraleMonth(tx, ctx, c, utilizationOf(prevStat?.demandUnits ?? 0, c.industryId, team.effects.capacityFactor * (1 + c.capacityBonusBp / 10000)));
    const site = await tx.website.findUnique({ where: { companyId: c.id } });
    if (site) await tx.website.update({ where: { id: site.id }, data: { score: scoreOf(site, c.industryId, team.effects.webQuality).score } });
    await addStat(tx, c.id, date.year, date.month, { opexNetCents: opex, vatInCents: vatIn });
    await ensureVatFilings(tx, ctx, c);

    // Jahreswechsel: Jahreserklärungen, Kleinunternehmer- und Voranmeldungsstatus
    if (date.month === 1 && c.status === 'ACTIVE' && c.operatingSinceDay != null && c.operatingSinceDay < ctx.gameDay) {
      await createAnnualFilings(tx, ctx, c, prev.year);
      const py = await sumStats(tx, c.id, prev.year, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      if (c.kleinunternehmer && py.revenueNet > KLEINUNTERNEHMER_VORJAHR_CENTS) {
        await tx.company.update({ where: { id: c.id }, data: { kleinunternehmer: false, vatPeriod: c.taxNumber ? 'QUARTERLY' : 'NONE' } });
        await sendLetter(tx, { ...base, companyId: c.id, authority: 'FINANZAMT', kind: 'BESCHEID', subject: `Regelbesteuerung ab ${date.year}`, body: `Ihr Vorjahresumsatz von ${eur(py.revenueNet)} übersteigt 25.000 €. Ab dem 01.01.${date.year} gilt für ${c.name} die Regelbesteuerung. Voranmeldungen sind vierteljährlich abzugeben.` });
      } else if (!c.kleinunternehmer && c.taxNumber && c.vatPeriod !== 'NONE') {
        const period = vatPeriodForPriorYearTax(py.vatOut - py.vatIn);
        // Gründungsjahr und Folgejahr: nicht jährlich
        const founded = gameDate(ctx.gameStartDate, c.operatingSinceDay).year;
        const next = period === 'YEARLY' && date.year - founded < 2 ? 'QUARTERLY' : period;
        if (next !== c.vatPeriod) {
          await tx.company.update({ where: { id: c.id }, data: { vatPeriod: next } });
          await sendLetter(tx, { ...base, companyId: c.id, authority: 'FINANZAMT', kind: 'INFO', subject: `Voranmeldungszeitraum ${date.year}`, body: `Aufgrund Ihrer Umsatzsteuer im Vorjahr (${eur(py.vatOut - py.vatIn)}) gilt ab ${date.year}: ${next === 'MONTHLY' ? 'monatliche' : next === 'QUARTERLY' ? 'vierteljährliche' : 'nur jährliche'} Abgabe.` });
        }
      }
    }
  }

  // Privat: Lebenshaltung, Krankenversicherung (Selbstständige), Dispozinsen
  const owners = new Set(companies.map((c) => c.ownerMemberId));
  const savings = await tx.founderSavings.findMany({ where: { member: { worldId: ctx.worldId } } });
  for (const s of savings) {
    const base = { worldId: ctx.worldId, memberId: s.memberId, gameDay: ctx.gameDay };
    if (n(s.balanceCents) < 0) {
      const interest = Math.round((-n(s.balanceCents) * PRIVATE_OVERDRAFT_RATE) / 12);
      await movePrivate(tx, { ...base, amountCents: -interest, counterparty: 'Hausbank', purpose: 'Dispozinsen (12,0 % p. a.)', category: 'ZINSEN' });
    }
    await movePrivate(tx, { ...base, amountCents: -n(s.monthlyLivingCostCents), counterparty: 'Lebenshaltung', purpose: `Miete, Lebensmittel, Versicherungen ${label}`, category: 'LEBENSHALTUNG' });
    if (owners.has(s.memberId)) {
      const kv = healthInsuranceMonthly(n(s.healthInsuranceBaseCents));
      await movePrivate(tx, { ...base, amountCents: -kv, counterparty: 'Krankenkasse', purpose: `Kranken- und Pflegeversicherung (freiwillig) ${label}`, category: 'KRANKENVERSICHERUNG' });
    }
  }

  // Speicherplatz: alte Kontoumsätze (> ca. 13 Spielmonate) und überzählige Ereignisse löschen
  await tx.bankTransaction.deleteMany({ where: { worldId: ctx.worldId, gameDay: { lt: ctx.gameDay - 400 } } });
  const cutoff = await tx.worldEvent.findMany({ where: { worldId: ctx.worldId }, orderBy: { createdAt: 'desc' }, skip: config.WORLD_EVENT_RETENTION, take: 1, select: { createdAt: true } });
  if (cutoff[0]) await tx.worldEvent.deleteMany({ where: { worldId: ctx.worldId, createdAt: { lte: cutoff[0].createdAt } } });
  void events;
}
