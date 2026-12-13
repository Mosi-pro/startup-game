/**
 * Finanzierung: Bankkredit mit Kreditgespräch, Tilgung, Kündigung und Ausfall;
 * Fördermittel (Gründungszuschuss, Digitalbonus, Beratungsförderung) mit Antrag, Bewilligung,
 * Verwendungsnachweis und Rückforderung; Zahlungsunfähigkeit und Insolvenzverfahren.
 */
import {
  CONSULTING,
  DIGITAL_MAX_GRANT_CENTS,
  DIGITAL_MEASURES,
  DIGITAL_RATE_BP,
  GRANT_PROGRAMS,
  GRUENDUNGSZUSCHUSS,
  GUARANTEE_ANNUAL_BP,
  GUARANTEE_ONE_TIME_BP,
  INSOLVENCY,
  INSOLVENCY_FILING_DEADLINE_DAYS,
  LOAN_INTERVIEW,
  LOAN_KINDS,
  LOAN_PURPOSES,
  LOAN_REVIEW_DAYS,
  PREPAYMENT_FEE_BP,
  assessCredit,
  industryEconomics,
  insolvencyCosts,
  liquidityStatus,
  loanSchedule,
  seededRng,
  type CreditInputs,
  type FinanceDto,
  type GrantDto,
  type GrantProgram,
  type InsolvencyDto,
  type LoanDto,
  type LoanKind,
  type LoanPurpose,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import type { Company, Grant, InsolvencyCase, Loan } from '../../generated/prisma/client.js';
import { badRequest, conflict, notFound } from '../../http/errors.js';
import { addStat, eur, fmtDay, gameDate, moveBusiness, movePrivate, n, sendLetter, tryDebitBusiness, tryDebitPrivate } from './core.js';
import { isCorporation, type WorldCtx } from './taxes.js';
import { activeInsolvency } from './insolvencyGuard.js';

export { activeInsolvency };

const BANK = 'Hausbank';
const COURT = (cityName: string) => `Amtsgericht ${cityName} – Insolvenzgericht`;
const OPEN_LOAN = ['REQUESTED', 'INTERVIEW', 'OFFERED'] as const;
const DEBT_LOAN = ['ACTIVE', 'TERMINATED', 'DEFAULTED'] as const;

const baseOf = (ctx: WorldCtx, c: Pick<Company, 'id' | 'ownerMemberId'>) => ({ worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay, companyId: c.id });
const ymOf = (ctx: WorldCtx) => gameDate(ctx.gameStartDate, ctx.gameDay);

function monthsOperating(ctx: WorldCtx, c: Pick<Company, 'operatingSinceDay'>) {
  return c.operatingSinceDay == null ? 0 : Math.max(0, Math.floor((ctx.gameDay - c.operatingSinceDay) / 30));
}

/** Durchschnitt der letzten bis zu drei abgeschlossenen Monate. */
async function recentFigures(tx: Tx, ctx: WorldCtx, c: Company) {
  const d = ymOf(ctx);
  const keys: { year: number; month: number }[] = [];
  for (let i = 1; i <= 3; i++) {
    const m = d.month - i;
    keys.push(m >= 1 ? { year: d.year, month: m } : { year: d.year - 1, month: m + 12 });
  }
  const rows = await tx.companyMonthStat.findMany({ where: { companyId: c.id, OR: keys } });
  const months = Math.max(1, Math.min(3, monthsOperating(ctx, c)));
  let rev = 0;
  let profit = 0;
  for (const r of rows) {
    rev += n(r.revenueNetCents);
    profit += n(r.revenueNetCents) - n(r.cogsNetCents) - n(r.opexNetCents) - n(r.personnelCents);
  }
  return { avgRevenueCents: Math.round(rev / months), avgProfitCents: Math.round(profit / months) };
}

/** Alle Verbindlichkeiten des Unternehmens (für Bank, Liquiditätsstatus und Insolvenztabelle). */
export async function debtsOf(tx: Tx, ctx: WorldCtx, c: Company) {
  const out: { label: string; cents: number; overdue: boolean; creditor: string }[] = [];
  const liab = await tx.taxLiability.findMany({ where: { companyId: c.id, status: 'OPEN', payer: 'COMPANY' } });
  for (const l of liab) {
    const open = n(l.amountCents) - n(l.paidCents);
    if (open > 0) out.push({ label: l.label, cents: open, overdue: l.dueGameDay < ctx.gameDay, creditor: l.authority });
  }
  const pos = await tx.purchaseOrder.findMany({ where: { companyId: c.id, status: 'DELIVERED' } });
  for (const o of pos) out.push({ label: `Lieferantenrechnung ${o.supplierName}`, cents: n(o.netCents) + n(o.vatCents) + 500 * o.dunningLevel, overdue: (o.dueGameDay ?? ctx.gameDay) < ctx.gameDay, creditor: o.supplierName });
  const loans = await tx.loan.findMany({ where: { companyId: c.id, status: { in: [...DEBT_LOAN] } } });
  for (const l of loans) {
    const kind = LOAN_KINDS[l.kind as LoanKind]?.label ?? 'Darlehen';
    if (n(l.arrearsCents) > 0) out.push({ label: `${kind}: Ratenrückstand`, cents: n(l.arrearsCents), overdue: true, creditor: BANK });
    if (n(l.outstandingCents) > 0) out.push({ label: `${kind}: Restschuld${l.status === 'ACTIVE' ? '' : ' (gekündigt, fällig)'}`, cents: n(l.outstandingCents), overdue: l.status !== 'ACTIVE', creditor: BANK });
  }
  const bal = n(c.bankBalanceCents);
  if (bal < 0) out.push({ label: 'Kontoüberziehung Geschäftskonto', cents: -bal, overdue: false, creditor: BANK });
  return out;
}

async function overdueSum(tx: Tx, ctx: WorldCtx, c: Company) {
  const d = await debtsOf(tx, ctx, c);
  return { list: d, overdueCents: d.filter((x) => x.overdue).reduce((s, x) => s + x.cents, 0), overdueCount: d.filter((x) => x.overdue).length };
}

async function savingsOf(tx: Tx, memberId: string) {
  return tx.founderSavings.findUnique({ where: { memberId } });
}

async function monthlyLoanPayments(tx: Tx, companyId: string, exceptId?: string) {
  const rows = await tx.loan.findMany({ where: { companyId, status: 'ACTIVE', ...(exceptId ? { id: { not: exceptId } } : {}) } });
  return rows.reduce((s, l) => s + n(l.monthlyPaymentCents), 0);
}

async function creditInputs(tx: Tx, ctx: WorldCtx, c: Company, l: Pick<Loan, 'id' | 'kind' | 'purpose' | 'requestedCents' | 'termMonths' | 'planProfitCents' | 'collateralCents' | 'personalGuarantee' | 'answers'>): Promise<CreditInputs> {
  const fig = await recentFigures(tx, ctx, c);
  const sav = await savingsOf(tx, c.ownerMemberId!);
  const od = await overdueSum(tx, ctx, c);
  return {
    kind: l.kind as LoanKind,
    purpose: l.purpose as LoanPurpose,
    amountCents: n(l.requestedCents),
    termMonths: l.termMonths,
    legalForm: c.legalForm,
    monthsOperating: monthsOperating(ctx, c),
    avgRevenueCents: fig.avgRevenueCents,
    avgProfitCents: fig.avgProfitCents,
    planProfitCents: n(l.planProfitCents),
    businessBalanceCents: n(c.bankBalanceCents),
    shareCapitalCents: n(c.shareCapitalCents),
    privateBalanceCents: n(sav?.balanceCents),
    overdueCount: od.overdueCount,
    otherLoanPaymentCents: await monthlyLoanPayments(tx, c.id, l.id),
    schufaNegative: !!sav?.schufaNegative,
    collateralCents: n(l.collateralCents),
    personalGuarantee: l.personalGuarantee,
    answers: (l.answers as Record<string, string> | null) ?? null,
  };
}

// =============================================================================
// Kredit
// =============================================================================

export async function applyLoan(
  tx: Tx,
  ctx: WorldCtx,
  c: Company,
  input: { kind: LoanKind; purpose: LoanPurpose; amountCents: number; termMonths: number; planProfitCents: number; collateralCents: number; personalGuarantee: boolean },
) {
  if (c.status !== 'ACTIVE' && c.status !== 'FOUNDED') throw conflict('Ein Kredit ist erst nach der Gründung möglich.');
  if (await activeInsolvency(tx, c.id)) throw conflict('Während eines Insolvenzverfahrens vergibt keine Bank einen Kredit.');
  const k = LOAN_KINDS[input.kind];
  if (await tx.loan.findFirst({ where: { companyId: c.id, status: { in: [...OPEN_LOAN] } } })) throw conflict('Es läuft bereits ein Kreditantrag. Warten Sie die Entscheidung ab oder ziehen Sie ihn zurück.');
  if (input.amountCents < k.minCents || input.amountCents > k.maxCents) throw badRequest(`${k.label}: Betrag zwischen ${eur(k.minCents)} und ${eur(k.maxCents)}.`);
  if (input.termMonths < k.minMonths || input.termMonths > k.maxMonths) throw badRequest(`${k.label}: Laufzeit zwischen ${k.minMonths} und ${k.maxMonths} Monaten.`);
  if (k.maxAgeMonths != null && monthsOperating(ctx, c) > k.maxAgeMonths) throw conflict('Der KfW-Gründerkredit ist nur für Unternehmen bis 5 Jahre nach Gründung.');
  const sav = await savingsOf(tx, c.ownerMemberId!);
  if (input.collateralCents > Math.max(0, n(sav?.balanceCents))) throw badRequest(`Als Sicherheit können Sie höchstens Ihr Privatguthaben (${eur(Math.max(0, n(sav?.balanceCents)))}) verpfänden.`);
  const days = LOAN_REVIEW_DAYS.interview + (input.kind === 'KFW' ? LOAN_REVIEW_DAYS.kfwExtra : 0);
  const lender = input.kind === 'BANK' ? BANK : input.kind === 'KFW' ? `${BANK} (KfW-Mittel)` : `${BANK} mit Bürgschaftsbank`;
  const loan = await tx.loan.create({
    data: {
      worldId: ctx.worldId,
      companyId: c.id,
      lenderName: lender,
      kind: input.kind,
      purpose: input.purpose,
      requestedCents: BigInt(input.amountCents),
      principalCents: BigInt(input.amountCents),
      outstandingCents: 0n,
      interestRateBp: 0,
      termMonths: input.termMonths,
      graceMonths: k.graceMonths,
      monthlyPaymentCents: 0n,
      planProfitCents: BigInt(input.planProfitCents),
      collateralCents: BigInt(input.collateralCents),
      personalGuarantee: input.personalGuarantee,
      status: 'REQUESTED',
      requestedGameDay: ctx.gameDay,
      interviewGameDay: ctx.gameDay + days,
    },
  });
  await sendLetter(tx, {
    ...baseOf(ctx, c),
    authority: 'BANK',
    kind: 'INFO',
    subject: `Ihr Kreditantrag über ${eur(input.amountCents)}`,
    body: `Vielen Dank für Ihren Antrag (${k.label}, ${LOAN_PURPOSES[input.purpose]}, ${input.termMonths} Monate).\n\nWir prüfen Ihre Unterlagen: Businessplan, BWA der letzten Monate, Kontoumsätze und eine SCHUFA-Auskunft.${input.kind === 'KFW' ? ' Der Antrag wird zusätzlich bei der KfW eingereicht.' : ''}\n\nIhr Termin zum Kreditgespräch: ${fmtDay(ctx.gameStartDate, ctx.gameDay + days)}. Bitte halten Sie Ihre Zahlen bereit.\n\nIhre Hausbank – Firmenkundenberatung`,
  });
  return { loan, message: `Kreditantrag gestellt. Kreditgespräch am ${fmtDay(ctx.gameStartDate, ctx.gameDay + days)}.` };
}

export async function loanInterview(tx: Tx, ctx: WorldCtx, c: Company, loanId: string, answers: Record<string, string>) {
  const l = await tx.loan.findFirst({ where: { id: loanId, companyId: c.id } });
  if (!l) throw notFound('Kreditantrag nicht gefunden.');
  if (l.status !== 'INTERVIEW' || l.answers) throw conflict('Das Kreditgespräch ist derzeit nicht möglich.');
  for (const q of LOAN_INTERVIEW) if (!q.options.some((o) => o.key === answers[q.key])) throw badRequest(`Bitte beantworten Sie: „${q.question}“`);
  const clean = Object.fromEntries(LOAN_INTERVIEW.map((q) => [q.key, answers[q.key]]));
  const days = LOAN_REVIEW_DAYS.decision + (l.kind === 'BUERGSCHAFT' ? LOAN_REVIEW_DAYS.guaranteeExtra : 0);
  await tx.loan.update({ where: { id: l.id }, data: { answers: clean, decisionGameDay: ctx.gameDay + days } });
  return `Gespräch geführt. Die Bank entscheidet bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + days)}${l.kind === 'BUERGSCHAFT' ? ' (inkl. Prüfung durch die Bürgschaftsbank)' : ''}.`;
}

export async function acceptLoan(tx: Tx, ctx: WorldCtx, c: Company, loanId: string) {
  const l = await tx.loan.findFirst({ where: { id: loanId, companyId: c.id } });
  if (!l) throw notFound('Kreditangebot nicht gefunden.');
  if (l.status !== 'OFFERED') throw conflict('Kein gültiges Angebot.');
  if ((l.offerValidUntil ?? 0) < ctx.gameDay) throw conflict('Das Angebot ist abgelaufen.');
  if (await activeInsolvency(tx, c.id)) throw conflict('Während eines Insolvenzverfahrens ist keine Auszahlung möglich.');
  const base = baseOf(ctx, c);
  const collateral = n(l.collateralCents);
  if (collateral > 0) {
    const ok = await tryDebitPrivate(tx, { ...base, amountCents: -collateral, counterparty: BANK, purpose: `Verpfändetes Festgeld als Kreditsicherheit`, category: 'KREDIT' });
    if (!ok) throw conflict(`Ihr Privatkonto deckt die vereinbarte Sicherheit von ${eur(collateral)} nicht mehr.`);
  }
  const principal = n(l.principalCents);
  await moveBusiness(tx, c.id, { ...base, amountCents: principal, counterparty: BANK, purpose: `Auszahlung ${LOAN_KINDS[l.kind as LoanKind].label}`, category: 'KREDIT' });
  if (l.kind === 'BUERGSCHAFT') {
    const fee = Math.round((principal * GUARANTEE_ONE_TIME_BP) / 10000);
    await moveBusiness(tx, c.id, { ...base, amountCents: -fee, counterparty: 'Bürgschaftsbank', purpose: 'Bearbeitungsentgelt Ausfallbürgschaft (1,5 %)', category: 'ZINSEN' });
    const d = ymOf(ctx);
    await addStat(tx, c.id, d.year, d.month, { opexNetCents: fee });
  }
  await tx.loan.update({ where: { id: l.id }, data: { status: 'ACTIVE', startGameDay: ctx.gameDay, outstandingCents: BigInt(principal) } });
  await sendLetter(tx, {
    ...base,
    authority: 'BANK',
    kind: 'INFO',
    subject: 'Darlehensvertrag unterzeichnet – Auszahlung erfolgt',
    body: `Ihr Darlehen über ${eur(principal)} wurde ausgezahlt.\nZinssatz: ${(l.interestRateBp / 100).toFixed(2).replace('.', ',')} % p. a. fest, Laufzeit ${l.termMonths} Monate${l.graceMonths ? `, davon ${l.graceMonths} Monate tilgungsfrei` : ''}.\nMonatliche Rate${l.graceMonths ? ' nach der tilgungsfreien Zeit' : ''}: ${eur(n(l.monthlyPaymentCents))}, Einzug jeweils am Monatsersten.\n\nGeraten Sie mit zwei Raten in Rückstand, sind wir zur Kündigung des gesamten Darlehens berechtigt.`,
  });
  return `Darlehen über ${eur(principal)} ausgezahlt.`;
}

export async function withdrawLoan(tx: Tx, ctx: WorldCtx, c: Company, loanId: string) {
  const l = await tx.loan.findFirst({ where: { id: loanId, companyId: c.id } });
  if (!l) throw notFound('Kreditantrag nicht gefunden.');
  if (!(OPEN_LOAN as readonly string[]).includes(l.status)) throw conflict('Der Antrag ist bereits abgeschlossen.');
  await tx.loan.update({ where: { id: l.id }, data: { status: 'DECLINED', decisionGameDay: ctx.gameDay } });
  return l.status === 'OFFERED' ? 'Kreditangebot abgelehnt.' : 'Kreditantrag zurückgezogen.';
}

/** Zahlung auf ein Darlehen: zuerst Rückstand, dann Sondertilgung (mit 1 % Vorfälligkeitsentschädigung bei laufendem Vertrag). */
export async function payLoan(tx: Tx, ctx: WorldCtx, c: Company, loanId: string, amountCents: number) {
  const l = await tx.loan.findFirst({ where: { id: loanId, companyId: c.id } });
  if (!l) throw notFound('Darlehen nicht gefunden.');
  if (!(DEBT_LOAN as readonly string[]).includes(l.status)) throw conflict('Auf dieses Darlehen kann nicht gezahlt werden.');
  if (await activeInsolvency(tx, c.id)) throw conflict('Im Insolvenzverfahren dürfen einzelne Gläubiger nicht bevorzugt werden (§ 130 InsO).');
  const arrears = n(l.arrearsCents);
  const outstanding = n(l.outstandingCents);
  const toArrears = Math.min(arrears, amountCents);
  const toPrincipal = Math.min(outstanding, amountCents - toArrears);
  const fee = l.status === 'ACTIVE' ? Math.round((toPrincipal * PREPAYMENT_FEE_BP) / 10000) : 0;
  const total = toArrears + toPrincipal + fee;
  if (total <= 0) throw badRequest('Es ist nichts offen.');
  const ok = await tryDebitBusiness(tx, c.id, { ...baseOf(ctx, c), amountCents: -total, counterparty: BANK, purpose: `${toArrears ? 'Ausgleich Ratenrückstand' : ''}${toArrears && toPrincipal ? ' + ' : ''}${toPrincipal ? (l.status === 'ACTIVE' ? 'Sondertilgung' : 'Tilgung gekündigtes Darlehen') : ''}${fee ? ' inkl. Vorfälligkeitsentschädigung' : ''}`, category: 'TILGUNG' });
  if (!ok) throw conflict(`Ihr Geschäftskonto deckt ${eur(total)} nicht.`);
  if (fee) {
    const d = ymOf(ctx);
    await addStat(tx, c.id, d.year, d.month, { opexNetCents: fee });
  }
  const newArrears = arrears - toArrears;
  const newOut = outstanding - toPrincipal;
  const done = newArrears === 0 && newOut === 0;
  await tx.loan.update({ where: { id: l.id }, data: { arrearsCents: BigInt(newArrears), outstandingCents: BigInt(newOut), missedPayments: newArrears === 0 ? 0 : l.missedPayments, status: done ? 'REPAID' : l.status } });
  if (done) await closeLoan(tx, ctx, c, l, 'vollständig zurückgezahlt');
  return done ? 'Darlehen vollständig getilgt – Sicherheiten werden freigegeben.' : `${eur(total)} gezahlt. Offen: ${eur(newArrears + newOut)}.`;
}

async function closeLoan(tx: Tx, ctx: WorldCtx, c: Company, l: Loan, how: string) {
  const collateral = n(l.collateralCents);
  if (collateral > 0) {
    await movePrivate(tx, { ...baseOf(ctx, c), amountCents: collateral, counterparty: BANK, purpose: 'Freigabe verpfändetes Festgeld', category: 'KREDIT' });
    await tx.loan.update({ where: { id: l.id }, data: { collateralCents: 0n } });
  }
  await sendLetter(tx, { ...baseOf(ctx, c), authority: 'BANK', kind: 'INFO', subject: 'Darlehen erledigt', body: `Ihr Darlehen über ${eur(n(l.principalCents))} ist ${how}.${collateral ? ` Das verpfändete Festgeld (${eur(collateral)}) wurde auf Ihr Privatkonto zurückgebucht.` : ''}` });
}

async function processLoanApplications(tx: Tx, ctx: WorldCtx, c: Company) {
  const loans = await tx.loan.findMany({ where: { companyId: c.id, status: { in: [...OPEN_LOAN] } } });
  const base = baseOf(ctx, c);
  for (const l of loans) {
    if (l.status === 'REQUESTED' && (l.interviewGameDay ?? 0) <= ctx.gameDay) {
      await tx.loan.update({ where: { id: l.id }, data: { status: 'INTERVIEW', interviewGameDay: ctx.gameDay } });
      await sendLetter(tx, { ...base, authority: 'BANK', kind: 'AUFFORDERUNG', subject: 'Einladung zum Kreditgespräch', body: `Ihre Firmenkundenberaterin erwartet Sie zum Kreditgespräch über ${eur(n(l.requestedCents))}. Bitte führen Sie das Gespräch unter „Finanzierung“ innerhalb von 14 Tagen – sonst gilt der Antrag als zurückgezogen.` });
    } else if (l.status === 'INTERVIEW' && !l.answers && ctx.gameDay - (l.interviewGameDay ?? ctx.gameDay) > 14) {
      await tx.loan.update({ where: { id: l.id }, data: { status: 'REJECTED', rejectReason: 'Kreditgespräch nicht wahrgenommen', decisionGameDay: ctx.gameDay } });
      await sendLetter(tx, { ...base, authority: 'BANK', kind: 'INFO', subject: 'Kreditantrag geschlossen', body: 'Da Sie das Kreditgespräch nicht wahrgenommen haben, betrachten wir Ihren Antrag als zurückgezogen.' });
    } else if (l.status === 'INTERVIEW' && l.answers && (l.decisionGameDay ?? 0) <= ctx.gameDay) {
      const a = assessCredit(await creditInputs(tx, ctx, c, l));
      if (a.decision === 'REJECT') {
        const worst = [...a.reasons].sort((x, y) => x.points - y.points).filter((r) => r.points < 0).slice(0, 3);
        await tx.loan.update({ where: { id: l.id }, data: { status: 'REJECTED', score: a.score, rating: a.rating, reasons: a.reasons, rejectReason: worst.map((r) => r.text).join('; ').slice(0, 300), decisionGameDay: ctx.gameDay } });
        await sendLetter(tx, { ...base, authority: 'BANK', kind: 'BESCHEID', subject: 'Kreditentscheidung: Ablehnung', body: `Nach eingehender Prüfung können wir Ihnen das Darlehen leider nicht gewähren (Rating ${a.rating}).\n\nAusschlaggebend waren:\n${worst.map((r) => `• ${r.text}`).join('\n')}\n\nSie können einen neuen Antrag stellen, sobald sich Ihre Zahlen verbessert haben – etwa mit mehr Sicherheiten, einer Bürgschaftsbank oder dem KfW-Gründerkredit.` });
        continue;
      }
      const sched = loanSchedule(a.offerCents, a.rateBp, l.termMonths, l.graceMonths, l.kind === 'BUERGSCHAFT' ? GUARANTEE_ANNUAL_BP : 0);
      await tx.loan.update({
        where: { id: l.id },
        data: { status: 'OFFERED', principalCents: BigInt(a.offerCents), interestRateBp: a.rateBp, monthlyPaymentCents: BigInt(a.monthlyPaymentCents), score: a.score, rating: a.rating, reasons: a.reasons, decisionGameDay: ctx.gameDay, offerValidUntil: ctx.gameDay + LOAN_REVIEW_DAYS.offerValid },
      });
      const totalInterest = sched.reduce((s, r) => s + r.interestCents + r.feeCents, 0);
      await sendLetter(tx, {
        ...base,
        authority: 'BANK',
        kind: 'AUFFORDERUNG',
        subject: a.decision === 'REDUCE' ? 'Kreditangebot (reduzierter Betrag)' : 'Kreditangebot',
        body: `${a.decision === 'REDUCE' ? `Den beantragten Betrag von ${eur(n(l.requestedCents))} können wir nicht in voller Höhe darstellen. Wir bieten Ihnen an:\n\n` : 'Wir freuen uns, Ihnen folgendes Angebot zu machen:\n\n'}Darlehen: ${eur(a.offerCents)}\nSollzins: ${(a.rateBp / 100).toFixed(2).replace('.', ',')} % p. a. fest (Rating ${a.rating})\nLaufzeit: ${l.termMonths} Monate${l.graceMonths ? `, ${l.graceMonths} Monate tilgungsfrei` : ''}\nMonatsrate: ${eur(a.monthlyPaymentCents)}\nZinsen und Gebühren gesamt: ${eur(totalInterest)}${n(l.collateralCents) ? `\nSicherheit: Verpfändung Festgeld ${eur(n(l.collateralCents))}` : ''}${l.kind === 'BUERGSCHAFT' ? '\nBürgschaftsbank: 1,5 % einmalig, 1 % p. a. auf den Restbetrag' : ''}\n\nDas Angebot gilt bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + LOAN_REVIEW_DAYS.offerValid)}.`,
      });
    } else if (l.status === 'OFFERED' && (l.offerValidUntil ?? 0) < ctx.gameDay) {
      await tx.loan.update({ where: { id: l.id }, data: { status: 'DECLINED' } });
      await sendLetter(tx, { ...base, authority: 'BANK', kind: 'INFO', subject: 'Kreditangebot verfallen', body: `Unser Angebot über ${eur(n(l.principalCents))} ist ohne Annahme abgelaufen.` });
    }
  }
}

/** Monatsrate am Monatsersten; Rückstand, Kündigung, Ausfall. */
async function runLoanMonth(tx: Tx, ctx: WorldCtx, c: Company) {
  const loans = await tx.loan.findMany({ where: { companyId: c.id, status: 'ACTIVE', startGameDay: { lt: ctx.gameDay } } });
  const base = baseOf(ctx, c);
  const d = ymOf(ctx);
  for (const l of loans) {
    const monthNo = l.paidMonths + 1;
    const out = n(l.outstandingCents);
    const interest = Math.round((out * l.interestRateBp) / 10000 / 12);
    const fee = l.kind === 'BUERGSCHAFT' ? Math.round((out * GUARANTEE_ANNUAL_BP) / 10000 / 12) : 0;
    let principal = monthNo <= l.graceMonths ? 0 : Math.max(0, Math.min(out, n(l.monthlyPaymentCents) - interest - fee));
    if (monthNo >= l.termMonths) principal = out;
    const due = interest + fee + principal;
    // Zinsen und Bürgschaftsprovision sind Aufwand des Monats, egal ob gezahlt
    await addStat(tx, c.id, d.year, d.month, { opexNetCents: interest + fee });
    const arrears = n(l.arrearsCents);
    const label = `Rate ${monthNo}/${l.termMonths} (Zins ${eur(interest)}${fee ? `, Bürgschaft ${eur(fee)}` : ''}, Tilgung ${eur(principal)})`;
    let paidArrears = false;
    if (arrears > 0) paidArrears = await tryDebitBusiness(tx, c.id, { ...base, amountCents: -(arrears + due), counterparty: BANK, purpose: `${label} + Rückstand`, category: 'TILGUNG' });
    const ok = paidArrears || (await tryDebitBusiness(tx, c.id, { ...base, amountCents: -due, counterparty: BANK, purpose: label, category: 'TILGUNG' }));
    const newOut = out - principal;
    if (ok) {
      const newArrears = paidArrears ? 0 : arrears;
      const done = newOut === 0 && newArrears === 0;
      await tx.loan.update({ where: { id: l.id }, data: { outstandingCents: BigInt(newOut), arrearsCents: BigInt(newArrears), paidMonths: monthNo, missedPayments: newArrears === 0 ? 0 : l.missedPayments, status: done ? 'REPAID' : 'ACTIVE' } });
      if (done) await closeLoan(tx, ctx, c, l, 'planmäßig zurückgezahlt');
      continue;
    }
    // Rate geplatzt
    const newArrears = arrears + due + 300;
    await addStat(tx, c.id, d.year, d.month, { opexNetCents: 300 });
    const missed = l.missedPayments + 1;
    const terminate = newArrears >= 2 * Math.max(1, n(l.monthlyPaymentCents)) || missed >= 2;
    await tx.loan.update({ where: { id: l.id }, data: { outstandingCents: BigInt(newOut), arrearsCents: BigInt(newArrears), paidMonths: monthNo, missedPayments: missed, ...(terminate ? { status: 'TERMINATED', terminatedGameDay: ctx.gameDay } : {}) } });
    if (terminate) {
      await sendLetter(tx, {
        ...base,
        authority: 'BANK',
        kind: 'WARNUNG',
        subject: 'Kündigung des Darlehens',
        body: `Sie sind mit ${missed} Raten (${eur(newArrears)}) in Rückstand. Wir kündigen das Darlehen hiermit fristlos. Fällig ist der gesamte Betrag von ${eur(newArrears + newOut)} bis zum ${fmtDay(ctx.gameStartDate, ctx.gameDay + 14)}.\n\nOhne Zahlung verwerten wir die Sicherheiten${l.personalGuarantee || !isCorporation(c) ? ', nehmen Sie persönlich in Anspruch' : ''} und melden den Ausfall an die SCHUFA.`,
      });
    } else {
      await sendLetter(tx, { ...base, authority: 'BANK', kind: 'MAHNUNG', subject: 'Darlehensrate nicht gedeckt', body: `Die Rate über ${eur(due)} konnte mangels Deckung nicht eingezogen werden (Rücklastschrift 3,00 €). Rückstand: ${eur(newArrears)}.\n\nBitte gleichen Sie den Rückstand unter „Finanzierung“ aus. Bei zwei rückständigen Raten kündigen wir das Darlehen.` });
    }
  }
}

async function runLoanDefaults(tx: Tx, ctx: WorldCtx, c: Company) {
  const loans = await tx.loan.findMany({ where: { companyId: c.id, status: 'TERMINATED', terminatedGameDay: { lte: ctx.gameDay - 14 } } });
  for (const l of loans) await defaultLoan(tx, ctx, c, l);
}

/** Ausfall: Sicherheiten verwerten, Bürgen/Einzelkaufmann in Anspruch nehmen, SCHUFA-Eintrag. */
async function defaultLoan(tx: Tx, ctx: WorldCtx, c: Company, l: Loan, viaInsolvency = false) {
  const base = baseOf(ctx, c);
  let debt = n(l.outstandingCents) + n(l.arrearsCents);
  const collateral = Math.min(debt, n(l.collateralCents));
  debt -= collateral;
  const refund = n(l.collateralCents) - collateral;
  if (refund > 0) await movePrivate(tx, { ...base, amountCents: refund, counterparty: BANK, purpose: 'Rückgabe nicht benötigter Sicherheit', category: 'KREDIT' });
  let fromPrivate = 0;
  if (debt > 0 && (l.personalGuarantee || !isCorporation(c))) {
    const sav = await savingsOf(tx, c.ownerMemberId!);
    fromPrivate = Math.min(debt, Math.max(0, n(sav?.balanceCents)));
    if (fromPrivate > 0) await movePrivate(tx, { ...base, amountCents: -fromPrivate, counterparty: BANK, purpose: l.personalGuarantee ? 'Inanspruchnahme aus Bürgschaft' : 'Persönliche Haftung Einzelkaufmann – Darlehen', category: 'KREDIT' });
    debt -= fromPrivate;
  }
  await tx.founderSavings.update({ where: { memberId: c.ownerMemberId! }, data: { schufaNegative: true } });
  await tx.loan.update({ where: { id: l.id }, data: { status: debt > 0 && !viaInsolvency ? 'DEFAULTED' : 'REPAID', collateralCents: 0n, outstandingCents: BigInt(viaInsolvency ? 0 : debt), arrearsCents: 0n } });
  if (!viaInsolvency)
    await sendLetter(tx, {
      ...base,
      authority: 'BANK',
      kind: 'WARNUNG',
      subject: 'Darlehen notleidend – Verwertung der Sicherheiten',
      body: `Nach Ablauf der Zahlungsfrist haben wir Sicherheiten verwertet (${eur(collateral)})${fromPrivate ? ` und Sie persönlich in Anspruch genommen (${eur(fromPrivate)})` : ''}. Der Ausfall wurde an die SCHUFA gemeldet.${debt > 0 ? `\n\nRestforderung: ${eur(debt)} – sie bleibt sofort fällig.` : ''}`,
    });
}

// =============================================================================
// Fördermittel
// =============================================================================

const FINAL_GRANT = ['REJECTED', 'PAID', 'COMPLETED', 'REVOKED'];

export async function applyGrant(tx: Tx, ctx: WorldCtx, c: Company, input: { program: GrantProgram; measure?: string; plannedCents?: number; planProfitCents?: number }) {
  if (c.status !== 'ACTIVE' && c.status !== 'FOUNDED') throw conflict('Förderanträge sind erst nach der Gründung möglich.');
  if (await activeInsolvency(tx, c.id)) throw conflict('Im Insolvenzverfahren werden keine Fördermittel bewilligt.');
  const p = GRANT_PROGRAMS[input.program];
  if (await tx.grant.findFirst({ where: { companyId: c.id, program: input.program, status: { notIn: FINAL_GRANT } } })) throw conflict(`Für „${p.label}“ läuft bereits ein Antrag.`);
  const base = baseOf(ctx, c);
  let data: { measure?: string; plannedCents?: bigint; grantCents?: bigint; planProfitCents?: bigint; decisionGameDay: number } = { decisionGameDay: ctx.gameDay + 14 };
  let body = '';
  if (input.program === 'GRUENDUNGSZUSCHUSS') {
    if (await tx.grant.findFirst({ where: { companyId: c.id, program: 'GRUENDUNGSZUSCHUSS', status: { notIn: ['REJECTED'] } } })) throw conflict('Der Gründungszuschuss kann nur einmal bezogen werden.');
    if (c.operatingSinceDay == null || c.status !== 'ACTIVE') throw conflict('Der Gründungszuschuss setzt die Aufnahme der Geschäftstätigkeit voraus.');
    if (ctx.gameDay - c.operatingSinceDay > GRUENDUNGSZUSCHUSS.applyWithinDays) throw conflict('Die Antragsfrist (90 Tage nach Geschäftsaufnahme) ist abgelaufen.');
    const total = GRUENDUNGSZUSCHUSS.months * (GRUENDUNGSZUSCHUSS.monthlyCents + GRUENDUNGSZUSCHUSS.socialCents);
    data = { planProfitCents: BigInt(input.planProfitCents ?? 0), grantCents: BigInt(total), decisionGameDay: ctx.gameDay + 21 };
    body = `Ihr Antrag auf Gründungszuschuss ist eingegangen. Bitte beachten Sie: Wir benötigen die fachkundige Stellungnahme der IHK zur Tragfähigkeit Ihres Vorhabens; wir haben sie für Sie angefordert. Mit einer Entscheidung ist bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + 21)} zu rechnen.\n\nDer Gründungszuschuss ist eine Ermessensleistung.`;
  } else if (input.program === 'DIGITALBONUS') {
    const m = DIGITAL_MEASURES[input.measure ?? ''];
    if (!m) throw badRequest('Bitte eine Digitalisierungsmaßnahme wählen.');
    const planned = input.plannedCents ?? 0;
    if (planned < m.minCents || planned > m.maxCents) throw badRequest(`${m.label}: Kosten zwischen ${eur(m.minCents)} und ${eur(m.maxCents)} netto.`);
    if (await tx.grant.findFirst({ where: { companyId: c.id, program: 'DIGITALBONUS', measure: input.measure, status: { in: ['PAID'] } } })) throw conflict('Diese Maßnahme wurde bereits gefördert.');
    const grant = Math.min(DIGITAL_MAX_GRANT_CENTS, Math.round((planned * DIGITAL_RATE_BP) / 10000));
    data = { measure: input.measure, plannedCents: BigInt(planned), grantCents: BigInt(grant), decisionGameDay: ctx.gameDay + 21 };
    body = `Ihr Antrag „${m.label}“ (geplante Kosten ${eur(planned)} netto, beantragter Zuschuss ${eur(grant)}) ist eingegangen.\n\nWichtig: Beginnen Sie die Maßnahme NICHT vor der Bewilligung – ein vorzeitiger Maßnahmebeginn schließt die Förderung aus.`;
  } else {
    if (await tx.grant.findFirst({ where: { companyId: c.id, program: 'BERATUNG', status: 'PAID', decisionGameDay: { gte: ctx.gameDay - 365 } } })) throw conflict('Die Beratungsförderung ist einmal pro Jahr möglich.');
    const grant = Math.round((Math.min(CONSULTING.netCents, CONSULTING.maxEligibleCents) * CONSULTING.rateBp) / 10000);
    data = { measure: 'BERATUNG', plannedCents: BigInt(CONSULTING.netCents), grantCents: BigInt(grant), decisionGameDay: ctx.gameDay + 10 };
    body = `Ihr Antrag auf Förderung einer Unternehmensberatung (Beraterhonorar ${eur(CONSULTING.netCents)} netto, Zuschuss ${eur(grant)}) ist eingegangen. Bitte beauftragen Sie den Berater erst nach unserem Bescheid.`;
  }
  const g = await tx.grant.create({ data: { worldId: ctx.worldId, companyId: c.id, memberId: c.ownerMemberId!, program: input.program, appliedGameDay: ctx.gameDay, ...data } });
  await sendLetter(tx, { ...base, ...(input.program === 'GRUENDUNGSZUSCHUSS' ? { authority: 'ARBEITSAGENTUR' as const } : { sender: p.giver }), kind: 'INFO', subject: `Eingangsbestätigung: ${p.label}`, body });
  return { grant: g, message: `Antrag „${p.label}“ gestellt. Entscheidung bis ${fmtDay(ctx.gameStartDate, data.decisionGameDay)}.` };
}

/** Maßnahme umsetzen: Rechnung des Dienstleisters/Beraters zahlen, Wirkung auf das Unternehmen. */
export async function implementGrant(tx: Tx, ctx: WorldCtx, c: Company, grantId: string) {
  const g = await tx.grant.findFirst({ where: { id: grantId, companyId: c.id } });
  if (!g || g.program === 'GRUENDUNGSZUSCHUSS') throw notFound('Antrag nicht gefunden.');
  if (g.status !== 'APPLIED' && g.status !== 'APPROVED') throw conflict('Die Maßnahme ist bereits umgesetzt oder abgeschlossen.');
  if (g.status === 'APPROVED' && (g.deadlineGameDay ?? 0) < ctx.gameDay) throw conflict('Der Bewilligungszeitraum ist abgelaufen.');
  const base = baseOf(ctx, c);
  const net = n(g.plannedCents);
  const deductible = !c.kleinunternehmer && !industryEconomics(c.industryId).vatExempt;
  const vat = Math.round(net * 0.19);
  const label = g.program === 'BERATUNG' ? 'Unternehmensberatung' : DIGITAL_MEASURES[g.measure ?? '']?.label ?? 'Digitalisierung';
  const ok = await tryDebitBusiness(tx, c.id, { ...base, amountCents: -(net + vat), counterparty: g.program === 'BERATUNG' ? 'Unternehmensberatung' : 'IT-Systemhaus', purpose: `Rechnung ${label}`, category: 'BUEROKOSTEN' });
  if (!ok) throw conflict(`Ihr Geschäftskonto deckt die Rechnung über ${eur(net + vat)} nicht.`);
  const d = ymOf(ctx);
  await addStat(tx, c.id, d.year, d.month, deductible ? { opexNetCents: net, vatInCents: vat } : { opexNetCents: net + vat });
  const early = g.status === 'APPLIED';
  if (g.program === 'DIGITALBONUS') {
    const m = DIGITAL_MEASURES[g.measure ?? ''];
    await tx.company.update({ where: { id: c.id }, data: { capacityBonusBp: { increment: m.capacityBp }, reputation: Math.min(1000, c.reputation + m.reputation) } });
  } else {
    await tx.company.update({ where: { id: c.id }, data: { reputation: Math.min(1000, c.reputation + 10) } });
    await consultingReport(tx, ctx, c);
  }
  await tx.grant.update({ where: { id: g.id }, data: early ? { status: 'REJECTED', implementedGameDay: ctx.gameDay, spentCents: BigInt(net), note: 'Vorzeitiger Maßnahmebeginn – Förderung ausgeschlossen', decisionGameDay: ctx.gameDay } : { status: 'IMPLEMENTED', implementedGameDay: ctx.gameDay, spentCents: BigInt(net), deadlineGameDay: ctx.gameDay + 30 } });
  if (early)
    await sendLetter(tx, { ...base, sender: GRANT_PROGRAMS[g.program as GrantProgram].giver, kind: 'BESCHEID', subject: 'Ablehnung wegen vorzeitigen Maßnahmebeginns', body: `Sie haben mit der Maßnahme „${label}“ vor der Bewilligung begonnen. Nach den Förderrichtlinien ist eine Förderung damit ausgeschlossen. Die Kosten tragen Sie selbst.` });
  return early ? 'Maßnahme umgesetzt – aber vor der Bewilligung: die Förderung entfällt.' : `Maßnahme umgesetzt (${eur(net + vat)} brutto). Reichen Sie den Verwendungsnachweis bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + 30)} ein.`;
}

/** Ergebnisbericht der geförderten Beratung: konkrete Hinweise aus den Zahlen. */
async function consultingReport(tx: Tx, ctx: WorldCtx, c: Company) {
  const fig = await recentFigures(tx, ctx, c);
  const od = await overdueSum(tx, ctx, c);
  const stat = await tx.companyMonthStat.findFirst({ where: { companyId: c.id }, orderBy: [{ year: 'desc' }, { month: 'desc' }] });
  const tips: string[] = [];
  if (fig.avgProfitCents < 0) tips.push(`Sie arbeiten mit Verlust (Ø ${eur(fig.avgProfitCents)} je Monat). Prüfen Sie Preis und Fixkosten.`);
  if (stat && stat.lostUnits > 0) tips.push(`Ihnen entgehen Verkäufe (${stat.lostUnits} Einheiten zuletzt) – Kapazität oder Lagerbestand erhöhen.`);
  if (stat && stat.demandUnits > 0 && stat.units >= stat.demandUnits * 0.98) tips.push('Ihre Nachfrage ist voll bedient – ein höherer Preis könnte den Gewinn steigern.');
  if (n(c.marketingMonthlyCents) === 0) tips.push('Sie betreiben kein Marketing. Ein kleines Budget erhöht die Bekanntheit spürbar.');
  if (od.overdueCount > 0) tips.push(`${od.overdueCount} Zahlungen sind überfällig – das gefährdet Lieferantenbeziehungen und Ihre Bonität.`);
  if (n(c.bankBalanceCents) < 300_000) tips.push('Ihre Liquiditätsreserve ist gering. Planen Sie mindestens drei Monatskosten als Puffer.');
  if (c.reputation < 300) tips.push('Ihr Ruf ist ausbaufähig: Qualität, Website und Servicezeiten verbessern.');
  if (tips.length === 0) tips.push('Ihr Unternehmen ist solide aufgestellt. Nächster Schritt: Wachstum über zusätzliches Personal oder einen größeren Standort.');
  await sendLetter(tx, { ...baseOf(ctx, c), sender: 'Unternehmensberatung', kind: 'INFO', subject: 'Beratungsbericht', body: `Zusammenfassung unserer Analyse für ${c.name}:\n\n${tips.map((t) => `• ${t}`).join('\n')}\n\nDer Bericht dient Ihnen zugleich als Nachweis für die Beratungsförderung.` });
}

export async function submitGrantProof(tx: Tx, ctx: WorldCtx, c: Company, grantId: string) {
  const g = await tx.grant.findFirst({ where: { id: grantId, companyId: c.id } });
  if (!g) throw notFound('Antrag nicht gefunden.');
  if (g.status !== 'IMPLEMENTED') throw conflict('Ein Verwendungsnachweis ist derzeit nicht möglich.');
  await tx.grant.update({ where: { id: g.id }, data: { status: 'PROOF_SUBMITTED', proofGameDay: ctx.gameDay, decisionGameDay: ctx.gameDay + 14 } });
  return `Verwendungsnachweis eingereicht. Auszahlung nach Prüfung bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + 14)}.`;
}

async function runGrantsDay(tx: Tx, ctx: WorldCtx, c: Company, firstOfMonth: boolean) {
  const grants = await tx.grant.findMany({ where: { companyId: c.id, status: { notIn: FINAL_GRANT } } });
  const base = baseOf(ctx, c);
  for (const g of grants) {
    const p = GRANT_PROGRAMS[g.program as GrantProgram];
    const sender = g.program === 'GRUENDUNGSZUSCHUSS' ? { authority: 'ARBEITSAGENTUR' as const } : { sender: p.giver };
    if (g.status === 'APPLIED' && (g.decisionGameDay ?? 0) <= ctx.gameDay) {
      const rng = seededRng('grant', g.id);
      let ok = true;
      let reason = '';
      if (g.program === 'GRUENDUNGSZUSCHUSS') {
        const sav = await savingsOf(tx, c.ownerMemberId!);
        const living = n(sav?.monthlyLivingCostCents);
        const plan = n(g.planProfitCents);
        const fig = await recentFigures(tx, ctx, c);
        // IHK: tragfähig, wenn der geplante Gewinn den Lebensunterhalt mittelfristig deckt und die Planung nicht völlig von der Realität abweicht
        if (plan < living) {
          ok = false;
          reason = `Die IHK hält das Vorhaben nicht für tragfähig: Der geplante Monatsgewinn (${eur(plan)}) deckt Ihren Lebensunterhalt (${eur(living)}) nicht.`;
        } else if (fig.avgRevenueCents > 0 && plan > Math.max(fig.avgRevenueCents, living) * 6) {
          ok = false;
          reason = 'Die IHK bewertet Ihre Gewinnplanung als unrealistisch im Vergleich zu Ihren bisherigen Umsätzen.';
        } else if (rng() < 0.2) {
          ok = false;
          reason = 'Im Rahmen des Ermessens wurde vorrangig die Vermittlung in Arbeit geprüft; die Haushaltsmittel sind ausgeschöpft.';
        }
      } else if (g.program === 'DIGITALBONUS' && rng() < 0.15) {
        ok = false;
        reason = 'Die Fördermittel des laufenden Jahres sind ausgeschöpft.';
      }
      if (!ok) {
        await tx.grant.update({ where: { id: g.id }, data: { status: 'REJECTED', note: reason.slice(0, 400), decisionGameDay: ctx.gameDay } });
        await sendLetter(tx, { ...base, ...sender, kind: 'BESCHEID', subject: `Ablehnungsbescheid: ${p.label}`, body: `${reason}\n\nGegen diesen Bescheid können Sie innerhalb eines Monats Widerspruch einlegen.` });
      } else if (g.program === 'GRUENDUNGSZUSCHUSS') {
        await tx.grant.update({ where: { id: g.id }, data: { status: 'RUNNING', decisionGameDay: ctx.gameDay, bindingUntilDay: ctx.gameDay + 30 * GRUENDUNGSZUSCHUSS.months } });
        await sendLetter(tx, { ...base, ...sender, kind: 'BESCHEID', subject: 'Bewilligung Gründungszuschuss', body: `Ihnen wird für ${GRUENDUNGSZUSCHUSS.months} Monate ein Gründungszuschuss von monatlich ${eur(GRUENDUNGSZUSCHUSS.monthlyCents)} zuzüglich ${eur(GRUENDUNGSZUSCHUSS.socialCents)} zur sozialen Absicherung gewährt. Die Zahlung erfolgt jeweils zum Monatsersten auf Ihr Privatkonto.\n\nGeben Sie die Selbstständigkeit während des Förderzeitraums auf, wird der Zuschuss zurückgefordert.` });
      } else {
        const deadline = ctx.gameDay + (g.program === 'BERATUNG' ? 180 : 90);
        await tx.grant.update({ where: { id: g.id }, data: { status: 'APPROVED', decisionGameDay: ctx.gameDay, deadlineGameDay: deadline } });
        await sendLetter(tx, { ...base, ...sender, kind: 'AUFFORDERUNG', subject: `Zuwendungsbescheid: ${p.label}`, body: `Wir bewilligen einen Zuschuss von bis zu ${eur(n(g.grantCents))}. Setzen Sie die Maßnahme bis ${fmtDay(ctx.gameStartDate, deadline)} um und reichen Sie danach innerhalb von 30 Tagen den Verwendungsnachweis ein. Der Zuschuss wird erst nach Prüfung des Nachweises ausgezahlt.` });
      }
    } else if (g.status === 'RUNNING' && firstOfMonth && (g.decisionGameDay ?? ctx.gameDay) < ctx.gameDay) {
      const amount = GRUENDUNGSZUSCHUSS.monthlyCents + GRUENDUNGSZUSCHUSS.socialCents;
      await movePrivate(tx, { ...base, amountCents: amount, counterparty: 'Agentur für Arbeit', purpose: `Gründungszuschuss Monat ${g.paidMonths + 1}/${GRUENDUNGSZUSCHUSS.months}`, category: 'FOERDERUNG' });
      const done = g.paidMonths + 1 >= GRUENDUNGSZUSCHUSS.months;
      await tx.grant.update({ where: { id: g.id }, data: { paidMonths: { increment: 1 }, paidCents: { increment: BigInt(amount) }, status: done ? 'COMPLETED' : 'RUNNING' } });
    } else if (g.status === 'APPROVED' && (g.deadlineGameDay ?? 0) < ctx.gameDay) {
      await tx.grant.update({ where: { id: g.id }, data: { status: 'REVOKED', note: 'Maßnahme nicht fristgerecht umgesetzt' } });
      await sendLetter(tx, { ...base, ...sender, kind: 'BESCHEID', subject: `Widerruf: ${p.label}`, body: 'Die Maßnahme wurde nicht im Bewilligungszeitraum umgesetzt. Der Zuwendungsbescheid wird widerrufen.' });
    } else if (g.status === 'IMPLEMENTED' && (g.deadlineGameDay ?? 0) < ctx.gameDay) {
      await tx.grant.update({ where: { id: g.id }, data: { status: 'REVOKED', note: 'Verwendungsnachweis nicht eingereicht' } });
      await sendLetter(tx, { ...base, ...sender, kind: 'BESCHEID', subject: `Widerruf: ${p.label}`, body: 'Der Verwendungsnachweis ist nicht fristgerecht eingegangen. Der Anspruch auf den Zuschuss ist erloschen.' });
    } else if (g.status === 'PROOF_SUBMITTED' && (g.decisionGameDay ?? 0) <= ctx.gameDay) {
      const amount = n(g.grantCents);
      await moveBusiness(tx, c.id, { ...base, amountCents: amount, counterparty: p.giver, purpose: `Auszahlung Zuschuss ${p.label}`, category: 'FOERDERUNG' });
      const d = ymOf(ctx);
      // Aufwandszuschuss: mindert den Aufwand (Betriebseinnahme, ohne Umsatzsteuer)
      await addStat(tx, c.id, d.year, d.month, { opexNetCents: -amount });
      await tx.grant.update({ where: { id: g.id }, data: { status: 'PAID', paidCents: BigInt(amount), decisionGameDay: ctx.gameDay, bindingUntilDay: ctx.gameDay + 365 } });
      await sendLetter(tx, { ...base, ...sender, kind: 'BESCHEID', subject: `Auszahlung ${p.label}`, body: `Ihr Verwendungsnachweis wurde geprüft und anerkannt. ${eur(amount)} wurden auf Ihr Geschäftskonto überwiesen.${g.program === 'DIGITALBONUS' ? '\n\nZweckbindung: 12 Monate. Bei Betriebsaufgabe in diesem Zeitraum wird der Zuschuss mit 6 % Zinsen p. a. zurückgefordert.' : ''}` });
    }
  }
}

/** Rückforderung bei Einstellung des Betriebs (Insolvenz/Auflösung). */
async function reclaimGrants(tx: Tx, ctx: WorldCtx, c: Company) {
  const base = baseOf(ctx, c);
  const grants = await tx.grant.findMany({ where: { companyId: c.id, OR: [{ status: 'RUNNING' }, { status: { in: ['PAID', 'COMPLETED'] }, bindingUntilDay: { gte: ctx.gameDay } }] } });
  for (const g of grants) {
    const paid = n(g.paidCents);
    if (paid <= 0) {
      await tx.grant.update({ where: { id: g.id }, data: { status: 'REVOKED', note: 'Betrieb eingestellt' } });
      continue;
    }
    const days = Math.max(0, ctx.gameDay - (g.decisionGameDay ?? ctx.gameDay));
    const interest = g.program === 'GRUENDUNGSZUSCHUSS' ? 0 : Math.round((paid * 0.06 * days) / 365);
    const amount = paid + interest;
    // Gründungszuschuss: persönlich (Privatkonto); Digitalbonus: Forderung gegen das Unternehmen, im Insolvenzfall vom Gesellschafter nicht geschuldet
    if (g.program === 'GRUENDUNGSZUSCHUSS') await movePrivate(tx, { ...base, amountCents: -amount, counterparty: 'Agentur für Arbeit', purpose: 'Rückforderung Gründungszuschuss', category: 'FOERDERUNG' });
    else if (!isCorporation(c)) await movePrivate(tx, { ...base, amountCents: -amount, counterparty: GRANT_PROGRAMS[g.program as GrantProgram].giver, purpose: `Rückforderung ${GRANT_PROGRAMS[g.program as GrantProgram].label}`, category: 'FOERDERUNG' });
    await tx.grant.update({ where: { id: g.id }, data: { status: 'REVOKED', reclaimedCents: BigInt(amount), note: 'Rückforderung wegen Betriebseinstellung' } });
    await sendLetter(tx, { ...base, ...(g.program === 'GRUENDUNGSZUSCHUSS' ? { authority: 'ARBEITSAGENTUR' as const } : { sender: GRANT_PROGRAMS[g.program as GrantProgram].giver }), kind: 'BESCHEID', subject: `Rückforderung ${GRANT_PROGRAMS[g.program as GrantProgram].label}`, body: `Da der geförderte Betrieb eingestellt wurde, wird die Zuwendung zurückgefordert: ${eur(paid)}${interest ? ` zzgl. ${eur(interest)} Zinsen` : ''}.${g.program !== 'GRUENDUNGSZUSCHUSS' && isCorporation(c) ? ' Die Forderung wurde zur Insolvenztabelle angemeldet.' : ''}` });
  }
}

// =============================================================================
// Zahlungsunfähigkeit & Insolvenz
// =============================================================================

const ADMINISTRATORS = ['Rechtsanwältin Dr. Katrin Wollenberg', 'Rechtsanwalt Henrik Albers', 'Rechtsanwältin Sabine Tschernig', 'Rechtsanwalt Dr. Malte Feddersen', 'Rechtsanwältin Jana Oberholz'];

async function cityName(tx: Tx, c: Company) {
  if (!c.headquartersCityId) return 'Berlin-Charlottenburg';
  const ci = await tx.city.findUnique({ where: { id: c.headquartersCityId }, select: { name: true } });
  return ci?.name ?? 'Berlin-Charlottenburg';
}

async function runLiquidityCheck(tx: Tx, ctx: WorldCtx, c: Company) {
  const od = await overdueSum(tx, ctx, c);
  const st = liquidityStatus(n(c.bankBalanceCents), od.overdueCents);
  const base = baseOf(ctx, c);
  const corp = isCorporation(c);
  if (!st.illiquid) {
    if (c.illiquidSinceDay != null) {
      await tx.company.update({ where: { id: c.id }, data: { illiquidSinceDay: null, insolvencyNotice: 0 } });
      await sendLetter(tx, { ...base, sender: 'Steuerberatung (Hinweis)', kind: 'INFO', subject: 'Zahlungsfähigkeit wiederhergestellt', body: 'Ihre fälligen Verbindlichkeiten sind wieder gedeckt. Eine Insolvenzantragspflicht besteht nicht mehr.' });
    }
    return;
  }
  if (c.illiquidSinceDay == null) {
    await tx.company.update({ where: { id: c.id }, data: { illiquidSinceDay: ctx.gameDay, insolvencyNotice: 1 } });
    await sendLetter(tx, {
      ...base,
      sender: 'Steuerberatung (Hinweis)',
      kind: 'WARNUNG',
      subject: 'Achtung: Zahlungsunfähigkeit',
      body: `Fällige Verbindlichkeiten von ${eur(st.dueCents)} stehen nur ${eur(st.liquidCents)} verfügbare Mittel gegenüber (Deckungslücke ${(st.gapShareBp / 100).toFixed(0)} %). Das ist nach der Rechtsprechung in der Regel Zahlungsunfähigkeit (§ 17 InsO).\n\n${corp ? `Als Geschäftsführer einer ${c.legalForm === 'UG' ? 'UG' : 'GmbH'} müssen Sie spätestens drei Wochen nach Eintritt der Zahlungsunfähigkeit – also bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + INSOLVENCY_FILING_DEADLINE_DAYS)} – Insolvenzantrag stellen, wenn die Lücke nicht geschlossen werden kann (§ 15a InsO). Danach haften Sie persönlich für Zahlungen (§ 15b InsO), Insolvenzverschleppung ist strafbar.` : 'Als Einzelkaufmann haften Sie persönlich mit Ihrem Privatvermögen. Eine Antragspflicht besteht nicht, Gläubiger können aber selbst Insolvenzantrag stellen.'}\n\nMöglichkeiten: Einlage vom Privatkonto, Ratenzahlung vereinbaren, Kredit, Kosten senken – oder Insolvenzantrag unter „Finanzierung“.`,
    });
    return;
  }
  const since = ctx.gameDay - c.illiquidSinceDay;
  if (corp && since >= INSOLVENCY_FILING_DEADLINE_DAYS && c.insolvencyNotice < 2) {
    await tx.company.update({ where: { id: c.id }, data: { insolvencyNotice: 2 } });
    await sendLetter(tx, { ...base, sender: 'Steuerberatung (Hinweis)', kind: 'WARNUNG', subject: 'Insolvenzantragsfrist abgelaufen', body: `Ihre Gesellschaft ist seit ${since} Tagen zahlungsunfähig. Die Drei-Wochen-Frist des § 15a InsO ist abgelaufen. Jeder weitere Tag ist Insolvenzverschleppung: Sie haften persönlich für Zahlungen, die Sie jetzt noch leisten, und machen sich strafbar. Stellen Sie unverzüglich Insolvenzantrag oder schließen Sie die Lücke sofort.` });
  }
  // Fremdantrag eines Gläubigers (Finanzamt, Krankenkasse, Bank)
  if (since >= INSOLVENCY.creditorFilingAfterDays) {
    const fiscal = od.list.find((x) => x.overdue && (x.creditor === 'FINANZAMT' || x.creditor === 'KRANKENKASSE' || x.creditor === BANK));
    if (fiscal) await openInsolvency(tx, ctx, c, 'CREDITOR', fiscal.creditor === BANK ? 'die Hausbank' : fiscal.creditor === 'FINANZAMT' ? 'das Finanzamt' : 'die Krankenkasse');
  }
}

export async function fileInsolvency(tx: Tx, ctx: WorldCtx, c: Company) {
  if (c.status !== 'ACTIVE' && c.status !== 'FOUNDED') throw conflict('Für dieses Unternehmen ist kein Insolvenzantrag möglich.');
  if (await activeInsolvency(tx, c.id)) throw conflict('Es läuft bereits ein Insolvenzverfahren.');
  const od = await overdueSum(tx, ctx, c);
  const st = liquidityStatus(n(c.bankBalanceCents), od.overdueCents);
  const debts = od.list.reduce((s, x) => s + x.cents, 0);
  if (!st.illiquid && debts <= Math.max(0, n(c.bankBalanceCents))) throw conflict('Ihr Unternehmen ist weder zahlungsunfähig noch überschuldet – ein Insolvenzantrag wäre unzulässig.');
  return openInsolvency(tx, ctx, c, 'PLAYER', null);
}

async function openInsolvency(tx: Tx, ctx: WorldCtx, c: Company, by: 'PLAYER' | 'CREDITOR', creditor: string | null) {
  const corp = isCorporation(c);
  const delayed = corp && c.illiquidSinceDay != null ? Math.max(0, ctx.gameDay - c.illiquidSinceDay - INSOLVENCY_FILING_DEADLINE_DAYS) : 0;
  const admin = ADMINISTRATORS[Math.floor(seededRng('admin', c.id, ctx.gameDay)() * ADMINISTRATORS.length)];
  const report = ctx.gameDay + INSOLVENCY.preliminaryDays;
  const ic = await tx.insolvencyCase.create({ data: { worldId: ctx.worldId, companyId: c.id, memberId: c.ownerMemberId!, status: 'PRELIMINARY', filedBy: by, filedGameDay: ctx.gameDay, administrator: admin, reportGameDay: report, delayedDays: delayed } });
  // Banken kündigen bei Insolvenzantrag
  await tx.loan.updateMany({ where: { companyId: c.id, status: 'ACTIVE' }, data: { status: 'TERMINATED', terminatedGameDay: ctx.gameDay } });
  await tx.loan.updateMany({ where: { companyId: c.id, status: { in: [...OPEN_LOAN] } }, data: { status: 'REJECTED', rejectReason: 'Insolvenzantrag gestellt' } });
  const court = COURT(await cityName(tx, c));
  await sendLetter(tx, {
    ...baseOf(ctx, c),
    sender: court,
    kind: 'BESCHEID',
    subject: `Beschluss: vorläufige Insolvenzverwaltung über ${c.name}`,
    body: `${by === 'CREDITOR' ? `Auf Antrag eines Gläubigers (${creditor}) ` : 'Auf Ihren Eigenantrag '}wird zur Sicherung der Masse die vorläufige Insolvenzverwaltung angeordnet.\n\nVorläufige Insolvenzverwalterin/-verwalter: ${admin}. Verfügungen des Schuldners sind nur mit Zustimmung wirksam (§ 21 InsO). Maßnahmen der Zwangsvollstreckung werden untersagt bzw. einstweilen eingestellt.\n\nDer Geschäftsbetrieb läuft vorerst weiter. Das Gutachten zur Eröffnung wird bis ${fmtDay(ctx.gameStartDate, report)} erstellt. Die Löhne Ihrer Beschäftigten sichert für bis zu drei Monate das Insolvenzgeld der Agentur für Arbeit.`,
  });
  return { insolvency: ic, message: `Insolvenzantrag gestellt. ${admin} wurde als vorläufige Verwaltung bestellt; Gutachten bis ${fmtDay(ctx.gameStartDate, report)}.` };
}

async function massOf(tx: Tx, c: Company, includeStock: boolean) {
  const cash = Math.max(0, n(c.bankBalanceCents));
  const inv = includeStock ? await tx.inventory.findUnique({ where: { companyId: c.id } }) : null;
  const stock = Math.round(n(inv?.stockValueCents) * 0.5);
  const deposit = includeStock ? n(c.premisesDepositCents) : 0;
  const recv = await tx.customerDeal.findMany({ where: { companyId: c.id, status: 'INVOICED' }, select: { invoiceNetCents: true, invoiceVatCents: true } });
  const receivables = Math.round(recv.reduce((s, d) => s + n(d.invoiceNetCents) + n(d.invoiceVatCents), 0) * 0.8);
  return { cash, stock, deposit, receivables, total: cash + stock + deposit + receivables };
}

async function runInsolvencyCase(tx: Tx, ctx: WorldCtx, c: Company, ic: InsolvencyCase) {
  const base = baseOf(ctx, c);
  const court = COURT(await cityName(tx, c));
  if (ic.status === 'PRELIMINARY' && ic.reportGameDay <= ctx.gameDay) {
    const debts = (await debtsOf(tx, ctx, c)).reduce((s, x) => s + x.cents, 0);
    const mass = await massOf(tx, c, true);
    const costs = insolvencyCosts(mass.total);
    const quota = debts > 0 ? Math.max(0, Math.min(10000, Math.round(((mass.total - costs) / debts) * 10000))) : 10000;
    if (mass.total < costs) {
      await tx.insolvencyCase.update({ where: { id: ic.id }, data: { status: 'REJECTED_MASSE', debtsCents: BigInt(debts), massCents: BigInt(mass.total), costsCents: BigInt(costs), quotaBp: 0, closedGameDay: ctx.gameDay } });
      await sendLetter(tx, { ...base, sender: court, kind: 'BESCHEID', subject: 'Abweisung mangels Masse', body: `Das Gutachten ergibt eine Masse von ${eur(mass.total)} bei Verfahrenskosten von ${eur(costs)}. Der Antrag wird mangels Masse abgewiesen (§ 26 InsO). ${isCorporation(c) ? 'Die Gesellschaft ist damit aufgelöst und wird im Handelsregister gelöscht.' : 'Ihr Gewerbebetrieb wird abgemeldet.'}` });
      await liquidate(tx, ctx, c, { ...ic, debtsCents: BigInt(debts), massCents: BigInt(mass.total), costsCents: BigInt(costs), quotaBp: 0 }, 'mangels Masse abgewiesen');
      return;
    }
    await tx.insolvencyCase.update({ where: { id: ic.id }, data: { status: 'OPENED', openedGameDay: ctx.gameDay, planDeadlineGameDay: ctx.gameDay + INSOLVENCY.planDays, debtsCents: BigInt(debts), massCents: BigInt(mass.total), costsCents: BigInt(costs), quotaBp: quota } });
    await tx.company.update({ where: { id: c.id }, data: { status: 'INSOLVENT' } });
    await sendLetter(tx, {
      ...base,
      sender: court,
      kind: 'AUFFORDERUNG',
      subject: `Eröffnungsbeschluss – Insolvenzverfahren über ${c.name}`,
      body: `Über das Vermögen von ${c.name} wird das Insolvenzverfahren eröffnet. Insolvenzverwaltung: ${ic.administrator}.\n\nGutachten:\n• Forderungen der Gläubiger: ${eur(debts)}\n• Masse: ${eur(mass.total)} (Guthaben ${eur(mass.cash)}, Warenlager ${eur(mass.stock)}, Forderungen ${eur(mass.receivables)}, Mietkaution ${eur(mass.deposit)})\n• Verfahrenskosten: ${eur(costs)}\n• Voraussichtliche Quote bei Zerschlagung: ${(quota / 100).toFixed(1).replace('.', ',')} %\n\nDer Geschäftsbetrieb ruht. Sie können bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + INSOLVENCY.planDays)} einen Insolvenzplan vorlegen (Sanierung mit eigenem Beitrag) – sonst wird das Unternehmen abgewickelt.`,
    });
  } else if (ic.status === 'OPENED' && (ic.planDeadlineGameDay ?? 0) < ctx.gameDay) {
    await sendLetter(tx, { ...base, sender: court, kind: 'BESCHEID', subject: 'Abwicklung des Unternehmens', body: 'Es wurde kein Insolvenzplan vorgelegt. Die Insolvenzverwaltung verwertet das Vermögen und verteilt den Erlös an die Gläubiger.' });
    await liquidate(tx, ctx, c, ic, 'abgewickelt');
  } else if (ic.status === 'PLAN_VOTE' && (ic.voteGameDay ?? 0) <= ctx.gameDay) {
    const rng = seededRng('plan-vote', ic.id);
    // Gläubiger stimmen zu, wenn sie mit dem Plan besser stehen als bei der Zerschlagung (§ 245 InsO); knappe Pläne sind ein Risiko
    const better = ic.planQuotaBp >= ic.quotaBp + 200 && ic.planQuotaBp >= 1000;
    const borderline = ic.planQuotaBp >= ic.quotaBp && ic.planQuotaBp >= 500;
    const accepted = better && ic.planQuotaBp >= 2000 ? true : better ? rng() < 0.7 : borderline ? rng() < 0.35 : false;
    if (!accepted) {
      const back = n(ic.planContributionCents);
      if (back > 0) await movePrivate(tx, { ...base, amountCents: back, counterparty: ic.administrator, purpose: 'Rückzahlung Planbeitrag (Plan abgelehnt)', category: 'EINLAGE' });
      await sendLetter(tx, { ...base, sender: court, kind: 'BESCHEID', subject: 'Insolvenzplan abgelehnt', body: `Die Gläubigerversammlung hat den Insolvenzplan abgelehnt (angebotene Quote ${(ic.planQuotaBp / 100).toFixed(1).replace('.', ',')} %, bei Zerschlagung ${(ic.quotaBp / 100).toFixed(1).replace('.', ',')} %). Ihr Planbeitrag wird zurückgezahlt; das Unternehmen wird abgewickelt.` });
      await liquidate(tx, ctx, c, { ...ic, planContributionCents: 0n }, 'abgewickelt (Plan abgelehnt)');
      return;
    }
    await settleDebts(tx, ctx, c, 'Insolvenzplan');
    const cash = Math.max(0, n((await tx.company.findUniqueOrThrow({ where: { id: c.id } })).bankBalanceCents));
    if (cash > 0) await moveBusiness(tx, c.id, { ...base, amountCents: -cash, counterparty: ic.administrator, purpose: 'Quotenzahlung an die Gläubiger (Insolvenzplan)', category: 'KAPITAL' });
    await tx.company.update({ where: { id: c.id }, data: { status: 'ACTIVE', illiquidSinceDay: null, insolvencyNotice: 0, reputation: Math.max(0, c.reputation - 120) } });
    await tx.insolvencyCase.update({ where: { id: ic.id }, data: { status: 'CLOSED_PLAN', closedGameDay: ctx.gameDay } });
    await personalConsequences(tx, ctx, c, ic);
    await sendLetter(tx, { ...base, sender: court, kind: 'BESCHEID', subject: 'Insolvenzplan bestätigt – Verfahren aufgehoben', body: `Die Gläubiger haben dem Plan zugestimmt (Quote ${(ic.planQuotaBp / 100).toFixed(1).replace('.', ',')} %). Mit Ihrem Beitrag und dem Guthaben werden die Gläubiger befriedigt; die übrigen Forderungen sind erlassen (§ 227 InsO). Das Verfahren ist aufgehoben – ${c.name} arbeitet weiter. Ihr Ruf hat gelitten.` });
  }
}

/** Alle Verbindlichkeiten des Unternehmens als erledigt markieren (Quote verteilt bzw. Restschuld erlassen). */
async function settleDebts(tx: Tx, ctx: WorldCtx, c: Company, how: string) {
  await tx.taxLiability.updateMany({ where: { companyId: c.id, status: 'OPEN', payer: 'COMPANY' }, data: { status: 'CANCELLED', paidGameDay: ctx.gameDay } });
  await tx.purchaseOrder.updateMany({ where: { companyId: c.id, status: 'DELIVERED' }, data: { status: 'PAID', paidGameDay: ctx.gameDay } });
  await tx.purchaseOrder.updateMany({ where: { companyId: c.id, status: 'ORDERED' }, data: { status: 'CANCELLED' } });
  const loans = await tx.loan.findMany({ where: { companyId: c.id, status: { in: [...DEBT_LOAN] } } });
  for (const l of loans) await defaultLoan(tx, ctx, c, l, true);
  const bal = n((await tx.company.findUniqueOrThrow({ where: { id: c.id } })).bankBalanceCents);
  if (bal < 0) await moveBusiness(tx, c.id, { ...baseOf(ctx, c), amountCents: -bal, counterparty: BANK, purpose: `Ausbuchung Kontokorrent (${how})`, category: 'KAPITAL' });
}

async function liquidate(tx: Tx, ctx: WorldCtx, c: Company, ic: InsolvencyCase, how: string) {
  const base = baseOf(ctx, c);
  const corp = isCorporation(c);
  const debts = n(ic.debtsCents);
  const distributable = Math.max(0, n(ic.massCents) - n(ic.costsCents));
  const rest = Math.max(0, debts - distributable);
  await reclaimGrants(tx, ctx, c);
  await settleDebts(tx, ctx, c, 'Insolvenzverfahren');
  const cash = Math.max(0, n((await tx.company.findUniqueOrThrow({ where: { id: c.id } })).bankBalanceCents));
  if (cash > 0) await moveBusiness(tx, c.id, { ...base, amountCents: -cash, counterparty: ic.administrator, purpose: 'Übergabe an die Insolvenzmasse', category: 'KAPITAL' });
  await tx.employee.updateMany({ where: { companyId: c.id, status: { in: ['UPCOMING', 'ACTIVE', 'NOTICE'] } }, data: { status: 'LEFT' } });
  await tx.jobPosting.updateMany({ where: { companyId: c.id, status: 'OPEN' }, data: { status: 'CLOSED' } });
  await tx.website.updateMany({ where: { companyId: c.id }, data: { published: false } });
  await tx.inventory.updateMany({ where: { companyId: c.id }, data: { stockUnits: 0, stockValueCents: 0n, autoReorder: false } });
  await tx.company.update({ where: { id: c.id }, data: { status: 'DISSOLVED', illiquidSinceDay: null } });
  await tx.insolvencyCase.update({ where: { id: ic.id }, data: { status: ic.status === 'REJECTED_MASSE' || n(ic.massCents) < n(ic.costsCents) ? 'REJECTED_MASSE' : 'LIQUIDATED', closedGameDay: ctx.gameDay } });
  if (!corp && rest > 0) {
    // Einzelkaufmann: persönliche Haftung für die Restschulden
    await movePrivate(tx, { ...base, amountCents: -rest, counterparty: 'Gläubiger (Insolvenztabelle)', purpose: 'Persönliche Haftung für Restschulden des Einzelunternehmens', category: 'KAPITAL' });
  }
  await personalConsequences(tx, ctx, c, ic);
  await sendLetter(tx, {
    ...base,
    sender: COURT(await cityName(tx, c)),
    kind: 'BESCHEID',
    subject: `Verfahren beendet: ${c.name}`,
    body: `Das Unternehmen wurde ${how}. Forderungen ${eur(debts)}, verteilbare Masse ${eur(distributable)} (Quote ${debts ? ((distributable / debts) * 100).toFixed(1).replace('.', ',') : '0'} %).\n\n${corp ? `Die ${c.legalForm === 'UG' ? 'UG' : 'GmbH'} ist aufgelöst. Für die Schulden der Gesellschaft haften Sie grundsätzlich nicht persönlich – außer aus Bürgschaften und bei Insolvenzverschleppung.` : `Als Einzelkaufmann haften Sie persönlich: Die Restschulden von ${eur(rest)} wurden Ihrem Privatkonto belastet. Eine Restschuldbefreiung wäre nur über ein Privatinsolvenzverfahren möglich.`}\n\nSie können jederzeit ein neues Unternehmen gründen.`,
  });
}

/** Insolvenzverschleppung: Haftung nach § 15b InsO und Strafbefehl nach § 15a Abs. 4 InsO. */
async function personalConsequences(tx: Tx, ctx: WorldCtx, c: Company, ic: InsolvencyCase) {
  if (!isCorporation(c) || ic.delayedDays <= 0) return;
  const base = baseOf(ctx, c);
  const liability = Math.min(Math.round(n(ic.debtsCents) * Math.min(0.3, ic.delayedDays * 0.01)), 5_000_000);
  const fine = Math.min(360, 30 + ic.delayedDays) * 5_000;
  if (liability > 0) await movePrivate(tx, { ...base, amountCents: -liability, counterparty: ic.administrator, purpose: 'Haftung Geschäftsführer § 15b InsO (Zahlungen nach Insolvenzreife)', category: 'KAPITAL' });
  await movePrivate(tx, { ...base, amountCents: -fine, counterparty: 'Staatsanwaltschaft', purpose: `Geldstrafe Insolvenzverschleppung (${Math.min(360, 30 + ic.delayedDays)} Tagessätze)`, category: 'GEBUEHREN' });
  await sendLetter(tx, { ...base, sender: 'Staatsanwaltschaft', kind: 'BESCHEID', subject: 'Strafbefehl wegen Insolvenzverschleppung', body: `Sie haben den Insolvenzantrag ${ic.delayedDays} Tage nach Ablauf der Drei-Wochen-Frist gestellt (§ 15a InsO). Gegen Sie wird eine Geldstrafe von ${eur(fine)} festgesetzt.${liability ? `\n\nDie Insolvenzverwaltung nimmt Sie zudem für Zahlungen nach Eintritt der Insolvenzreife persönlich in Anspruch: ${eur(liability)} (§ 15b InsO).` : ''}` });
}

export async function submitInsolvencyPlan(tx: Tx, ctx: WorldCtx, c: Company, contributionCents: number) {
  const ic = await activeInsolvency(tx, c.id);
  if (!ic || ic.status !== 'OPENED') throw conflict('Ein Insolvenzplan kann nur im eröffneten Verfahren vorgelegt werden.');
  if ((ic.planDeadlineGameDay ?? 0) < ctx.gameDay) throw conflict('Die Frist für den Insolvenzplan ist abgelaufen.');
  if (contributionCents > 0) {
    const ok = await tryDebitPrivate(tx, { ...baseOf(ctx, c), amountCents: -contributionCents, counterparty: ic.administrator, purpose: 'Planbeitrag Insolvenzplan (Treuhand)', category: 'EINLAGE' });
    if (!ok) throw conflict('Ihr Privatkonto deckt den Planbeitrag nicht.');
  }
  const mass = await massOf(tx, c, false);
  const debts = n(ic.debtsCents);
  const planQuota = debts > 0 ? Math.max(0, Math.min(10000, Math.round(((mass.total + contributionCents - n(ic.costsCents)) / debts) * 10000))) : 10000;
  await tx.insolvencyCase.update({ where: { id: ic.id }, data: { status: 'PLAN_VOTE', planContributionCents: BigInt(contributionCents), planQuotaBp: planQuota, voteGameDay: ctx.gameDay + INSOLVENCY.voteDays } });
  return `Insolvenzplan vorgelegt: Quote ${(planQuota / 100).toFixed(1).replace('.', ',')} % (Zerschlagung: ${(ic.quotaBp / 100).toFixed(1).replace('.', ',')} %). Abstimmung der Gläubiger am ${fmtDay(ctx.gameStartDate, ctx.gameDay + INSOLVENCY.voteDays)}.`;
}

export async function consentLiquidation(tx: Tx, ctx: WorldCtx, c: Company) {
  const ic = await activeInsolvency(tx, c.id);
  if (!ic || ic.status !== 'OPENED') throw conflict('Nur im eröffneten Verfahren möglich.');
  await liquidate(tx, ctx, c, ic, 'abgewickelt');
  return 'Das Unternehmen wird abgewickelt. Sie können danach ein neues Unternehmen gründen.';
}

// =============================================================================
// Tageslauf
// =============================================================================

export async function runFinanceDay(tx: Tx, ctx: WorldCtx) {
  const firstOfMonth = ymOf(ctx).day === 1;
  const companies = await tx.company.findMany({ where: { worldId: ctx.worldId, isNpc: false, status: { in: ['FOUNDED', 'ACTIVE', 'INSOLVENT'] }, ownerMemberId: { not: null } } });
  for (const c of companies) {
    const ic = await activeInsolvency(tx, c.id);
    if (ic) {
      await runInsolvencyCase(tx, ctx, c, ic);
      continue;
    }
    if (c.status === 'INSOLVENT') continue;
    await processLoanApplications(tx, ctx, c);
    if (firstOfMonth) await runLoanMonth(tx, ctx, c);
    await runLoanDefaults(tx, ctx, c);
    await runGrantsDay(tx, ctx, c, firstOfMonth);
    const fresh = await tx.company.findUniqueOrThrow({ where: { id: c.id } });
    if (fresh.status === 'ACTIVE') await runLiquidityCheck(tx, ctx, fresh);
  }
}

// =============================================================================
// DTO
// =============================================================================

function loanDto(l: Loan): LoanDto {
  return {
    id: l.id,
    kind: l.kind as LoanDto['kind'],
    purpose: l.purpose,
    lenderName: l.lenderName,
    status: l.status as LoanDto['status'],
    requestedCents: n(l.requestedCents),
    principalCents: n(l.principalCents),
    outstandingCents: n(l.outstandingCents),
    interestRateBp: l.interestRateBp,
    termMonths: l.termMonths,
    graceMonths: l.graceMonths,
    monthlyPaymentCents: n(l.monthlyPaymentCents),
    collateralCents: n(l.collateralCents),
    personalGuarantee: l.personalGuarantee,
    requestedGameDay: l.requestedGameDay,
    interviewGameDay: l.interviewGameDay,
    decisionGameDay: l.decisionGameDay,
    offerValidUntil: l.offerValidUntil,
    startGameDay: l.startGameDay,
    paidMonths: l.paidMonths,
    arrearsCents: n(l.arrearsCents),
    missedPayments: l.missedPayments,
    terminatedGameDay: l.terminatedGameDay,
    score: l.score,
    rating: l.rating,
    reasons: (l.reasons as LoanDto['reasons'] | null) ?? [],
    answers: (l.answers as Record<string, string> | null) ?? null,
    rejectReason: l.rejectReason,
  };
}

function grantDto(g: Grant): GrantDto {
  return {
    id: g.id,
    program: g.program as GrantDto['program'],
    status: g.status as GrantDto['status'],
    measure: g.measure,
    plannedCents: n(g.plannedCents),
    spentCents: n(g.spentCents),
    grantCents: n(g.grantCents),
    paidCents: n(g.paidCents),
    reclaimedCents: n(g.reclaimedCents),
    appliedGameDay: g.appliedGameDay,
    decisionGameDay: g.decisionGameDay,
    deadlineGameDay: g.deadlineGameDay,
    implementedGameDay: g.implementedGameDay,
    note: g.note,
  };
}

function insolvencyDto(i: InsolvencyCase): InsolvencyDto {
  return {
    id: i.id,
    status: i.status as InsolvencyDto['status'],
    filedBy: i.filedBy as InsolvencyDto['filedBy'],
    filedGameDay: i.filedGameDay,
    administrator: i.administrator,
    reportGameDay: i.reportGameDay,
    openedGameDay: i.openedGameDay,
    planDeadlineGameDay: i.planDeadlineGameDay,
    voteGameDay: i.voteGameDay,
    closedGameDay: i.closedGameDay,
    debtsCents: n(i.debtsCents),
    massCents: n(i.massCents),
    costsCents: n(i.costsCents),
    quotaBp: i.quotaBp,
    planContributionCents: n(i.planContributionCents),
    planQuotaBp: i.planQuotaBp,
    delayedDays: i.delayedDays,
    note: i.note,
  };
}

export async function financeDto(tx: Tx, ctx: WorldCtx, c: Company): Promise<FinanceDto> {
  const fig = await recentFigures(tx, ctx, c);
  const sav = await savingsOf(tx, c.ownerMemberId!);
  const od = await overdueSum(tx, ctx, c);
  const st = liquidityStatus(n(c.bankBalanceCents), od.overdueCents);
  const loans = await tx.loan.findMany({ where: { companyId: c.id }, orderBy: { requestedGameDay: 'desc' }, take: 20 });
  const grants = await tx.grant.findMany({ where: { companyId: c.id }, orderBy: { appliedGameDay: 'desc' }, take: 20 });
  const ic = await tx.insolvencyCase.findFirst({ where: { companyId: c.id }, orderBy: { filedGameDay: 'desc' } });
  const corp = isCorporation(c);
  return {
    legalForm: c.legalForm,
    monthsOperating: monthsOperating(ctx, c),
    avgRevenueCents: fig.avgRevenueCents,
    avgProfitCents: fig.avgProfitCents,
    businessBalanceCents: n(c.bankBalanceCents),
    privateBalanceCents: n(sav?.balanceCents),
    shareCapitalCents: n(c.shareCapitalCents),
    overdueCount: od.overdueCount,
    schufaNegative: !!sav?.schufaNegative,
    loans: loans.map(loanDto),
    otherLoanPaymentCents: await monthlyLoanPayments(tx, c.id),
    grants: grants.map(grantDto),
    gzEligibleUntil: c.operatingSinceDay != null ? c.operatingSinceDay + GRUENDUNGSZUSCHUSS.applyWithinDays : null,
    liquidity: st,
    illiquidSinceDay: c.illiquidSinceDay,
    filingDeadlineDay: corp && c.illiquidSinceDay != null ? c.illiquidSinceDay + INSOLVENCY_FILING_DEADLINE_DAYS : null,
    obligedToFile: corp && c.illiquidSinceDay != null,
    debts: od.list.map((d) => ({ label: d.label, cents: d.cents, overdue: d.overdue })),
    insolvency: ic ? insolvencyDto(ic) : null,
  };
}

/** Zähler für Navigation/Cockpit. */
export async function financeAlerts(tx: Tx, c: Company) {
  const [interviews, offered, grantTodo, ic] = await Promise.all([
    tx.loan.findMany({ where: { companyId: c.id, status: 'INTERVIEW' }, select: { answers: true } }),
    tx.loan.count({ where: { companyId: c.id, status: { in: ['OFFERED', 'TERMINATED'] } } }),
    tx.grant.count({ where: { companyId: c.id, status: { in: ['APPROVED', 'IMPLEMENTED'] } } }),
    activeInsolvency(tx, c.id),
  ]);
  return { count: interviews.filter((l) => !l.answers).length + offered + grantTodo + (ic?.status === 'OPENED' ? 1 : 0) + (c.illiquidSinceDay != null && !ic ? 1 : 0), insolvencyStatus: ic?.status ?? null };
}
