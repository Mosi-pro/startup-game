/**
 * Täglicher Wirtschaftslauf einer Welt (läuft in der Spielzeit-Transaktion).
 * Speicherschonend: je Unternehmen und Tag höchstens 2 Kontoumsätze und 1 Monatswert-Update.
 */
import {
  KLEINUNTERNEHMER_LAUFEND_CENTS,
  KLEINUNTERNEHMER_VORJAHR_CENTS,
  MONTH_NAMES,
  demandBoostFactor,
  healthInsuranceMonthly,
  industryEconomics,
  monthlyFixedCosts,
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

  // 3) Geschäftstag aller aktiven Unternehmen (inkl. Großaufträge)
  await runBusinessDay(tx, ctx);

  // 3b) TV-Show: Casting, Due Diligence, Ausstrahlung
  await runPitchDay(tx, ctx, events);

  // 4) Finanzamt: Fristen, Bescheide, Lastschriften, Mahnwesen
  await processTaxDay(tx, ctx);
  return events;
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
    // Großaufträge haben Vorrang und belegen Kapazität; der Rest bleibt für Laufkundschaft
    const orderShare = await runDealsDay(tx, ctx, { ...c, grossMarginBp: c.industry.grossMarginBp }, city.name, city.purchasingPower, date.weekday);
    const reputationNow = (await tx.company.findUniqueOrThrow({ where: { id: c.id }, select: { reputation: true } })).reputation;
    c.reputation = reputationNow;
    const r = simulateBusinessDay(
      {
        industryId: c.industryId,
        grossMarginBp: c.industry.grossMarginBp,
        priceCents: n(c.priceCents),
        marketingMonthlyCents: n(c.marketingMonthlyCents),
        reputation: c.reputation,
        cityPopulation: city.population,
        purchasingPower: city.purchasingPower,
        demandIndex: demandIdx.get(city.id) ?? 100,
        competitors: (competitorCount.get(`${c.headquartersCityId}|${c.industryId}`) ?? 1) - 1,
        weekday: date.weekday,
        boostFactor: demandBoostFactor(c.demandBoostBp, c.demandBoostStartDay, c.demandBoostDays, c.investorDemandBp, ctx.gameDay),
        capacityFactor: 1 - orderShare,
      },
      c.id,
      ctx.gameDay,
    );
    if (r.reputationDelta !== 0) {
      const rep = Math.max(0, Math.min(1000, c.reputation + r.reputationDelta));
      if (rep !== c.reputation) await tx.company.update({ where: { id: c.id }, data: { reputation: rep } });
    }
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
      await moveBusiness(tx, c.id, { ...base, amountCents: -fixed.insuranceCents, counterparty: 'Versicherung', purpose: `Betriebshaftpflicht ${label}`, category: 'VERSICHERUNG' });
      await moveBusiness(tx, c.id, { ...base, amountCents: -(sw + swVat), counterparty: 'Telekom/Software', purpose: `Telefon, Internet, Software ${label}`, category: 'BUEROKOSTEN' });
      opex += fixed.insuranceCents + (deductible ? sw : sw + swVat);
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
