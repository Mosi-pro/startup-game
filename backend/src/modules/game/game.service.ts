import {
  INDUSTRIES,
  PREMISES_KINDS,
  REGIONS,
  awareness,
  demandBoostFactor,
  type BuildDto,
  type ContractType,
  type EmployeeRole,
  type HiringChannel,
  type HostingPlan,
  type InterviewQuestion,
  type PremisesKind,
  type ProjectType,
  type TeamDto,
  type WebsiteConfig,
  type WebsiteDto,
  type InventoryDto,
  type FinanceDto,
  type RiskDto,
  type InsuranceKind,
  type AdvisorPackage,
  type GrantProgram,
  type LoanKind,
  type LoanPurpose,
  type CustomerDealDto,
  type PlayerOffer,
  type TvPitchDto,
  type BankTxDto,
  type CaseDto,
  type CatalogDto,
  type CompanyDto,
  type FilingDto,
  type FoundCompanyInput,
  type GameStateDto,
  type LetterDto,
  type LiabilityDto,
  type MonthStatDto,
} from '@startup-sim/shared';
import { prisma, type Tx } from '../../db.js';
import { badRequest, conflict, forbidden, notFound } from '../../http/errors.js';
import { toIsoDate } from '../../game/clock.js';
import { clockEngine } from '../../game/clock.js';
import { STARTING_SAVINGS_CENTS, city, cities, eur, n } from '../../game/economy/core.js';
import { LEGAL_FORM_COSTS, foundCompany, submitCase } from '../../game/economy/cases.js';
import { computeFiling, payLiability, submitFiling, type WorldCtx } from '../../game/economy/taxes.js';
import { moveBusiness, movePrivate, tryDebitBusiness, tryDebitPrivate } from '../../game/economy/core.js';
import type { Company } from '../../generated/prisma/client.js';
import * as deals from '../../game/economy/deals.js';
import * as pitch from '../../game/economy/pitch.js';
import * as team from '../../game/economy/team.js';
import * as web from '../../game/economy/website.js';
import * as build from '../../game/economy/build.js';
import * as stock from '../../game/economy/inventory.js';
import * as financeLib from '../../game/economy/finance.js';
import * as riskLib from '../../game/economy/risk.js';

type LoanApplyInput = { kind: LoanKind; purpose: LoanPurpose; amountCents: number; termMonths: number; planProfitCents: number; collateralCents: number; personalGuarantee: boolean };
type GrantApplyInput = { program: GrantProgram; measure?: string; plannedCents?: number; planProfitCents?: number };

/** Weltkontext inkl. aktuellem Spieltag (aus der laufenden Uhr, sonst aus der DB). */
async function worldCtx(worldId: string): Promise<WorldCtx & { status: string; difficulty: string }> {
  const w = await prisma.world.findUnique({ where: { id: worldId }, select: { id: true, gameStartDate: true, currentGameDay: true, status: true, difficulty: true } });
  if (!w) throw notFound('Welt nicht gefunden.');
  const live = clockEngine.getState(worldId);
  return { worldId, gameStartDate: toIsoDate(w.gameStartDate), gameDay: live?.currentGameDay ?? w.currentGameDay, status: w.status, difficulty: w.difficulty };
}

/** Mitgliedschaft prüfen und Privatkonto bei Bedarf anlegen. */
async function member(worldId: string, userId: string) {
  const m = await prisma.worldMember.findUnique({ where: { worldId_userId: { worldId, userId } } });
  if (!m) throw forbidden('Du bist kein Mitglied dieser Welt.');
  const has = await prisma.founderSavings.findUnique({ where: { memberId: m.id } });
  if (!has) {
    const ctx = await worldCtx(worldId);
    const start = STARTING_SAVINGS_CENTS[ctx.difficulty] ?? STARTING_SAVINGS_CENTS.NORMAL;
    await prisma.$transaction(async (tx) => {
      const created = await tx.founderSavings.upsert({ where: { memberId: m.id }, create: { memberId: m.id, initialCents: BigInt(start), balanceCents: 0n }, update: {} });
      if (n(created.balanceCents) === 0 && n(created.initialCents) === start) {
        await movePrivate(tx, { worldId, memberId: m.id, gameDay: ctx.gameDay, amountCents: start, counterparty: 'Ersparnisse', purpose: 'Eigene Ersparnisse (Startguthaben)', category: 'STARTKAPITAL' });
      }
    });
  }
  return m;
}

/** Schreibaktionen nur in laufenden Welten; Konflikte mit dem Spieltag führen zu einem verständlichen Fehler. */
async function act<T>(worldId: string, fn: (tx: Tx, ctx: WorldCtx) => Promise<T>): Promise<T> {
  const ctx = await worldCtx(worldId);
  if (ctx.status !== 'ACTIVE') throw conflict('Die Welt ist pausiert oder archiviert.');
  try {
    return await prisma.$transaction((tx) => fn(tx, ctx), { timeout: 15_000 });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === 'P2034' || /deadlock|lock wait/i.test(String((e as Error).message))) throw conflict('Der Spieltag wurde gerade verarbeitet. Bitte erneut versuchen.');
    throw e;
  }
}

async function ownCompany(memberId: string, tx: Tx | typeof prisma = prisma) {
  return tx.company.findFirst({ where: { ownerMemberId: memberId, status: { in: ['PLANNING', 'FOUNDED', 'ACTIVE', 'INSOLVENT'] } }, orderBy: { createdAt: 'desc' } });
}

async function currentBoost(c: Company) {
  const ctx = await worldCtx(c.worldId);
  return Math.round(demandBoostFactor(c.demandBoostBp, c.demandBoostStartDay, c.demandBoostDays, c.investorDemandBp, ctx.gameDay) * 1000) / 1000;
}

async function companyDto(c: Company): Promise<CompanyDto> {
  const industry = await prisma.industry.findUniqueOrThrow({ where: { id: c.industryId } });
  const ci = await city(c.headquartersCityId);
  const state = await prisma.worldCityState.findUnique({ where: { worldId_cityId: { worldId: c.worldId, cityId: ci.id } } });
  const competitors = await prisma.company.count({ where: { worldId: c.worldId, status: 'ACTIVE', industryId: c.industryId, headquartersCityId: ci.id, id: { not: c.id } } });
  return {
    id: c.id,
    name: c.name,
    legalForm: c.legalForm,
    status: c.status,
    industryId: c.industryId,
    industryName: industry.name,
    cityId: ci.id,
    cityName: ci.name,
    foundedGameDay: c.foundedGameDay,
    operatingSinceDay: c.operatingSinceDay,
    bankBalanceCents: n(c.bankBalanceCents),
    shareCapitalCents: n(c.shareCapitalCents),
    priceCents: n(c.priceCents),
    marketingMonthlyCents: n(c.marketingMonthlyCents),
    reputation: c.reputation,
    kleinunternehmer: c.kleinunternehmer,
    vatPeriod: c.vatPeriod,
    taxNumber: c.taxNumber,
    registerNumber: c.registerNumber,
    autoDebit: c.autoDebit,
    prepayIncomeQuarterCents: n(c.prepayIncomeQuarterCents),
    prepayTradeQuarterCents: n(c.prepayTradeQuarterCents),
    lossCarryForwardCents: n(c.lossCarryForwardCents),
    demandBoostFactor: await currentBoost(c),
    demandBoostUntilDay: c.demandBoostStartDay != null && c.demandBoostBp > 0 ? c.demandBoostStartDay + c.demandBoostDays - 1 : null,
    premises: {
      kind: c.premisesKind,
      label: PREMISES_KINDS[c.premisesKind as PremisesKind]?.label ?? c.premisesKind,
      name: c.premisesName,
      sqm: c.premisesSqm,
      rentCents: n(c.premisesRentCents),
      withVat: c.premisesVat,
      workplaces: team.workplacesOf(c),
      locationBp: c.premisesLocationBp,
      depositCents: n(c.premisesDepositCents),
    },
    capacityBonusBp: c.capacityBonusBp,
    employerNumber: c.employerNumber,
    bgRegistered: c.bgRegistered,
    staffCount: await prisma.employee.count({ where: { companyId: c.id, status: { in: ['ACTIVE', 'NOTICE'] } } }),
    market: {
      grossMarginBp: industry.grossMarginBp,
      regulation: industry.regulation,
      cityPopulation: ci.population,
      purchasingPower: ci.purchasingPower,
      demandIndex: state?.demandIndex ?? 100,
      competitors,
      tradeTaxRate: ci.tradeTaxRate,
    },
  };
}

export async function getState(worldId: string, userId: string): Promise<GameStateDto> {
  const m = await member(worldId, userId);
  const ctx = await worldCtx(worldId);
  const [savings, company, unreadLetters, openTasks, liabilities] = await Promise.all([
    prisma.founderSavings.findUniqueOrThrow({ where: { memberId: m.id } }),
    ownCompany(m.id),
    prisma.letter.count({ where: { memberId: m.id, readAt: null } }),
    prisma.authorityCase.count({ where: { memberId: m.id, status: { in: ['WAITING_PLAYER', 'OVERDUE'] } } }),
    prisma.taxLiability.findMany({ where: { memberId: m.id, status: 'OPEN' }, select: { amountCents: true, paidCents: true, dueGameDay: true } }),
  ]);
  const openFilings = await prisma.taxFiling.count({ where: { memberId: m.id, status: 'OPEN', dueGameDay: { lte: ctx.gameDay + 14 } } });
  const [openDealRequests, activeOrders, lastPitch] = await Promise.all([
    prisma.customerDeal.count({ where: { memberId: m.id, status: 'OPEN', expiresGameDay: { gte: ctx.gameDay } } }),
    prisma.customerDeal.count({ where: { memberId: m.id, status: 'ACTIVE' } }),
    company ? prisma.tvPitch.findFirst({ where: { companyId: company.id }, orderBy: { createdAt: 'desc' } }) : null,
  ]);
  const [newApplicants, projectActions, site] = company
    ? await Promise.all([
        prisma.applicant.count({ where: { companyId: company.id, status: { in: ['NEW', 'OFFERED'] } } }),
        prisma.constructionProject.count({ where: { companyId: company.id, OR: [{ status: 'ACCEPTANCE' }, { status: 'QUOTING', quotes: { some: { status: 'RECEIVED' } } }] } }),
        prisma.website.findUnique({ where: { companyId: company.id }, select: { published: true } }),
      ])
    : [0, 0, null];
  const inv = company ? await prisma.inventory.findUnique({ where: { companyId: company.id } }) : null;
  const overdueInvoices = company ? await prisma.purchaseOrder.count({ where: { companyId: company.id, status: 'DELIVERED', dueGameDay: { lt: ctx.gameDay } } }) : 0;
  const stockAlert: 'EMPTY' | 'LOW' | null = !inv ? null : inv.stockUnits <= 0 ? 'EMPTY' : inv.stockUnits <= inv.reorderPoint ? 'LOW' : null;
  const fin = company ? await financeLib.financeAlerts(prisma as unknown as Tx, company) : { count: 0, insolvencyStatus: null };
  const openEvents = company ? await prisma.businessEvent.count({ where: { companyId: company.id, status: 'OPEN' } }) : 0;
  const pitchAction = !!lastPitch && (lastPitch.status === 'IN_SHOW' || (lastPitch.status === 'INVITED' && lastPitch.recordingGameDay != null && ctx.gameDay >= lastPitch.recordingGameDay));
  return {
    gameDay: ctx.gameDay,
    gameStartDate: ctx.gameStartDate,
    memberId: m.id,
    privateBalanceCents: n(savings.balanceCents),
    monthlyLivingCostCents: n(savings.monthlyLivingCostCents),
    healthInsuranceBaseCents: n(savings.healthInsuranceBaseCents),
    company: company ? await companyDto(company) : null,
    unreadLetters,
    openTasks: openTasks + openFilings,
    openCases: openTasks,
    openFilings,
    openLiabilitiesCents: liabilities.reduce((a, l) => a + n(l.amountCents) - n(l.paidCents), 0),
    overdueLiabilities: liabilities.filter((l) => l.dueGameDay < ctx.gameDay).length,
    openDealRequests,
    activeOrders,
    pitchAction,
    newApplicants,
    projectActions,
    websitePublished: !!site?.published,
    stocked: !!inv,
    stockAlert,
    overdueSupplierInvoices: overdueInvoices,
    financeAlerts: fin.count,
    illiquid: company?.illiquidSinceDay != null,
    insolvencyStatus: fin.insolvencyStatus,
    openEvents,
  };
}

let catalogCache: CatalogDto | null = null;
export async function getCatalog(): Promise<CatalogDto> {
  if (catalogCache) return catalogCache;
  const industries = await prisma.industry.findMany({ orderBy: { name: 'asc' } });
  const regionName = new Map(REGIONS.map((r) => [r.id, r.name]));
  const cityRows = await prisma.city.findMany({ orderBy: { population: 'desc' } });
  catalogCache = {
    industries: industries
      .filter((i) => INDUSTRIES.some((d) => d.id === i.id))
      .map((i) => ({ id: i.id, name: i.name, category: i.category, description: i.description, grossMarginBp: i.grossMarginBp, regulation: i.regulation })),
    cities: cityRows.map((c) => ({ id: c.id, name: c.name, region: regionName.get(c.regionId) ?? c.regionId, population: c.population, purchasingPower: c.purchasingPower, tradeTaxRate: c.tradeTaxRate, tradeRegFeeCents: c.tradeRegFeeCents })),
    legalForms: LEGAL_FORM_COSTS,
  };
  void cities;
  return catalogCache;
}

export async function found(worldId: string, userId: string, input: FoundCompanyInput) {
  const m = await member(worldId, userId);
  const company = await act(worldId, (tx, ctx) => foundCompany(tx, ctx, { id: m.id, userId }, input));
  return companyDto(company);
}

export async function updateCompany(worldId: string, userId: string, input: { priceCents?: number; marketingMonthlyCents?: number; autoDebit?: boolean }) {
  const m = await member(worldId, userId);
  const c = await ownCompany(m.id);
  if (!c) throw notFound('Du hast noch kein Unternehmen.');
  if (input.priceCents !== undefined && input.priceCents < 100) throw badRequest('Der Preis muss mindestens 1,00 € betragen.');
  const updated = await prisma.company.update({
    where: { id: c.id },
    data: {
      ...(input.priceCents !== undefined && { priceCents: BigInt(input.priceCents) }),
      ...(input.marketingMonthlyCents !== undefined && { marketingMonthlyCents: BigInt(input.marketingMonthlyCents) }),
      ...(input.autoDebit !== undefined && { autoDebit: input.autoDebit }),
    },
  });
  return companyDto(updated);
}

export async function bank(worldId: string, userId: string, account: 'BUSINESS' | 'PRIVATE'): Promise<BankTxDto[]> {
  const m = await member(worldId, userId);
  const rows = await prisma.bankTransaction.findMany({ where: { memberId: m.id, account }, orderBy: [{ gameDay: 'desc' }, { id: 'desc' }], take: 300 });
  return rows.map((r) => ({ id: r.id, gameDay: r.gameDay, amountCents: n(r.amountCents), balanceAfterCents: n(r.balanceAfterCents), counterparty: r.counterparty, purpose: r.purpose, category: r.category }));
}

export async function transfer(worldId: string, userId: string, direction: 'EINLAGE' | 'ENTNAHME', amount: number) {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await ownCompany(m.id, tx);
    if (!c) throw notFound('Du hast noch kein Unternehmen.');
    const base = { worldId, memberId: m.id, gameDay: ctx.gameDay };
    const corp = c.legalForm === 'UG' || c.legalForm === 'GMBH';
    if (direction === 'EINLAGE') {
      const ok = await tryDebitPrivate(tx, { ...base, amountCents: -amount, counterparty: c.name, purpose: corp ? 'Einzahlung in die Kapitalrücklage' : 'Privateinlage', category: 'EINLAGE' });
      if (!ok) throw badRequest('Dein Privatkonto ist nicht ausreichend gedeckt.');
      await moveBusiness(tx, c.id, { ...base, amountCents: amount, counterparty: 'Gesellschafter/Inhaber', purpose: corp ? 'Einzahlung Kapitalrücklage (§ 272 Abs. 2 Nr. 4 HGB)' : 'Privateinlage', category: 'EINLAGE' });
      return `${eur(amount)} wurden auf das Geschäftskonto eingezahlt.`;
    }
    if (corp) throw badRequest('Aus einer UG/GmbH kann nicht einfach Geld entnommen werden. Möglich sind Geschäftsführergehalt oder Gewinnausschüttung nach Jahresabschluss (folgt in einer späteren Version).');
    const ok = await tryDebitBusiness(tx, c.id, { ...base, amountCents: -amount, counterparty: 'Inhaber', purpose: 'Privatentnahme', category: 'ENTNAHME' });
    if (!ok) throw badRequest('Das Geschäftskonto ist nicht ausreichend gedeckt.');
    await movePrivate(tx, { ...base, amountCents: amount, counterparty: c.name, purpose: 'Privatentnahme aus dem Unternehmen', category: 'ENTNAHME' });
    return `${eur(amount)} wurden auf dein Privatkonto überwiesen.`;
  });
}

export async function letters(worldId: string, userId: string): Promise<LetterDto[]> {
  const m = await member(worldId, userId);
  const rows = await prisma.letter.findMany({ where: { memberId: m.id }, orderBy: [{ gameDay: 'desc' }, { createdAt: 'desc' }], take: 200 });
  return rows.map((l) => ({ id: l.id, sender: l.sender, authority: l.authority, kind: l.kind, subject: l.subject, body: l.body, gameDay: l.gameDay, read: !!l.readAt }));
}

export async function markRead(worldId: string, userId: string, letterId?: string) {
  const m = await member(worldId, userId);
  await prisma.letter.updateMany({ where: { memberId: m.id, readAt: null, ...(letterId && { id: letterId }) }, data: { readAt: new Date() } });
}

export async function listCases(worldId: string, userId: string): Promise<CaseDto[]> {
  const m = await member(worldId, userId);
  const rows = await prisma.authorityCase.findMany({ where: { memberId: m.id }, orderBy: { createdGameDay: 'desc' }, take: 100 });
  return rows.map((k) => ({ id: k.id, authority: k.authority, kind: k.kind, title: k.title, status: k.status, createdGameDay: k.createdGameDay, dueGameDay: k.dueGameDay, resolveGameDay: k.status === 'PROCESSING' ? k.resolveGameDay : null, completedGameDay: k.completedGameDay }));
}

export async function submitCaseFor(worldId: string, userId: string, caseId: string, payload: { expectedRevenueCents?: number; expectedProfitCents?: number; kleinunternehmer?: boolean }) {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const k = await tx.authorityCase.findFirst({ where: { id: caseId, memberId: m.id } });
    if (!k) throw notFound('Vorgang nicht gefunden.');
    return submitCase(tx, ctx, k, payload);
  });
}

function filingDto(f: { id: string; taxType: FilingDto['taxType']; year: number; period: number; label: string; dueGameDay: number; filedGameDay: number | null; assessGameDay: number | null; status: FilingDto['status']; taxCents: bigint; figures: unknown }): FilingDto {
  const figures = f.figures ? Object.fromEntries(Object.entries(f.figures as Record<string, number>).filter(([k]) => !k.startsWith('_'))) : null;
  return { id: f.id, taxType: f.taxType, year: f.year, period: f.period, label: f.label, dueGameDay: f.dueGameDay, filedGameDay: f.filedGameDay, assessGameDay: f.status === 'FILED' ? f.assessGameDay : null, status: f.status, taxCents: n(f.taxCents), figures };
}

export async function taxOverview(worldId: string, userId: string) {
  const m = await member(worldId, userId);
  const [filings, liabilities] = await Promise.all([
    prisma.taxFiling.findMany({ where: { memberId: m.id }, orderBy: [{ dueGameDay: 'desc' }], take: 120 }),
    prisma.taxLiability.findMany({ where: { memberId: m.id }, orderBy: [{ status: 'asc' }, { dueGameDay: 'desc' }], take: 200 }),
  ]);
  return {
    filings: filings.map(filingDto),
    liabilities: liabilities.map(
      (l): LiabilityDto => ({ id: l.id, label: l.label, kind: l.kind, authority: l.authority, payer: l.payer, amountCents: n(l.amountCents), paidCents: n(l.paidCents), dueGameDay: l.dueGameDay, status: l.status, dunningLevel: l.dunningLevel, paidGameDay: l.paidGameDay }),
    ),
  };
}

export async function previewFiling(worldId: string, userId: string, filingId: string) {
  const m = await member(worldId, userId);
  const f = await prisma.taxFiling.findFirst({ where: { id: filingId, memberId: m.id } });
  if (!f) throw notFound('Erklärung nicht gefunden.');
  const ctx = await worldCtx(worldId);
  if (ctx.gameDay <= f.periodEndDay) throw badRequest('Der Zeitraum ist noch nicht abgeschlossen.');
  const c = await prisma.company.findUniqueOrThrow({ where: { id: f.companyId } });
  return prisma.$transaction((tx) => computeFiling(tx, c, f));
}

export async function submitFilingFor(worldId: string, userId: string, filingId: string) {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const f = await tx.taxFiling.findFirst({ where: { id: filingId, memberId: m.id } });
    if (!f) throw notFound('Erklärung nicht gefunden.');
    if (f.status === 'FILED' || f.status === 'ASSESSED') throw conflict('Diese Erklärung wurde bereits übermittelt.');
    if (ctx.gameDay <= f.periodEndDay) throw badRequest('Der Zeitraum ist noch nicht abgeschlossen.');
    return submitFiling(tx, ctx, f);
  });
}

export async function payLiabilityFor(worldId: string, userId: string, liabilityId: string) {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const l = await tx.taxLiability.findFirst({ where: { id: liabilityId, memberId: m.id } });
    if (!l) throw notFound('Forderung nicht gefunden.');
    if (l.status !== 'OPEN') throw conflict('Diese Forderung ist bereits beglichen.');
    const paid = await payLiability(tx, ctx, l, { partialAllowed: false, purposePrefix: 'Überweisung ' });
    if (paid === 0) throw badRequest(l.payer === 'PRIVATE' ? 'Dein Privatkonto ist nicht ausreichend gedeckt.' : 'Das Geschäftskonto ist nicht ausreichend gedeckt.');
    return `${eur(paid)} überwiesen.`;
  });
}

export async function monthStats(worldId: string, userId: string): Promise<MonthStatDto[]> {
  const m = await member(worldId, userId);
  const c = await ownCompany(m.id);
  if (!c) return [];
  const rows = await prisma.companyMonthStat.findMany({ where: { companyId: c.id }, orderBy: [{ year: 'asc' }, { month: 'asc' }] });
  return rows.map((r) => ({
    year: r.year,
    month: r.month,
    revenueNetCents: n(r.revenueNetCents),
    vatOutCents: n(r.vatOutCents),
    cogsNetCents: n(r.cogsNetCents),
    vatInCents: n(r.vatInCents),
    opexNetCents: n(r.opexNetCents),
    nonDeductibleCents: n(r.nonDeductibleCents),
    units: r.units,
    demandUnits: r.demandUnits,
    lostUnits: r.lostUnits,
    endBalanceCents: n(r.endBalanceCents),
    reputation: r.reputation,
  }));
}

// ---------------- Kundenaufträge ----------------

async function requireCompany(memberId: string, tx: Tx | typeof prisma = prisma) {
  const c = await ownCompany(memberId, tx);
  if (!c) throw notFound('Du hast noch kein Unternehmen.');
  return c;
}

export async function listDeals(worldId: string, userId: string): Promise<CustomerDealDto[]> {
  const m = await member(worldId, userId);
  const c = await requireCompany(m.id);
  const ctx = await worldCtx(worldId);
  const industry = await prisma.industry.findUniqueOrThrow({ where: { id: c.industryId }, select: { grossMarginBp: true } });
  const [current, closed] = await Promise.all([
    prisma.customerDeal.findMany({ where: { companyId: c.id, status: { in: ['OPEN', 'ACTIVE', 'INVOICED'] } }, orderBy: { createdGameDay: 'desc' } }),
    prisma.customerDeal.findMany({ where: { companyId: c.id, status: { in: ['DECLINED', 'LOST', 'EXPIRED', 'PAID', 'DEFAULTED'] } }, orderBy: { updatedAt: 'desc' }, take: 25 }),
  ]);
  return [...current, ...closed].map((d) => deals.dealDto(d, c, industry.grossMarginBp, ctx.gameDay));
}

export async function dealOffer(worldId: string, userId: string, dealId: string, offer: PlayerOffer) {
  const m = await member(worldId, userId);
  return act(worldId, (tx, ctx) => deals.negotiateDeal(tx, ctx, m.id, dealId, offer));
}
export async function dealAccept(worldId: string, userId: string, dealId: string, deliveryDays?: number) {
  const m = await member(worldId, userId);
  return act(worldId, (tx, ctx) => deals.acceptDeal(tx, ctx, m.id, dealId, deliveryDays));
}
export async function dealDecline(worldId: string, userId: string, dealId: string) {
  const m = await member(worldId, userId);
  return act(worldId, (tx, ctx) => deals.declineDeal(tx, ctx, m.id, dealId));
}
export async function dealCreditCheck(worldId: string, userId: string, dealId: string) {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => deals.creditCheck(tx, ctx, m.id, dealId, await requireCompany(m.id, tx)));
}

// ---------------- TV-Pitch ----------------

export async function getPitch(worldId: string, userId: string): Promise<TvPitchDto> {
  const m = await member(worldId, userId);
  const c = await requireCompany(m.id);
  const ctx = await worldCtx(worldId);
  return prisma.$transaction(async (tx) => {
    const p = await pitch.currentPitch(tx, c.id);
    const metrics = c.status === 'ACTIVE' ? await pitch.pitchMetrics(tx, ctx, c) : null;
    const held = await tx.shareholding.aggregate({ where: { companyId: c.id, holderType: 'INVESTOR' }, _sum: { shares: true } });
    return pitch.pitchDto(p, c, ctx.gameDay, metrics, held._sum.shares ?? 0);
  });
}

type PitchAction =
  | { type: 'apply' }
  | { type: 'prepare'; askCents: number; askStakeBp: number }
  | { type: 'start' }
  | { type: 'answer'; questionId: string; optionId: string }
  | { type: 'counter'; investorKey: string; askCents: number; askStakeBp: number }
  | { type: 'accept'; investorKey: string }
  | { type: 'leave' };

export async function pitchAction(worldId: string, userId: string, a: PitchAction): Promise<string | undefined> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await requireCompany(m.id, tx);
    switch (a.type) {
      case 'apply':
        return pitch.applyForShow(tx, ctx, m.id, c);
      case 'prepare':
        return pitch.preparePitch(tx, ctx, c, a.askCents, a.askStakeBp);
      case 'start':
        await pitch.startShow(tx, ctx, c);
        return undefined;
      case 'answer':
        await pitch.answerQuestion(tx, c, a.questionId, a.optionId);
        return undefined;
      case 'counter':
        return pitch.counterOffer(tx, c, a.investorKey, a.askCents, a.askStakeBp);
      case 'accept':
        await pitch.acceptInvestor(tx, ctx, m.id, c, a.investorKey);
        return undefined;
      case 'leave':
        await pitch.leaveShow(tx, c);
        return undefined;
    }
  });
}

// ---------------------------------------------------------------- Personal
const asTx = prisma as unknown as Tx;

export async function getTeam(worldId: string, userId: string): Promise<TeamDto> {
  const m = await member(worldId, userId);
  const c = await requireCompany(m.id);
  return team.teamDto(asTx, await worldCtx(worldId), c);
}

type TeamAction =
  | { type: 'post'; role: EmployeeRole; contract: ContractType; channel: HiringChannel; salaryCents: number; title: string }
  | { type: 'closePosting'; id: string }
  | { type: 'interview'; id: string; questions: InterviewQuestion[] }
  | { type: 'offer'; id: string; salaryCents: number; contract: ContractType }
  | { type: 'acceptCounter'; id: string }
  | { type: 'reject'; id: string }
  | { type: 'terminate'; id: string }
  | { type: 'raise'; id: string; salaryCents: number };

export async function teamAction(worldId: string, userId: string, a: TeamAction): Promise<string> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await requireCompany(m.id, tx);
    switch (a.type) {
      case 'post':
        await team.createPosting(tx, ctx, c, a);
        return `Die Stellenanzeige „${a.title}“ ist online. Bewerbungen kommen in den nächsten Tagen.`;
      case 'closePosting':
        await team.closePosting(tx, c, a.id);
        return 'Die Anzeige wurde geschlossen.';
      case 'interview':
        await team.interview(tx, ctx, c, a.id, a.questions);
        return 'Das Gespräch ist geführt – deine Einschätzung steht in der Bewerbung.';
      case 'offer':
        return (await team.offer(tx, ctx, c, a.id, a.salaryCents, a.contract)).message;
      case 'acceptCounter':
        return (await team.acceptCounter(tx, ctx, c, a.id)).message;
      case 'reject':
        await team.rejectApplicant(tx, ctx, c, a.id);
        return 'Absage versendet.';
      case 'terminate':
        return team.terminate(tx, ctx, c, a.id);
      case 'raise':
        return team.raise(tx, ctx, c, a.id, a.salaryCents);
    }
  });
}

// ---------------------------------------------------------------- Website
async function webContext(tx: Tx, c: Company, gameDay: number) {
  const t = await team.teamFor(tx, c, gameDay);
  const ci = await city(c.headquartersCityId);
  return { devBonus: t.effects.webQuality, awareness: awareness(c.industryId, n(c.marketingMonthlyCents) + t.effects.marketingEquivalentCents) * (0.5 + c.reputation / 1000), purchasingPower: ci.purchasingPower };
}

export async function getWebsite(worldId: string, userId: string): Promise<WebsiteDto> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await requireCompany(m.id, tx);
    const w = await webContext(tx, c, ctx.gameDay);
    return web.websiteDto(tx, ctx, c, w.devBonus, w.awareness, w.purchasingPower);
  });
}

type WebAction = { type: 'save'; config: WebsiteConfig; hosting: HostingPlan } | { type: 'domain'; label: string } | { type: 'publish' } | { type: 'unpublish' };

export async function websiteAction(worldId: string, userId: string, a: WebAction): Promise<string> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await requireCompany(m.id, tx);
    if (c.status !== 'ACTIVE' && c.status !== 'FOUNDED') throw conflict('Erst nach der Gründung möglich.');
    const w = await webContext(tx, c, ctx.gameDay);
    switch (a.type) {
      case 'save': {
        const saved = await web.saveWebsite(tx, ctx, c, a.config, a.hosting, w.devBonus);
        return `Gespeichert. Qualitätswert: ${saved.score}/100.`;
      }
      case 'domain':
        return `Die Domain ${await web.registerDomain(tx, ctx, c, a.label)} ist für dich registriert.`;
      case 'publish':
        return `Die Website ist online (Qualität ${await web.publishWebsite(tx, ctx, c, w.devBonus)}/100).`;
      case 'unpublish':
        await web.unpublishWebsite(tx, ctx, c);
        return 'Die Website ist offline. Hosting und Domain werden nicht mehr berechnet.';
    }
  });
}

// ---------------------------------------------------------------- Standort & Bau
export async function getBuild(worldId: string, userId: string): Promise<BuildDto> {
  const m = await member(worldId, userId);
  const c = await requireCompany(m.id);
  return build.buildDto(asTx, await worldCtx(worldId), c);
}

type BuildAction =
  | { type: 'rent'; listingId: string }
  | { type: 'leave' }
  | { type: 'create'; projectType: ProjectType; size: number; standard: 0 | 1 | 2; contractors: number }
  | { type: 'discount'; quoteId: string; bp: number }
  | { type: 'award'; quoteId: string }
  | { type: 'cancel'; projectId: string }
  | { type: 'accept'; projectId: string }
  | { type: 'minderung'; projectId: string }
  | { type: 'fix'; projectId: string };

export async function buildAction(worldId: string, userId: string, a: BuildAction): Promise<string> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await requireCompany(m.id, tx);
    if (c.status !== 'ACTIVE' && c.status !== 'FOUNDED') throw conflict('Erst nach der Gründung möglich.');
    switch (a.type) {
      case 'rent':
        return build.rentPremises(tx, ctx, c, a.listingId);
      case 'leave':
        return build.leavePremises(tx, ctx, c);
      case 'create': {
        await build.createProject(tx, ctx, c, { type: a.projectType, size: a.size, standard: a.standard, contractors: a.contractors });
        return `Anfragen an ${a.contractors} Betriebe verschickt. Die Angebote kommen in den nächsten Tagen per Post.`;
      }
      case 'discount':
        return (await build.requestDiscount(tx, ctx, c, a.quoteId, a.bp)).message;
      case 'award':
        return build.awardQuote(tx, ctx, c, a.quoteId);
      case 'cancel':
        await build.cancelProject(tx, ctx, c, a.projectId);
        return 'Die Ausschreibung wurde zurückgezogen.';
      case 'accept':
        return build.acceptProject(tx, ctx, c, a.projectId, 'ACCEPT');
      case 'minderung':
        return build.acceptProject(tx, ctx, c, a.projectId, 'MINDERUNG');
      case 'fix':
        return build.demandFix(tx, ctx, c, a.projectId);
    }
  });
}

// ---------------------------------------------------------------- Einkauf & Lager
export async function getInventory(worldId: string, userId: string): Promise<InventoryDto> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await requireCompany(m.id, tx);
    const t = await team.teamFor(tx, c, ctx.gameDay);
    return stock.inventoryDto(tx, ctx, c, t.effects.capacityFactor * (1 + c.capacityBonusBp / 10000));
  });
}

type StockAction =
  | { type: 'order'; supplierKey: string; units: number }
  | { type: 'cancel'; id: string }
  | { type: 'pay'; id: string }
  | { type: 'settings'; autoReorder: boolean; reorderPoint: number; reorderQty: number; supplierKey: string };

export async function inventoryAction(worldId: string, userId: string, a: StockAction): Promise<string> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await requireCompany(m.id, tx);
    if (c.status !== 'ACTIVE' && c.status !== 'FOUNDED') throw conflict('Erst nach der Gründung möglich.');
    switch (a.type) {
      case 'order':
        return (await stock.placeOrder(tx, ctx, c, a.supplierKey, a.units)).message;
      case 'cancel':
        return stock.cancelOrder(tx, ctx, c, a.id);
      case 'pay':
        return stock.payInvoice(tx, ctx, c, a.id);
      case 'settings':
        return stock.updateSettings(tx, ctx, c, a);
    }
  });
}

// ---------------- Finanzierung ----------------
export async function getFinance(worldId: string, userId: string): Promise<FinanceDto> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => financeLib.financeDto(tx, ctx, await requireCompany(m.id, tx)));
}

type FinanceAction =
  | ({ type: 'loanApply' } & LoanApplyInput)
  | { type: 'loanInterview'; id: string; answers: Record<string, string> }
  | { type: 'loanAccept'; id: string }
  | { type: 'loanWithdraw'; id: string }
  | { type: 'loanPay'; id: string; amountCents: number }
  | ({ type: 'grantApply' } & GrantApplyInput)
  | { type: 'grantImplement'; id: string }
  | { type: 'grantProof'; id: string }
  | { type: 'insolvencyFile' }
  | { type: 'insolvencyPlan'; contributionCents: number }
  | { type: 'insolvencyLiquidate' };

export async function financeAction(worldId: string, userId: string, a: FinanceAction): Promise<string> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await requireCompany(m.id, tx);
    switch (a.type) {
      case 'loanApply':
        return (await financeLib.applyLoan(tx, ctx, c, a)).message;
      case 'loanInterview':
        return financeLib.loanInterview(tx, ctx, c, a.id, a.answers);
      case 'loanAccept':
        return financeLib.acceptLoan(tx, ctx, c, a.id);
      case 'loanWithdraw':
        return financeLib.withdrawLoan(tx, ctx, c, a.id);
      case 'loanPay':
        return financeLib.payLoan(tx, ctx, c, a.id, a.amountCents);
      case 'grantApply':
        return (await financeLib.applyGrant(tx, ctx, c, a)).message;
      case 'grantImplement':
        return financeLib.implementGrant(tx, ctx, c, a.id);
      case 'grantProof':
        return financeLib.submitGrantProof(tx, ctx, c, a.id);
      case 'insolvencyFile':
        return (await financeLib.fileInsolvency(tx, ctx, c)).message;
      case 'insolvencyPlan':
        return financeLib.submitInsolvencyPlan(tx, ctx, c, a.contributionCents);
      case 'insolvencyLiquidate':
        return financeLib.consentLiquidation(tx, ctx, c);
    }
  });
}

// ---------------- Risiken, Versicherungen, Steuerberater ----------------
export async function getRisk(worldId: string, userId: string): Promise<RiskDto> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => riskLib.riskDto(tx, ctx, await requireCompany(m.id, tx)));
}

type RiskAction =
  | { type: 'decide'; id: string; option: string }
  | { type: 'insure'; kind: InsuranceKind; deductibleCents: number; sumInsuredCents?: number }
  | { type: 'cancelInsurance'; id: string }
  | { type: 'hireAdvisor'; advisorKey: string; package: AdvisorPackage }
  | { type: 'endAdvisor' };

export async function riskAction(worldId: string, userId: string, a: RiskAction): Promise<string> {
  const m = await member(worldId, userId);
  return act(worldId, async (tx, ctx) => {
    const c = await requireCompany(m.id, tx);
    switch (a.type) {
      case 'decide':
        return riskLib.decideEvent(tx, ctx, c, a.id, a.option);
      case 'insure':
        return riskLib.takeInsurance(tx, ctx, c, a);
      case 'cancelInsurance':
        return riskLib.cancelInsurance(tx, ctx, c, a.id);
      case 'hireAdvisor':
        return riskLib.hireAdvisor(tx, ctx, c, a.advisorKey, a.package);
      case 'endAdvisor':
        return riskLib.endAdvisor(tx, ctx, c);
    }
  });
}
