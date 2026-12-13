/**
 * Finanzamt: Voranmeldungen, Jahreserklärungen, Bescheide, Vorauszahlungen,
 * Säumniszuschläge, Mahnwesen und Vollstreckung.
 */
import {
  MONTH_NAMES,
  corporateTax,
  dueDay,
  lateSurchargePerMonth,
  monthBounds,
  soleProprietorIncomeTax,
  tradeTax,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import { companiesInInsolvency } from './insolvencyGuard.js';
import type { Company, TaxFiling, TaxLiability, TaxType } from '../../generated/prisma/client.js';
import { addStat, city, eur, fmtDay, gameDate, moveBusiness, movePrivate, n, processingDays, sendLetter, tryDebitBusiness, tryDebitPrivate } from './core.js';

export interface WorldCtx {
  worldId: string;
  gameStartDate: string;
  gameDay: number;
}

const TAX_LABEL: Record<TaxType, string> = {
  UST_VA: 'Umsatzsteuer-Voranmeldung',
  UST_JAHR: 'Umsatzsteuererklärung',
  EST: 'Einkommensteuererklärung',
  KST: 'Körperschaftsteuererklärung',
  GEWST: 'Gewerbesteuererklärung',
  LOHNSTEUER: 'Lohnsteuer-Anmeldung',
};

export const isCorporation = (c: Pick<Company, 'legalForm'>) => c.legalForm === 'UG' || c.legalForm === 'GMBH' || c.legalForm === 'AG';

// ---------------------------------------------------------------- Kennzahlen
function periodMonths(period: number): number[] {
  if (period >= 1 && period <= 12) return [period];
  if (period >= 21 && period <= 24) {
    const q = period - 20;
    return [q * 3 - 2, q * 3 - 1, q * 3];
  }
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
}

export function periodLabel(year: number, period: number) {
  if (period >= 1 && period <= 12) return `${MONTH_NAMES[period - 1]} ${year}`;
  if (period >= 21 && period <= 24) return `${period - 20}. Quartal ${year}`;
  return `Jahr ${year}`;
}

export async function sumStats(tx: Tx, companyId: string, year: number, months: number[]) {
  const rows = await tx.companyMonthStat.findMany({ where: { companyId, year, month: { in: months } } });
  const s = { revenueNet: 0, vatOut: 0, cogsNet: 0, vatIn: 0, opexNet: 0, nonDeductible: 0, units: 0 };
  for (const r of rows) {
    s.revenueNet += n(r.revenueNetCents);
    s.vatOut += n(r.vatOutCents);
    s.cogsNet += n(r.cogsNetCents);
    s.vatIn += n(r.vatInCents);
    s.opexNet += n(r.opexNetCents);
    s.nonDeductible += n(r.nonDeductibleCents);
    s.units += r.units;
  }
  return { ...s, profit: s.revenueNet - s.cogsNet - s.opexNet };
}

/** Berechnet die Werte einer Erklärung aus den Buchhaltungsdaten (wie ELSTER-Formular). */
export async function computeFiling(tx: Tx, company: Company, f: Pick<TaxFiling, 'taxType' | 'year' | 'period'>) {
  const st = await sumStats(tx, company.id, f.year, periodMonths(f.period));
  const c = await city(company.headquartersCityId);
  switch (f.taxType) {
    case 'UST_VA': {
      const tax = st.vatOut - st.vatIn;
      return { taxCents: tax, figures: { 'Kz. 81/86 – Umsätze netto': st.revenueNet, 'Umsatzsteuer': st.vatOut, 'Kz. 66 – Vorsteuer': st.vatIn, 'Kz. 83 – Vorauszahlung/Überschuss': tax } };
    }
    case 'UST_JAHR': {
      const annual = st.vatOut - st.vatIn;
      const vas = await tx.taxFiling.findMany({ where: { companyId: company.id, taxType: 'UST_VA', year: f.year, status: { not: 'OPEN' } }, select: { taxCents: true } });
      const declared = vas.reduce((a, v) => a + n(v.taxCents), 0);
      return { taxCents: annual - declared, figures: { 'Umsätze netto': st.revenueNet, 'Umsatzsteuer': st.vatOut, 'Vorsteuer': st.vatIn, 'Jahressteuer': annual, 'davon bereits angemeldet': declared, 'Abschlusszahlung/Erstattung': annual - declared } };
    }
    case 'GEWST': {
      const base = Math.max(0, st.profit - n(company.tradeLossCarryForwardCents));
      const g = tradeTax(base, c.tradeTaxRate, !isCorporation(company));
      return { taxCents: g.gewst, figures: { 'Gewinn aus Gewerbebetrieb': st.profit, 'Verlustvortrag': n(company.tradeLossCarryForwardCents), 'Gewerbeertrag (gerundet)': g.ertrag, 'Steuermessbetrag (3,5 %)': g.messbetrag, [`Hebesatz ${c.name}`]: c.tradeTaxRate, 'Gewerbesteuer': g.gewst } };
    }
    case 'KST': {
      const base = Math.max(0, st.profit - n(company.lossCarryForwardCents));
      const k = corporateTax(base);
      return { taxCents: k.total, figures: { 'Jahresüberschuss (steuerlich)': st.profit, 'Verlustvortrag': n(company.lossCarryForwardCents), 'zu versteuerndes Einkommen': base, 'Körperschaftsteuer (15 %)': k.kst, 'Solidaritätszuschlag (5,5 %)': k.soli, 'Festzusetzen': k.total } };
    }
    case 'EST': {
      const base = Math.max(0, st.profit - n(company.lossCarryForwardCents));
      const e = soleProprietorIncomeTax(base, c.tradeTaxRate);
      return { taxCents: e.total, figures: { 'Einkünfte aus Gewerbebetrieb (Anlage G/EÜR)': st.profit, 'Verlustvortrag': n(company.lossCarryForwardCents), 'zu versteuerndes Einkommen': base, 'Tarifliche Einkommensteuer': e.tarif, 'Ermäßigung § 35 EStG (Gewerbesteuer)': e.anrechnung, 'Einkommensteuer': e.est, 'Solidaritätszuschlag': e.soli, 'Festzusetzen': e.total } };
    }
  }
  // Lohnsteuer wird über das Lohnprogramm angemeldet, nicht als Erklärung
  throw new Error(`Keine Erklärung für ${f.taxType}`);
}

// ---------------------------------------------------------------- Forderungen
async function addLiability(
  tx: Tx,
  ctx: WorldCtx,
  company: Company,
  l: { kind: TaxLiability['kind']; taxType?: TaxType | null; label: string; amountCents: number; dueGameDay: number; payer?: 'COMPANY' | 'PRIVATE'; filingId?: string; taxYear?: number; authority?: TaxLiability['authority'] },
) {
  if (l.amountCents <= 0) return null;
  return tx.taxLiability.create({
    data: {
      worldId: ctx.worldId,
      memberId: company.ownerMemberId!,
      companyId: company.id,
      payer: l.payer ?? 'COMPANY',
      taxType: l.taxType ?? null,
      kind: l.kind,
      authority: l.authority ?? 'FINANZAMT',
      label: l.label.slice(0, 120),
      amountCents: BigInt(l.amountCents),
      dueGameDay: l.dueGameDay,
      filingId: l.filingId,
      taxYear: l.taxYear,
      createdGameDay: ctx.gameDay,
    },
  });
}
export { addLiability };

/** Gutschrift einer Erstattung. */
async function refund(tx: Tx, ctx: WorldCtx, company: Company, amount: number, purpose: string, toPrivate: boolean) {
  if (amount <= 0) return;
  const m = { worldId: ctx.worldId, memberId: company.ownerMemberId!, gameDay: ctx.gameDay, amountCents: amount, counterparty: 'Finanzamt', purpose, category: 'STEUERERSTATTUNG' };
  if (toPrivate) await movePrivate(tx, m);
  else await moveBusiness(tx, company.id, m);
}

/** Wirkung einer Zahlung auf die Gewinnermittlung. */
function statEffect(l: Pick<TaxLiability, 'kind' | 'taxType' | 'payer'>): 'none' | 'opex' | 'nonDeductible' {
  if (l.payer === 'PRIVATE') return 'none';
  if ((l.kind === 'TAX' || l.kind === 'PREPAYMENT') && (l.taxType === 'UST_VA' || l.taxType === 'UST_JAHR')) return 'none';
  if (l.kind === 'FEE') return 'opex';
  return 'nonDeductible';
}

/** Zahlt (einen Teil) einer Forderung. Gibt den gezahlten Betrag zurück (0 = nicht gedeckt). */
export async function payLiability(tx: Tx, ctx: WorldCtx, l: TaxLiability, opts: { partialAllowed: boolean; purposePrefix?: string }): Promise<number> {
  const open = n(l.amountCents) - n(l.paidCents);
  if (open <= 0 || l.status !== 'OPEN') return 0;
  let amount = open;
  if (opts.partialAllowed) {
    const bal = l.payer === 'PRIVATE' ? n((await tx.founderSavings.findUnique({ where: { memberId: l.memberId } }))?.balanceCents) : n((await tx.company.findUniqueOrThrow({ where: { id: l.companyId } })).bankBalanceCents);
    amount = Math.min(open, Math.max(0, bal));
    if (amount <= 0) return 0;
  }
  const m = { worldId: ctx.worldId, memberId: l.memberId, gameDay: ctx.gameDay, amountCents: -amount, counterparty: l.authority === 'FINANZAMT' ? 'Finanzamt' : l.label.split(' – ')[0], purpose: `${opts.purposePrefix ?? ''}${l.label}`, category: 'STEUERN_ABGABEN' };
  const ok = l.payer === 'PRIVATE' ? await tryDebitPrivate(tx, m) : await tryDebitBusiness(tx, l.companyId, m);
  if (!ok) return 0;
  const paid = n(l.paidCents) + amount;
  await tx.taxLiability.update({ where: { id: l.id }, data: { paidCents: BigInt(paid), status: paid >= n(l.amountCents) ? 'PAID' : 'OPEN', paidGameDay: paid >= n(l.amountCents) ? ctx.gameDay : null } });
  const eff = statEffect(l);
  if (eff !== 'none') {
    const { year, month } = gameDate(ctx.gameStartDate, ctx.gameDay);
    await addStat(tx, l.companyId, year, month, eff === 'opex' ? { opexNetCents: amount } : { nonDeductibleCents: amount });
  }
  return amount;
}

// ---------------------------------------------------------------- Voranmeldungen
/** Legt fällige Umsatzsteuer-Voranmeldungen für alle abgeschlossenen Zeiträume an (idempotent). */
export async function ensureVatFilings(tx: Tx, ctx: WorldCtx, company: Company) {
  if (!company.taxNumber || company.vatPeriod === 'NONE' || company.vatPeriod === 'YEARLY' || company.operatingSinceDay == null) return 0;
  const start = gameDate(ctx.gameStartDate, company.operatingSinceDay);
  const now = gameDate(ctx.gameStartDate, ctx.gameDay);
  let created = 0;
  let y = start.year;
  let m = start.month;
  while (y < now.year || (y === now.year && m < now.month)) {
    const isQuarterEnd = m % 3 === 0;
    if (company.vatPeriod === 'MONTHLY' || isQuarterEnd) {
      const period = company.vatPeriod === 'MONTHLY' ? m : 20 + m / 3;
      const exists = await tx.taxFiling.findUnique({ where: { companyId_taxType_year_period: { companyId: company.id, taxType: 'UST_VA', year: y, period } } });
      if (!exists) {
        const firstMonth = company.vatPeriod === 'MONTHLY' ? m : m - 2;
        const ny = m === 12 ? y + 1 : y;
        const nm = m === 12 ? 1 : m + 1;
        const legalDue = dueDay(ctx.gameStartDate, ny, nm, 10);
        await tx.taxFiling.create({
          data: {
            worldId: ctx.worldId,
            memberId: company.ownerMemberId!,
            companyId: company.id,
            taxType: 'UST_VA',
            year: y,
            period,
            label: `USt-Voranmeldung ${periodLabel(y, period)}`,
            periodStartDay: monthBounds(ctx.gameStartDate, y, firstMonth).first,
            periodEndDay: monthBounds(ctx.gameStartDate, y, m).last,
            // Nach Erteilung der Steuernummer bleiben mindestens 10 Tage für Nachmeldungen
            dueGameDay: Math.max(legalDue, ctx.gameDay + 10),
          },
        });
        created++;
      }
    }
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return created;
}

/** Jahreserklärungen für das abgelaufene Jahr anlegen (Abgabefrist 31.07. des Folgejahres). */
export async function createAnnualFilings(tx: Tx, ctx: WorldCtx, company: Company, year: number) {
  if (company.operatingSinceDay == null) return;
  const types: TaxType[] = ['GEWST', isCorporation(company) ? 'KST' : 'EST'];
  if (!company.kleinunternehmer || company.vatPeriod !== 'NONE') types.unshift('UST_JAHR');
  const { first } = monthBounds(ctx.gameStartDate, year, 1);
  const { last } = monthBounds(ctx.gameStartDate, year, 12);
  for (const t of types) {
    await tx.taxFiling.upsert({
      where: { companyId_taxType_year_period: { companyId: company.id, taxType: t, year, period: 0 } },
      create: { worldId: ctx.worldId, memberId: company.ownerMemberId!, companyId: company.id, taxType: t, year, period: 0, label: `${TAX_LABEL[t]} ${year}`, periodStartDay: first, periodEndDay: last, dueGameDay: dueDay(ctx.gameStartDate, year + 1, 7, 31) },
      update: {},
    });
  }
  await sendLetter(tx, {
    worldId: ctx.worldId,
    memberId: company.ownerMemberId!,
    companyId: company.id,
    authority: 'FINANZAMT',
    kind: 'AUFFORDERUNG',
    subject: `Steuererklärungen ${year} – Abgabefrist ${fmtDay(ctx.gameStartDate, dueDay(ctx.gameStartDate, year + 1, 7, 31))}`,
    body: `Sehr geehrte Damen und Herren,\n\nfür das Jahr ${year} sind folgende Erklärungen für ${company.name} elektronisch zu übermitteln:\n${types.map((t) => `• ${TAX_LABEL[t]}`).join('\n')}\n\nDie Frist endet am ${fmtDay(ctx.gameStartDate, dueDay(ctx.gameStartDate, year + 1, 7, 31))}. Bei verspäteter Abgabe kann ein Verspätungszuschlag festgesetzt werden (§ 152 AO); bei Nichtabgabe werden die Besteuerungsgrundlagen geschätzt (§ 162 AO).\n\nMit freundlichen Grüßen\nIhr Finanzamt`,
    gameDay: ctx.gameDay,
  });
}

// ---------------------------------------------------------------- Abgabe & Bescheide
/** Übermittlung einer Erklärung durch den Spieler (auch als Einspruch gegen eine Schätzung). */
export async function submitFiling(tx: Tx, ctx: WorldCtx, filing: TaxFiling) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: filing.companyId } });
  const res = await computeFiling(tx, company, filing);
  const wasEstimated = filing.status === 'ESTIMATED';
  if (filing.taxType === 'UST_VA') {
    const previous = wasEstimated ? n(filing.taxCents) : 0;
    const diff = res.taxCents - previous;
    await tx.taxFiling.update({ where: { id: filing.id }, data: { status: 'FILED', filedGameDay: ctx.gameDay, taxCents: BigInt(res.taxCents), figures: res.figures } });
    if (diff > 0) {
      await addLiability(tx, ctx, company, { kind: 'TAX', taxType: 'UST_VA', label: `Umsatzsteuer ${periodLabel(filing.year, filing.period)}`, amountCents: diff, dueGameDay: Math.max(filing.dueGameDay, ctx.gameDay), filingId: filing.id, taxYear: filing.year });
    } else if (diff < 0) {
      await settleCredit(tx, ctx, company, -diff, `Erstattung USt ${periodLabel(filing.year, filing.period)}`, false, filing.id);
    }
    return { taxCents: res.taxCents, figures: res.figures };
  }
  // Jahreserklärung: Bescheid folgt nach Bearbeitung
  const assessIn = processingDays(filing.id + ctx.gameDay, 18, 45);
  await tx.taxFiling.update({ where: { id: filing.id }, data: { status: 'FILED', filedGameDay: ctx.gameDay, figures: { ...res.figures, _previousTaxCents: wasEstimated ? n(filing.taxCents) : 0 }, assessGameDay: ctx.gameDay + assessIn } });
  return { taxCents: res.taxCents, figures: res.figures, assessInDays: assessIn };
}

/**
 * Guthaben: zuerst mit offenen Forderungen desselben Zahlers verrechnen (§ 226 AO), Rest auszahlen.
 */
async function settleCredit(tx: Tx, ctx: WorldCtx, company: Company, amount: number, purpose: string, toPrivate: boolean, filingId?: string) {
  let left = amount;
  const open = await tx.taxLiability.findMany({ where: { companyId: company.id, status: 'OPEN', payer: toPrivate ? 'PRIVATE' : 'COMPANY', authority: 'FINANZAMT' }, orderBy: { dueGameDay: 'asc' } });
  for (const l of open) {
    if (left <= 0) break;
    const o = n(l.amountCents) - n(l.paidCents);
    const use = Math.min(o, left);
    const paid = n(l.paidCents) + use;
    await tx.taxLiability.update({ where: { id: l.id }, data: { paidCents: BigInt(paid), status: paid >= n(l.amountCents) ? 'PAID' : 'OPEN', paidGameDay: paid >= n(l.amountCents) ? ctx.gameDay : null } });
    left -= use;
  }
  if (left > 0) await refund(tx, ctx, company, left, purpose, toPrivate);
  void filingId;
  return amount - left;
}

async function paidPrepayments(tx: Tx, companyId: string, taxType: TaxType, year: number) {
  const rows = await tx.taxLiability.findMany({ where: { companyId, kind: 'PREPAYMENT', taxType, taxYear: year } });
  let paid = 0;
  for (const r of rows) {
    paid += n(r.paidCents);
    if (r.status === 'OPEN') await tx.taxLiability.update({ where: { id: r.id }, data: { status: 'CANCELLED', amountCents: r.paidCents } });
  }
  return paid;
}

/** Erlass des Steuerbescheids (nach Abgabe oder als Schätzung). */
export async function assessAnnual(tx: Tx, ctx: WorldCtx, filing: TaxFiling, estimated: { factor: number; lateFeeCents: number } | null) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: filing.companyId } });
  const st = await sumStats(tx, company.id, filing.year, periodMonths(0));
  const res = await computeFiling(tx, company, filing);
  let tax = res.taxCents;
  if (estimated) {
    // Schätzung: Finanzamt setzt die Besteuerungsgrundlagen mit Sicherheitszuschlag an
    tax = filing.taxType === 'UST_JAHR' ? Math.max(0, Math.ceil((res.taxCents * estimated.factor) / 10000) * 10000) : Math.ceil((Math.max(res.taxCents, 0) * estimated.factor + 50_000) / 10000) * 10000;
  }
  const previous = n((filing.figures as Record<string, number> | null)?._previousTaxCents ?? 0);
  const toPrivate = filing.taxType === 'EST';
  let credited = 0;
  let due = 0;
  if (filing.taxType === 'UST_JAHR') {
    const diff = tax - previous;
    if (diff > 0) due = diff;
    else credited = -diff;
  } else {
    const prepaid = previous > 0 ? 0 : await paidPrepayments(tx, company.id, filing.taxType === 'GEWST' ? 'GEWST' : filing.taxType, filing.year);
    const diff = tax - previous - prepaid;
    if (diff > 0) due = diff;
    else credited = -diff;
  }
  const dueDayNum = ctx.gameDay + 30;
  if (due > 0) await addLiability(tx, ctx, company, { kind: 'TAX', taxType: filing.taxType, label: `${TAX_LABEL[filing.taxType].replace('erklärung', '')} ${filing.year} – Nachzahlung`, amountCents: due, dueGameDay: dueDayNum, payer: toPrivate ? 'PRIVATE' : 'COMPANY', filingId: filing.id, taxYear: filing.year });
  if (credited > 0) await settleCredit(tx, ctx, company, credited, `Erstattung ${TAX_LABEL[filing.taxType]} ${filing.year}`, toPrivate, filing.id);
  if (estimated?.lateFeeCents) await addLiability(tx, ctx, company, { kind: 'LATE_FEE', taxType: filing.taxType, label: `Verspätungszuschlag ${TAX_LABEL[filing.taxType]} ${filing.year}`, amountCents: estimated.lateFeeCents, dueGameDay: dueDayNum, payer: toPrivate ? 'PRIVATE' : 'COMPANY', taxYear: filing.year });

  await tx.taxFiling.update({ where: { id: filing.id }, data: { status: estimated ? 'ESTIMATED' : 'ASSESSED', taxCents: BigInt(tax), figures: { ...res.figures, _previousTaxCents: previous }, assessGameDay: ctx.gameDay } });

  // Verlustvortrag und Vorauszahlungen für die Zukunft
  const data: Partial<Record<'lossCarryForwardCents' | 'tradeLossCarryForwardCents' | 'prepayIncomeQuarterCents' | 'prepayTradeQuarterCents', bigint>> = {};
  if (!estimated) {
    if (filing.taxType === 'GEWST') data.tradeLossCarryForwardCents = BigInt(Math.max(0, n(company.tradeLossCarryForwardCents) - st.profit));
    if (filing.taxType === 'EST' || filing.taxType === 'KST') data.lossCarryForwardCents = BigInt(Math.max(0, n(company.lossCarryForwardCents) - st.profit));
  }
  if (filing.taxType === 'GEWST') data.prepayTradeQuarterCents = BigInt(tax >= 20_000 ? Math.round(tax / 4 / 100) * 100 : 0);
  if (filing.taxType === 'EST' || filing.taxType === 'KST') data.prepayIncomeQuarterCents = BigInt(tax >= 40_000 ? Math.round(tax / 4 / 100) * 100 : 0);
  await tx.company.update({ where: { id: company.id }, data });
  if (filing.taxType === 'EST' && !estimated) {
    await tx.founderSavings.updateMany({ where: { memberId: company.ownerMemberId! }, data: { healthInsuranceBaseCents: BigInt(Math.max(0, Math.round(st.profit / 12))) } });
  }

  const lines = Object.entries(res.figures)
    .filter(([k]) => !k.startsWith('_'))
    .map(([k, v]) => `  ${k.padEnd(44, '.')} ${k.startsWith('Hebesatz') ? `${v} %` : eur(v as number)}`)
    .join('\n');
  await sendLetter(tx, {
    worldId: ctx.worldId,
    memberId: company.ownerMemberId!,
    companyId: company.id,
    authority: 'FINANZAMT',
    kind: 'BESCHEID',
    subject: `${estimated ? 'Schätzungsbescheid' : 'Bescheid'} ${TAX_LABEL[filing.taxType].replace('erklärung', '')} ${filing.year}`,
    body: `Bescheid für ${filing.year} über ${TAX_LABEL[filing.taxType].replace('erklärung', '')}\nSteuernummer: ${company.taxNumber ?? '–'}\n\n${
      estimated ? 'Da Sie trotz Erinnerung keine Erklärung abgegeben haben, wurden die Besteuerungsgrundlagen gemäß § 162 AO geschätzt. Sie können innerhalb eines Monats Einspruch einlegen, indem Sie die Erklärung nachreichen.\n\n' : ''
    }Berechnungsgrundlagen:\n${lines}\n\nFestgesetzt: ${eur(tax)}\n${due > 0 ? `Zu zahlen bis ${fmtDay(ctx.gameStartDate, dueDayNum)}: ${eur(due)}` : credited > 0 ? `Guthaben/Erstattung: ${eur(credited)} (wird mit offenen Beträgen verrechnet, der Rest überwiesen)` : 'Es ergibt sich keine Zahlung.'}${
      estimated?.lateFeeCents ? `\nVerspätungszuschlag (§ 152 AO): ${eur(estimated.lateFeeCents)}` : ''
    }\n\nRechtsbehelfsbelehrung: Gegen diesen Bescheid ist der Einspruch zulässig.`,
    gameDay: ctx.gameDay,
  });
}

// ---------------------------------------------------------------- tägliche Verarbeitung
export async function processTaxDay(tx: Tx, ctx: WorldCtx) {
  const d = ctx.gameDay;
  const date = gameDate(ctx.gameStartDate, d);

  // 1) Vorauszahlungen zu den gesetzlichen Terminen anlegen
  const incomeDue = [3, 6, 9, 12].includes(date.month) && date.day === 10;
  const tradeDue = [2, 5, 8, 11].includes(date.month) && date.day === 15;
  if (incomeDue || tradeDue) {
    const companies = await tx.company.findMany({ where: { worldId: ctx.worldId, status: 'ACTIVE', ...(incomeDue ? { prepayIncomeQuarterCents: { gt: 0 } } : { prepayTradeQuarterCents: { gt: 0 } }) } });
    for (const c of companies) {
      const q = Math.ceil(date.month / 3);
      if (incomeDue)
        await addLiability(tx, ctx, c, { kind: 'PREPAYMENT', taxType: isCorporation(c) ? 'KST' : 'EST', label: `${isCorporation(c) ? 'Körperschaftsteuer' : 'Einkommensteuer'}-Vorauszahlung Q${q}/${date.year}`, amountCents: n(c.prepayIncomeQuarterCents), dueGameDay: dueDay(ctx.gameStartDate, date.year, date.month, 10), payer: isCorporation(c) ? 'COMPANY' : 'PRIVATE', taxYear: date.year });
      if (tradeDue)
        await addLiability(tx, ctx, c, { kind: 'PREPAYMENT', taxType: 'GEWST', label: `Gewerbesteuer-Vorauszahlung Q${q}/${date.year}`, amountCents: n(c.prepayTradeQuarterCents), dueGameDay: dueDay(ctx.gameStartDate, date.year, date.month, 15), taxYear: date.year });
    }
  }

  // 2) Nicht abgegebene Erklärungen: Erinnerung, dann Schätzung
  const overdueFilings = await tx.taxFiling.findMany({ where: { worldId: ctx.worldId, status: 'OPEN', dueGameDay: { lt: d } }, include: { company: true } });
  for (const f of overdueFilings) {
    if (f.remindedCount === 0) {
      const newDue = d + (f.taxType === 'UST_VA' ? 14 : 30);
      await tx.taxFiling.update({ where: { id: f.id }, data: { remindedCount: 1, dueGameDay: newDue } });
      await sendLetter(tx, { worldId: ctx.worldId, memberId: f.memberId, companyId: f.companyId, authority: 'FINANZAMT', kind: 'MAHNUNG', subject: `Erinnerung: ${f.label}`, body: `Sehr geehrte Damen und Herren,\n\ndie ${f.label} für ${f.company.name} ist nicht eingegangen. Bitte holen Sie die Abgabe bis zum ${fmtDay(ctx.gameStartDate, newDue)} nach.\n\nAndernfalls werden die Besteuerungsgrundlagen geschätzt (§ 162 AO) und ein Verspätungszuschlag festgesetzt (§ 152 AO).\n\nIhr Finanzamt`, gameDay: d });
      continue;
    }
    const monthsLate = Math.max(1, Math.ceil((d - f.dueGameDay) / 30));
    if (f.taxType === 'UST_VA') {
      const res = await computeFiling(tx, f.company, f);
      const est = Math.max(0, Math.ceil((Math.max(res.taxCents, 0) * 1.25 + 20_000) / 10000) * 10000);
      const lateFee = Math.max(2500, Math.round(est * 0.01) * monthsLate);
      await tx.taxFiling.update({ where: { id: f.id }, data: { status: 'ESTIMATED', taxCents: BigInt(est), figures: { 'Geschätzte Vorauszahlung': est }, assessGameDay: d } });
      await addLiability(tx, ctx, f.company, { kind: 'TAX', taxType: 'UST_VA', label: `Umsatzsteuer ${periodLabel(f.year, f.period)} (geschätzt)`, amountCents: est, dueGameDay: d + 7, filingId: f.id, taxYear: f.year });
      await addLiability(tx, ctx, f.company, { kind: 'LATE_FEE', taxType: 'UST_VA', label: `Verspätungszuschlag USt ${periodLabel(f.year, f.period)}`, amountCents: lateFee, dueGameDay: d + 7, taxYear: f.year });
      await sendLetter(tx, { worldId: ctx.worldId, memberId: f.memberId, companyId: f.companyId, authority: 'FINANZAMT', kind: 'BESCHEID', subject: `Schätzungsbescheid Umsatzsteuer ${periodLabel(f.year, f.period)}`, body: `Da keine Voranmeldung abgegeben wurde, wird die Umsatzsteuer-Vorauszahlung gemäß § 162 AO geschätzt auf ${eur(est)}.\nZusätzlich wird ein Verspätungszuschlag von ${eur(lateFee)} festgesetzt.\nZahlbar bis ${fmtDay(ctx.gameStartDate, d + 7)}.\n\nSie können die Voranmeldung jederzeit nachreichen; die Schätzung wird dann durch die tatsächlichen Werte ersetzt.\n\nIhr Finanzamt`, gameDay: d });
    } else {
      const lateFee = Math.max(2500 * monthsLate, 0);
      await assessAnnual(tx, ctx, f, { factor: 1.3, lateFeeCents: lateFee });
    }
  }

  // 3) Bescheide für eingereichte Jahreserklärungen
  const toAssess = await tx.taxFiling.findMany({ where: { worldId: ctx.worldId, status: 'FILED', taxType: { not: 'UST_VA' }, assessGameDay: { lte: d } } });
  for (const f of toAssess) await assessAnnual(tx, ctx, f, null);

  // 4) Forderungen: Lastschrift am Fälligkeitstag, Säumniszuschläge, Mahnung, Vollstreckung
  const due = await tx.taxLiability.findMany({ where: { worldId: ctx.worldId, status: 'OPEN', dueGameDay: { lte: d } }, include: { company: true } });
  // Insolvenzverfahren: Vollstreckungsverbot (§ 21, § 89 InsO), keine Lastschriften und Mahnungen
  const frozen = due.length ? await companiesInInsolvency(tx, ctx.worldId) : new Set<string>();
  for (const l of due) {
    if (frozen.has(l.companyId) && l.payer === 'COMPANY') continue;
    const od = d - l.dueGameDay;
    if (od === 0 && l.company.autoDebit && l.authority === 'FINANZAMT') {
      const paid = await payLiability(tx, ctx, l, { partialAllowed: false, purposePrefix: 'SEPA-Lastschrift ' });
      if (paid > 0) continue;
      await sendLetter(tx, { worldId: ctx.worldId, memberId: l.memberId, companyId: l.companyId, authority: 'BANK', kind: 'WARNUNG', subject: 'Rücklastschrift mangels Deckung', body: `Die Lastschrift des Finanzamts über ${eur(n(l.amountCents) - n(l.paidCents))} (${l.label}) konnte mangels Kontodeckung nicht eingelöst werden. Bitte sorgen Sie umgehend für Deckung und überweisen Sie den Betrag selbst.\n\nFür die Rücklastschrift berechnen wir 3,00 €.`, gameDay: d });
      const fee = { worldId: ctx.worldId, memberId: l.memberId, gameDay: d, amountCents: -300, counterparty: 'Hausbank', purpose: 'Entgelt Rücklastschrift', category: 'BANKGEBUEHREN' };
      if (l.payer === 'PRIVATE') await movePrivate(tx, fee);
      else {
        await moveBusiness(tx, l.companyId, fee);
        const { year, month } = gameDate(ctx.gameStartDate, d);
        await addStat(tx, l.companyId, year, month, { opexNetCents: 300 });
      }
    }
    if (l.kind === 'SURCHARGE' || l.kind === 'FEE') continue;
    const open = n(l.amountCents) - n(l.paidCents);
    // Säumniszuschlag § 240 AO: je angefangenem Monat 1 %, 3 Tage Schonfrist bei Überweisung
    const months = od > 3 ? Math.floor((od - 1) / 30) + 1 : 0;
    if (months > l.surchargeMonths) {
      const add = lateSurchargePerMonth(open) * (months - l.surchargeMonths);
      await tx.taxLiability.update({ where: { id: l.id }, data: { surchargeMonths: months } });
      if (add > 0) {
        // Ein Säumniszuschlag-Posten je Forderung, der monatlich anwächst
        const label = `Säumniszuschläge – ${l.label}`.slice(0, 120);
        const existing = await tx.taxLiability.findFirst({ where: { companyId: l.companyId, kind: 'SURCHARGE', status: 'OPEN', label } });
        if (existing) await tx.taxLiability.update({ where: { id: existing.id }, data: { amountCents: { increment: BigInt(add) }, dueGameDay: d } });
        else await addLiability(tx, ctx, l.company, { kind: 'SURCHARGE', taxType: l.taxType, authority: l.authority, label, amountCents: add, dueGameDay: d, payer: l.payer, taxYear: l.taxYear ?? undefined });
      }
    }
    if (od >= 7 && l.dunningLevel === 0) {
      await tx.taxLiability.update({ where: { id: l.id }, data: { dunningLevel: 1 } });
      await sendLetter(tx, { worldId: ctx.worldId, memberId: l.memberId, companyId: l.companyId, authority: l.authority, kind: 'MAHNUNG', subject: `Mahnung: ${l.label}`, body: `Der Betrag von ${eur(open)} (${l.label}) war am ${fmtDay(ctx.gameStartDate, l.dueGameDay)} fällig und ist noch nicht beglichen. Für jeden angefangenen Monat der Säumnis entsteht ein Säumniszuschlag von 1 % (§ 240 AO).\n\nBitte zahlen Sie umgehend, um Vollstreckungsmaßnahmen zu vermeiden.`, gameDay: d });
    } else if (od >= 35 && l.dunningLevel === 1) {
      await tx.taxLiability.update({ where: { id: l.id }, data: { dunningLevel: 2 } });
      await sendLetter(tx, { worldId: ctx.worldId, memberId: l.memberId, companyId: l.companyId, authority: l.authority, kind: 'WARNUNG', subject: `Vollstreckungsankündigung: ${l.label}`, body: `Trotz Mahnung ist ${eur(open)} offen. Wir kündigen hiermit die Vollstreckung an (§ 259 AO). Ohne Zahlung binnen 14 Tagen wird Ihr Konto gepfändet; die Kosten der Vollstreckung tragen Sie.`, gameDay: d });
    } else if (od >= 50 && l.dunningLevel >= 2 && (l.dunningLevel === 2 || od % 30 === 20)) {
      const firstAttempt = l.dunningLevel === 2;
      await tx.taxLiability.update({ where: { id: l.id }, data: { dunningLevel: 3 } });
      const seized = await payLiability(tx, ctx, l, { partialAllowed: true, purposePrefix: 'Kontopfändung – ' });
      const account = l.payer === 'PRIVATE' ? 'Privatkonto' : 'Geschäftskonto';
      if (seized > 0) {
        const fee = Math.max(2000, Math.round(seized * 0.015));
        await addLiability(tx, ctx, l.company, { kind: 'FEE', authority: l.authority, label: `Vollstreckungskosten – ${l.label}`, amountCents: fee, dueGameDay: d, payer: l.payer });
        await sendLetter(tx, { worldId: ctx.worldId, memberId: l.memberId, companyId: l.companyId, authority: l.authority, kind: 'BESCHEID', subject: 'Pfändungs- und Einziehungsverfügung', body: `Wegen rückständiger Abgaben (${l.label}, offen ${eur(open)}) wurde Ihr ${account} gepfändet. Eingezogen: ${eur(seized)}.\nVollstreckungskosten: ${eur(fee)}.${seized < open ? `\nRestforderung: ${eur(open - seized)} – weitere Pfändungen folgen.` : ''}`, gameDay: d });
      } else if (firstAttempt) {
        await sendLetter(tx, { worldId: ctx.worldId, memberId: l.memberId, companyId: l.companyId, authority: l.authority, kind: 'WARNUNG', subject: 'Pfändung fruchtlos – Ladung zur Vermögensauskunft droht', body: `Die Pfändung Ihres ${account}s wegen ${l.label} (offen ${eur(open)}) blieb ohne Erfolg, da kein pfändbares Guthaben vorhanden war. Wir versuchen die Einziehung monatlich erneut. Bei weiterer Erfolglosigkeit werden Sie zur Abgabe einer Vermögensauskunft (§ 284 AO) geladen.`, gameDay: d });
      }
    }
  }
}
