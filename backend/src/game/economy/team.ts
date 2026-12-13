/**
 * Personal: Stellenanzeigen, Bewerbungen, Vorstellungsgespräche, Verträge, Lohnabrechnung,
 * Krankheit, Stimmung, Kündigung. Betriebsnummer und Berufsgenossenschaft als Behördenwege.
 */
import {
  CHANNELS,
  CONTRACTS,
  INTERVIEW_QUESTIONS,
  MIN_WAGE_HOUR_CENTS,
  MINIJOB_LIMIT_CENTS,
  MONTH_NAMES,
  ROLES,
  applicantRate,
  capacityPerDay,
  contractSalaryCents,
  interviewInsight,
  marketSalaryCents,
  maybeApplicant,
  moraleDrift,
  noticePeriodDays,
  payslip,
  respondToJobOffer,
  seededRng,
  teamEffects,
  traitInfo,
  workplacesFor,
  type ApplicantDto,
  type ContractType,
  type EmployeeDto,
  type EmployeeRole,
  type HiringChannel,
  type InterviewQuestion,
  type JobPostingDto,
  type PremisesKind,
  type TeamDto,
  type TeamMember,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import type { Applicant, Company, Employee } from '../../generated/prisma/client.js';
import { badRequest, conflict, notFound } from '../../http/errors.js';
import { createCase } from './cases.js';
import { addStat, city, eur, fmtDay, gameDate, moveBusiness, n, sendLetter, tryDebitBusiness } from './core.js';
import { addLiability, type WorldCtx } from './taxes.js';

type LogEntry = ApplicantDto['log'][number];
const asLog = (v: unknown): LogEntry[] => (Array.isArray(v) ? (v as LogEntry[]) : []);
const asNotes = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);

export const WORKING_STATUSES = ['ACTIVE', 'NOTICE'] as const;

export function workplacesOf(c: Pick<Company, 'premisesKind' | 'premisesSqm' | 'workplacesBonus'>) {
  return workplacesFor(c.premisesKind as PremisesKind, c.premisesSqm) + c.workplacesBonus;
}

export function toTeamMember(e: Employee, gameDay: number): TeamMember {
  return { role: e.role as EmployeeRole, contract: e.contract as ContractType, skill: e.skill, morale: e.morale, absent: e.sickUntilGameDay != null && e.sickUntilGameDay >= gameDay };
}

/** Teamwirkung eines Unternehmens am heutigen Tag. */
export async function teamFor(tx: Tx, c: Pick<Company, 'id' | 'premisesKind' | 'premisesSqm' | 'workplacesBonus'>, gameDay: number) {
  const staff = await tx.employee.findMany({ where: { companyId: c.id, status: { in: [...WORKING_STATUSES] } } });
  return { staff, effects: teamEffects(staff.map((e) => toTeamMember(e, gameDay)), workplacesOf(c)) };
}

// ---------------------------------------------------------------------------
// Tageslauf
// ---------------------------------------------------------------------------

export async function runTeamDay(tx: Tx, ctx: WorldCtx, c: Company) {
  if (!c.ownerMemberId) return;
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId, companyId: c.id, gameDay: ctx.gameDay };
  const cityInfo = await city(c.headquartersCityId);

  // 1) Stellenanzeigen: Bewerbungen, Ablauf
  const postings = await tx.jobPosting.findMany({ where: { companyId: c.id, status: 'OPEN' } });
  for (const p of postings) {
    if (p.closesGameDay < ctx.gameDay) {
      await tx.jobPosting.update({ where: { id: p.id }, data: { status: 'CLOSED' } });
      continue;
    }
    const market = marketSalaryCents(p.role as EmployeeRole, c.industryId, cityInfo.wageIndex);
    const rate = applicantRate(p.channel as HiringChannel, n(p.salaryCents), market, c.reputation, cityInfo.population);
    const a = maybeApplicant(p.id, ctx.gameDay, p.channel as HiringChannel, p.role as EmployeeRole, n(p.salaryCents), market, rate);
    if (!a) continue;
    await tx.applicant.create({
      data: {
        worldId: ctx.worldId,
        companyId: c.id,
        postingId: p.id,
        name: a.name,
        age: a.age,
        degree: a.degree,
        experienceYears: a.experienceYears,
        skill: a.skill,
        trait: a.trait,
        salaryWishCents: BigInt(a.salaryWishCents),
        noticeDays: a.noticeDays,
        estLow: a.cvLow,
        estHigh: a.cvHigh,
        appliedGameDay: ctx.gameDay,
        expiresGameDay: ctx.gameDay + a.patienceDays,
        log: [{ by: 'APPLICANT', gameDay: ctx.gameDay, text: `Bewerbung als ${p.title}: ${a.degree}, ${a.experienceYears} Jahre Berufserfahrung, verfügbar ${a.noticeDays ? `nach ${a.noticeDays} Tagen Kündigungsfrist` : 'sofort'}.` }],
      },
    });
    await tx.jobPosting.update({ where: { id: p.id }, data: { applicantsCount: { increment: 1 } } });
  }

  // 2) Bewerber, die zu lange warten, springen ab
  const stale = await tx.applicant.findMany({ where: { companyId: c.id, status: { in: ['NEW', 'INTERVIEWED', 'OFFERED'] }, expiresGameDay: { lt: ctx.gameDay } } });
  for (const a of stale) {
    await tx.applicant.update({ where: { id: a.id }, data: { status: 'WITHDRAWN', log: [...asLog(a.log), { by: 'APPLICANT', gameDay: ctx.gameDay, text: 'Ich habe mich inzwischen für eine andere Stelle entschieden.' }] } });
  }

  // 3) Arbeitsbeginn, Krankheit, Austritt
  const staff = await tx.employee.findMany({ where: { companyId: c.id, status: { in: ['UPCOMING', 'ACTIVE', 'NOTICE'] } } });
  for (const e of staff) {
    if (e.status === 'UPCOMING' && e.startGameDay <= ctx.gameDay) {
      if (!c.employerNumber) {
        await tx.employee.update({ where: { id: e.id }, data: { startGameDay: ctx.gameDay + 1 } });
        continue;
      }
      await tx.employee.update({ where: { id: e.id }, data: { status: 'ACTIVE' } });
      await sendLetter(tx, { ...base, sender: 'Lohnbüro', kind: 'INFO', subject: `Arbeitsbeginn: ${e.name}`, body: `${e.name} hat heute als ${ROLES[e.role as EmployeeRole].label} (${CONTRACTS[e.contract as ContractType].label}) angefangen.\n\nDie Anmeldung zur Sozialversicherung wurde mit der Betriebsnummer ${c.employerNumber} übermittelt. Probezeit bis ${fmtDay(ctx.gameStartDate, e.probationEndGameDay)}.` });
      if (!c.bgRegistered) {
        const open = await tx.authorityCase.findFirst({ where: { companyId: c.id, kind: 'BG_ANMELDUNG', status: { in: ['WAITING_PLAYER', 'OVERDUE', 'PROCESSING'] } } });
        if (!open) {
          await createCase(tx, ctx, { memberId: c.ownerMemberId, companyId: c.id, authority: 'BERUFSGENOSSENSCHAFT', kind: 'BG_ANMELDUNG', title: 'Anmeldung bei der Berufsgenossenschaft (Unfallversicherung)', status: 'WAITING_PLAYER', dueGameDay: ctx.gameDay + 7 });
          await sendLetter(tx, { ...base, authority: 'BERUFSGENOSSENSCHAFT', kind: 'AUFFORDERUNG', subject: 'Anmeldung als Arbeitgeber innerhalb einer Woche', body: `Mit der Beschäftigung von Mitarbeitern ist ${c.name} binnen einer Woche bei der zuständigen Berufsgenossenschaft anzumelden (§ 192 SGB VII). Bitte holen Sie die Anmeldung unter „Behörden“ nach.\n\nBei Versäumnis droht ein Bußgeld.` });
        }
      }
      continue;
    }
    if (e.status === 'NOTICE' && e.endGameDay != null && e.endGameDay <= ctx.gameDay) {
      await tx.employee.update({ where: { id: e.id }, data: { status: 'LEFT' } });
      await sendLetter(tx, { ...base, sender: 'Lohnbüro', kind: 'INFO', subject: `Austritt: ${e.name}`, body: `${e.name} hat das Unternehmen heute verlassen. Die Abmeldung bei der Sozialversicherung erfolgt mit der nächsten Lohnabrechnung. Arbeitszeugnis und Arbeitspapiere wurden ausgehändigt.` });
      continue;
    }
    if (e.status !== 'UPCOMING' && (e.sickUntilGameDay == null || e.sickUntilGameDay < ctx.gameDay)) {
      const rng = seededRng('sick', e.id, ctx.gameDay);
      if (rng() < 0.011 * traitInfo(e.trait).sick) {
        const days = 1 + Math.floor(Math.pow(rng(), 2) * 12);
        await tx.employee.update({ where: { id: e.id }, data: { sickUntilGameDay: ctx.gameDay + days - 1, sickDaysYear: { increment: days } } });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Lohnabrechnung (Monatsanfang für den Vormonat)
// ---------------------------------------------------------------------------

export async function runPayroll(tx: Tx, ctx: WorldCtx, c: Company): Promise<{ opex: number }> {
  if (!c.ownerMemberId) return { opex: 0 };
  const date = gameDate(ctx.gameStartDate, ctx.gameDay);
  const prevEnd = ctx.gameDay - 1;
  const pd = gameDate(ctx.gameStartDate, prevEnd);
  const daysInPrev = pd.day;
  const prevStart = prevEnd - daysInPrev + 1;
  const label = `${MONTH_NAMES[pd.month - 1]} ${pd.year}`;
  const emps = await tx.employee.findMany({ where: { companyId: c.id, OR: [{ status: { in: ['ACTIVE', 'NOTICE'] } }, { status: 'LEFT', endGameDay: { gte: prevStart } }] } });
  let gross = 0;
  let net = 0;
  let wageTax = 0;
  let social = 0;
  let minijob = 0;
  let bg = 0;
  let employerSocial = 0;
  let count = 0;
  for (const e of emps) {
    const from = Math.max(e.startGameDay, prevStart);
    const to = Math.min(e.endGameDay != null ? e.endGameDay - 1 : prevEnd, prevEnd);
    const days = to - from + 1;
    if (days <= 0) continue;
    const g = Math.round((n(e.salaryCents) * days) / daysInPrev);
    const s = payslip(g, e.contract as ContractType);
    count++;
    gross += s.grossCents;
    net += s.netCents;
    wageTax += s.wageTaxCents;
    bg += s.bgCents;
    employerSocial += s.employerSocialCents;
    if (e.contract === 'MINIJOB') minijob += s.socialToFundCents;
    else social += s.socialToFundCents;
  }
  if (count === 0) return { opex: 0 };
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay };
  await moveBusiness(tx, c.id, { ...base, amountCents: -net, counterparty: 'Mitarbeiter (Sammelüberweisung)', purpose: `Nettolöhne ${label} (${count} Beschäftigte)`, category: 'PERSONAL' });
  if (social > 0) await moveBusiness(tx, c.id, { ...base, amountCents: -social, counterparty: 'Krankenkassen (Einzugsstellen)', purpose: `Gesamtsozialversicherungsbeiträge ${label}`, category: 'PERSONAL' });
  if (minijob > 0) await moveBusiness(tx, c.id, { ...base, amountCents: -minijob, counterparty: 'Minijob-Zentrale', purpose: `Pauschalabgaben Minijobs ${label}`, category: 'PERSONAL' });
  if (bg > 0) await moveBusiness(tx, c.id, { ...base, amountCents: -bg, counterparty: 'Berufsgenossenschaft', purpose: `Beitragsvorschuss Unfallversicherung ${label}`, category: 'PERSONAL' });
  if (wageTax > 0) {
    await addLiability(tx, ctx, c, { kind: 'TAX', taxType: 'LOHNSTEUER', label: `Lohnsteuer ${label}`, amountCents: wageTax, dueGameDay: ctx.gameDay + 9, taxYear: pd.year });
  }
  const cost = gross + employerSocial;
  await addStat(tx, c.id, date.year, date.month, { opexNetCents: cost, personnelCents: cost });
  await sendLetter(tx, {
    ...base,
    companyId: c.id,
    sender: 'Lohnbüro',
    kind: 'INFO',
    subject: `Lohnabrechnung ${label}`,
    body: `Lohnabrechnung ${label} für ${count} Beschäftigte:\n\nBruttolöhne: ${eur(gross)}\nArbeitgeberanteile (SV, Umlagen, BG): ${eur(employerSocial)}\n= Personalkosten gesamt: ${eur(cost)}\n\nAusgezahlt (netto): ${eur(net)}\nSozialversicherung an Krankenkassen: ${eur(social)}${minijob ? `\nMinijob-Zentrale: ${eur(minijob)}` : ''}\nLohnsteuer (Anmeldung übermittelt, fällig ${fmtDay(ctx.gameStartDate, ctx.gameDay + 9)}): ${eur(wageTax)}`,
  });
  return { opex: cost };
}

/** Monatliche Stimmung: Gehalt, Auslastung, Charakter. Niedrige Stimmung führt zu Kündigungen. */
export async function runMoraleMonth(tx: Tx, ctx: WorldCtx, c: Company, utilization: number) {
  if (!c.ownerMemberId) return;
  const cityInfo = await city(c.headquartersCityId);
  const emps = await tx.employee.findMany({ where: { companyId: c.id, status: 'ACTIVE' } });
  for (const e of emps) {
    const market = marketSalaryCents(e.role as EmployeeRole, c.industryId, cityInfo.wageIndex);
    const morale = Math.max(0, Math.min(100, e.morale + moraleDrift(n(e.salaryCents), market, e.contract as ContractType, utilization, e.trait)));
    const rng = seededRng('quit', e.id, ctx.gameDay);
    if (morale < 30 && rng() < 0.4) {
      const years = (ctx.gameDay - e.startGameDay) / 365;
      const end = ctx.gameDay + noticePeriodDays(ctx.gameDay < e.probationEndGameDay, years);
      await tx.employee.update({ where: { id: e.id }, data: { morale, status: 'NOTICE', endGameDay: end, leaveReason: 'Eigenkündigung (unzufrieden)' } });
      await sendLetter(tx, { worldId: ctx.worldId, memberId: c.ownerMemberId, companyId: c.id, gameDay: ctx.gameDay, sender: e.name, kind: 'WARNUNG', subject: `Kündigung des Arbeitsverhältnisses – ${e.name}`, body: `Hiermit kündige ich mein Arbeitsverhältnis fristgerecht zum ${fmtDay(ctx.gameStartDate, end)}.\n\nIch habe mich in letzter Zeit nicht mehr wohlgefühlt (Gehalt und Arbeitsbelastung). Vielen Dank für die gemeinsame Zeit.\n\n${e.name}` });
      continue;
    }
    await tx.employee.update({ where: { id: e.id }, data: { morale } });
  }
}

/** Grobe Auslastung aus den Monatswerten (Nachfrage im Verhältnis zur Kapazität). */
export function utilizationOf(demandUnits: number, industryId: string, capFactor: number) {
  const cap = capacityPerDay(industryId) * capFactor * 26;
  return cap > 0 ? demandUnits / cap : 0;
}

// ---------------------------------------------------------------------------
// Spieleraktionen
// ---------------------------------------------------------------------------

async function ensureEmployerNumber(tx: Tx, ctx: WorldCtx, c: Company) {
  if (c.employerNumber) return;
  const open = await tx.authorityCase.findFirst({ where: { companyId: c.id, kind: 'BETRIEBSNUMMER', status: { in: ['PROCESSING', 'WAITING_PLAYER'] } } });
  if (open) return;
  await createCase(tx, ctx, { memberId: c.ownerMemberId!, companyId: c.id, authority: 'ARBEITSAGENTUR', kind: 'BETRIEBSNUMMER', title: 'Betriebsnummer für Arbeitgeber', status: 'PROCESSING', resolveIn: [2, 5] });
  await sendLetter(tx, { worldId: ctx.worldId, memberId: c.ownerMemberId!, companyId: c.id, gameDay: ctx.gameDay, authority: 'ARBEITSAGENTUR', kind: 'INFO', subject: 'Eingangsbestätigung: Antrag auf Betriebsnummer', body: `Ihr Antrag auf Zuteilung einer Betriebsnummer für ${c.name} ist eingegangen. Die Bearbeitung dauert in der Regel 2–5 Werktage.\n\nOhne Betriebsnummer können neue Beschäftigte nicht zur Sozialversicherung angemeldet werden – ein Arbeitsbeginn verschiebt sich dann.` });
}

export async function createPosting(tx: Tx, ctx: WorldCtx, c: Company, input: { role: EmployeeRole; contract: ContractType; channel: HiringChannel; salaryCents: number; title: string }) {
  if (c.status !== 'ACTIVE' && c.status !== 'FOUNDED') throw conflict('Stellen kann nur ein gegründetes Unternehmen ausschreiben.');
  const open = await tx.jobPosting.count({ where: { companyId: c.id, status: 'OPEN' } });
  if (open >= 4) throw conflict('Höchstens 4 Stellenanzeigen gleichzeitig.');
  checkSalary(input.salaryCents, input.contract);
  const ch = CHANNELS[input.channel];
  if (ch.costNetCents > 0) {
    const gross = Math.round(ch.costNetCents * 1.19);
    const ok = await tryDebitBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay, amountCents: -gross, counterparty: 'Jobportal', purpose: `Stellenanzeige „${input.title}“ (30 Tage)`, category: 'PERSONAL' });
    if (!ok) throw badRequest(`Das Geschäftskonto reicht für die Anzeige nicht aus (${eur(gross)}).`);
    const d = gameDate(ctx.gameStartDate, ctx.gameDay);
    const deductible = !c.kleinunternehmer;
    await addStat(tx, c.id, d.year, d.month, { opexNetCents: deductible ? ch.costNetCents : gross, vatInCents: deductible ? gross - ch.costNetCents : 0 });
  }
  await ensureEmployerNumber(tx, ctx, c);
  return tx.jobPosting.create({
    data: { worldId: ctx.worldId, companyId: c.id, role: input.role, contract: input.contract, channel: input.channel, salaryCents: BigInt(input.salaryCents), title: input.title, createdGameDay: ctx.gameDay, closesGameDay: ctx.gameDay + 30 },
  });
}

function checkSalary(fullTimeCents: number, contract: ContractType) {
  // Mindestlohn: Vollzeitäquivalent bei 173,3 Std./Monat
  const minFull = Math.round(MIN_WAGE_HOUR_CENTS * 173.3);
  if (fullTimeCents < minFull) throw badRequest(`Das Gehalt liegt unter dem gesetzlichen Mindestlohn (12,82 €/Std. = ${eur(minFull)} brutto in Vollzeit).`);
  if (contract === 'MINIJOB' && contractSalaryCents(fullTimeCents, 'MINIJOB') > MINIJOB_LIMIT_CENTS) throw badRequest('Ein Minijob darf höchstens 556 € im Monat bringen.');
}

export async function closePosting(tx: Tx, c: Company, id: string) {
  const p = await tx.jobPosting.findFirst({ where: { id, companyId: c.id } });
  if (!p) throw notFound('Anzeige nicht gefunden.');
  await tx.jobPosting.update({ where: { id }, data: { status: 'CLOSED' } });
}

async function applicantOf(tx: Tx, c: Company, id: string) {
  const a = await tx.applicant.findFirst({ where: { id, companyId: c.id }, include: { posting: true } });
  if (!a) throw notFound('Bewerbung nicht gefunden.');
  return a;
}

export async function interview(tx: Tx, ctx: WorldCtx, c: Company, id: string, questions: InterviewQuestion[]) {
  const a = await applicantOf(tx, c, id);
  if (a.status !== 'NEW') throw conflict('Mit dieser Person wurde bereits gesprochen.');
  const q = [...new Set(questions)];
  const r = interviewInsight({ skill: a.skill, trait: a.trait, salaryWishCents: n(a.salaryWishCents) }, q, a.id);
  const text = `Vorstellungsgespräch: ${q.map((x) => INTERVIEW_QUESTIONS[x]).join(', ')}.`;
  return tx.applicant.update({
    where: { id },
    data: {
      status: 'INTERVIEWED',
      interviewed: true,
      estLow: r.low,
      estHigh: r.high,
      wishKnown: r.revealWish,
      notes: r.notes,
      expiresGameDay: Math.max(a.expiresGameDay, ctx.gameDay + 7),
      log: [...asLog(a.log), { by: 'PLAYER', gameDay: ctx.gameDay, text }, { by: 'SYSTEM', gameDay: ctx.gameDay, text: r.notes.join(' ') }],
    },
  });
}

export async function offer(tx: Tx, ctx: WorldCtx, c: Company, id: string, salaryCents: number, contract: ContractType) {
  const a = await applicantOf(tx, c, id);
  if (!['NEW', 'INTERVIEWED', 'OFFERED'].includes(a.status)) throw conflict('Diese Bewerbung ist abgeschlossen.');
  if (a.status === 'OFFERED' && a.offerRound >= 2) throw conflict('Es wurde bereits ein letztes Angebot gemacht.');
  checkSalary(salaryCents, contract);
  const round = a.status === 'OFFERED' ? 1 : 0;
  const res = respondToJobOffer({ salaryWishCents: n(a.salaryWishCents), trait: a.trait }, salaryCents, round, a.id);
  const log = [...asLog(a.log), { by: 'PLAYER' as const, gameDay: ctx.gameDay, text: `Angebot: ${CONTRACTS[contract].label}, ${eur(salaryCents)} brutto (Vollzeit), Monatsgehalt ${eur(contractSalaryCents(salaryCents, contract))}.` }, { by: 'APPLICANT' as const, gameDay: ctx.gameDay, text: res.text }];
  if (res.result === 'ACCEPT') {
    await tx.applicant.update({ where: { id }, data: { log, offerSalaryCents: BigInt(salaryCents), offerContract: contract, offerRound: round + 1 } });
    return hire(tx, ctx, c, a, salaryCents, contract);
  }
  if (res.result === 'COUNTER') {
    await tx.applicant.update({ where: { id }, data: { status: 'OFFERED', counterCents: BigInt(res.counterCents!), offerSalaryCents: BigInt(salaryCents), offerContract: contract, offerRound: round + 1, wishKnown: true, log, expiresGameDay: Math.max(a.expiresGameDay, ctx.gameDay + 5) } });
    return { result: 'COUNTER' as const, message: res.text };
  }
  await tx.applicant.update({ where: { id }, data: { status: 'WITHDRAWN', log } });
  return { result: 'DECLINE' as const, message: res.text };
}

export async function acceptCounter(tx: Tx, ctx: WorldCtx, c: Company, id: string) {
  const a = await applicantOf(tx, c, id);
  if (a.status !== 'OFFERED' || a.counterCents == null) throw conflict('Es liegt keine Gegenforderung vor.');
  const contract = (a.offerContract ?? a.posting.contract) as ContractType;
  await tx.applicant.update({ where: { id }, data: { log: [...asLog(a.log), { by: 'PLAYER', gameDay: ctx.gameDay, text: `Einverstanden: ${eur(n(a.counterCents))} brutto (Vollzeit).` }] } });
  return hire(tx, ctx, c, a, n(a.counterCents), contract);
}

export async function rejectApplicant(tx: Tx, ctx: WorldCtx, c: Company, id: string) {
  const a = await applicantOf(tx, c, id);
  if (['HIRED', 'REJECTED', 'WITHDRAWN'].includes(a.status)) throw conflict('Diese Bewerbung ist bereits abgeschlossen.');
  await tx.applicant.update({ where: { id }, data: { status: 'REJECTED', log: [...asLog(a.log), { by: 'PLAYER', gameDay: ctx.gameDay, text: 'Absage versendet.' }] } });
}

async function hire(tx: Tx, ctx: WorldCtx, c: Company, a: Applicant & { posting: { role: string; channel: string; title: string } }, fullTimeCents: number, contract: ContractType) {
  const salary = contractSalaryCents(fullTimeCents, contract);
  const start = ctx.gameDay + Math.max(3, a.noticeDays);
  const e = await tx.employee.create({
    data: {
      worldId: ctx.worldId,
      companyId: c.id,
      name: a.name,
      age: a.age,
      role: a.posting.role,
      contract,
      skill: a.skill,
      trait: a.trait,
      salaryCents: BigInt(salary),
      morale: 70 + Math.round(Math.max(-10, Math.min(15, (fullTimeCents / Math.max(1, n(a.salaryWishCents)) - 1) * 60))),
      hiredGameDay: ctx.gameDay,
      startGameDay: start,
      probationEndGameDay: start + 182,
    },
  });
  await tx.applicant.update({ where: { id: a.id }, data: { status: 'HIRED' } });
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay };
  // Personalberatung: Honorar bei Einstellung
  const fee = CHANNELS[a.posting.channel as HiringChannel].feeOnHireBp;
  if (fee > 0) {
    const net = Math.round((salary * 12 * fee) / 10000 / 100) * 100;
    const gross = Math.round(net * 1.19);
    await moveBusiness(tx, c.id, { ...base, amountCents: -gross, counterparty: 'Personalberatung', purpose: `Vermittlungshonorar ${a.name}`, category: 'PERSONAL' });
    const d = gameDate(ctx.gameStartDate, ctx.gameDay);
    await addStat(tx, c.id, d.year, d.month, { opexNetCents: c.kleinunternehmer ? gross : net, vatInCents: c.kleinunternehmer ? 0 : gross - net });
  }
  await sendLetter(tx, { ...base, companyId: c.id, sender: 'Lohnbüro', kind: 'INFO', subject: `Arbeitsvertrag unterschrieben: ${a.name}`, body: `${a.name} hat den Arbeitsvertrag als ${a.posting.title} unterschrieben.\n\nVertrag: ${CONTRACTS[contract].label}, ${eur(salary)} brutto im Monat\nArbeitsbeginn: ${fmtDay(ctx.gameStartDate, start)}\nProbezeit: 6 Monate (Kündigungsfrist 2 Wochen)\n\nArbeitgeberkosten laut Lohnrechner: ca. ${eur(payslip(salary, contract).totalCostCents)} im Monat.${c.employerNumber ? '' : '\n\nAchtung: Die Betriebsnummer liegt noch nicht vor. Ohne sie verschiebt sich der Arbeitsbeginn.'}` });
  await tx.jobPosting.updateMany({ where: { id: a.postingId, status: 'OPEN' }, data: { status: 'CLOSED' } });
  return { result: 'HIRED' as const, message: `${a.name} hat zugesagt und beginnt am ${fmtDay(ctx.gameStartDate, start)}.`, employeeId: e.id };
}

export async function terminate(tx: Tx, ctx: WorldCtx, c: Company, id: string) {
  const e = await tx.employee.findFirst({ where: { id, companyId: c.id } });
  if (!e) throw notFound('Mitarbeiter nicht gefunden.');
  if (e.status === 'LEFT' || e.status === 'NOTICE') throw conflict('Das Arbeitsverhältnis endet bereits.');
  if (e.status === 'UPCOMING') {
    await tx.employee.update({ where: { id }, data: { status: 'LEFT', endGameDay: ctx.gameDay, leaveReason: 'Vertrag vor Arbeitsantritt aufgelöst' } });
    return `Der Vertrag mit ${e.name} wurde vor Arbeitsbeginn aufgelöst.`;
  }
  const probation = ctx.gameDay < e.probationEndGameDay;
  const end = ctx.gameDay + noticePeriodDays(probation, (ctx.gameDay - e.startGameDay) / 365);
  await tx.employee.update({ where: { id }, data: { status: 'NOTICE', endGameDay: end, leaveReason: probation ? 'Kündigung in der Probezeit' : 'Ordentliche Kündigung durch den Arbeitgeber' } });
  // Das Team bekommt es mit
  await tx.employee.updateMany({ where: { companyId: c.id, status: 'ACTIVE', id: { not: id } }, data: { morale: { decrement: 4 } } });
  return `${e.name} wurde ${probation ? 'in der Probezeit ' : ''}zum ${fmtDay(ctx.gameStartDate, end)} gekündigt. Bis dahin werden Lohn und Beiträge weitergezahlt.`;
}

export async function raise(tx: Tx, ctx: WorldCtx, c: Company, id: string, newSalaryCents: number) {
  const e = await tx.employee.findFirst({ where: { id, companyId: c.id } });
  if (!e || e.status === 'LEFT') throw notFound('Mitarbeiter nicht gefunden.');
  const old = n(e.salaryCents);
  if (newSalaryCents <= old) throw badRequest('Das neue Gehalt muss höher sein als das bisherige.');
  if (e.contract === 'MINIJOB' && newSalaryCents > MINIJOB_LIMIT_CENTS) throw badRequest('Ein Minijob darf höchstens 556 € im Monat bringen.');
  const pct = newSalaryCents / old - 1;
  const recent = e.lastRaiseGameDay != null && ctx.gameDay - e.lastRaiseGameDay < 180;
  const boost = Math.round(Math.min(25, pct * 150) * (recent ? 0.4 : 1));
  await tx.employee.update({ where: { id }, data: { salaryCents: BigInt(newSalaryCents), morale: Math.min(100, e.morale + boost), lastRaiseGameDay: ctx.gameDay } });
  return `${e.name} freut sich über die Gehaltserhöhung (+${(pct * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %). Stimmung +${boost}.`;
}

// ---------------------------------------------------------------------------
// Ansicht
// ---------------------------------------------------------------------------

const moraleLabel = (m: number) => (m >= 80 ? 'begeistert' : m >= 60 ? 'zufrieden' : m >= 40 ? 'durchwachsen' : m >= 25 ? 'unzufrieden' : 'kurz vor der Kündigung');

export async function teamDto(tx: Tx, ctx: WorldCtx, c: Company): Promise<TeamDto> {
  const cityInfo = await city(c.headquartersCityId);
  const [emps, postings, applicants, betriebsnummer] = await Promise.all([
    tx.employee.findMany({ where: { companyId: c.id, OR: [{ status: { not: 'LEFT' } }, { endGameDay: { gte: ctx.gameDay - 60 } }] }, orderBy: { hiredGameDay: 'asc' } }),
    tx.jobPosting.findMany({ where: { companyId: c.id, OR: [{ status: 'OPEN' }, { closesGameDay: { gte: ctx.gameDay - 30 } }] }, orderBy: { createdGameDay: 'desc' } }),
    tx.applicant.findMany({ where: { companyId: c.id, OR: [{ status: { in: ['NEW', 'INTERVIEWED', 'OFFERED'] } }, { appliedGameDay: { gte: ctx.gameDay - 21 } }] }, include: { posting: { select: { role: true } } }, orderBy: { appliedGameDay: 'desc' } }),
    tx.authorityCase.findFirst({ where: { companyId: c.id, kind: 'BETRIEBSNUMMER', status: 'PROCESSING' } }),
  ]);
  const working = emps.filter((e) => e.status === 'ACTIVE' || e.status === 'NOTICE');
  const effects = teamEffects(working.map((e) => toTeamMember(e, ctx.gameDay)), workplacesOf(c));
  const marketSalaries: Record<string, number> = {};
  for (const r of Object.keys(ROLES) as EmployeeRole[]) marketSalaries[r] = marketSalaryCents(r, c.industryId, cityInfo.wageIndex);
  const employees: EmployeeDto[] = emps.map((e) => {
    const slip = payslip(n(e.salaryCents), e.contract as ContractType);
    const known = e.status !== 'UPCOMING' && ctx.gameDay - e.startGameDay >= 14;
    return {
      id: e.id,
      name: e.name,
      age: e.age,
      role: e.role,
      roleLabel: ROLES[e.role as EmployeeRole].label,
      contract: e.contract,
      contractLabel: CONTRACTS[e.contract as ContractType].label,
      skillShown: known ? Math.round(e.skill / 5) * 5 : -1,
      morale: e.morale,
      moraleLabel: moraleLabel(e.morale),
      salaryCents: n(e.salaryCents),
      totalCostCents: slip.totalCostCents,
      netCents: slip.netCents,
      status: e.status,
      startGameDay: e.startGameDay,
      probationEndGameDay: e.probationEndGameDay,
      endGameDay: e.endGameDay,
      leaveReason: e.leaveReason,
      sick: e.sickUntilGameDay != null && e.sickUntilGameDay >= ctx.gameDay,
      traitText: known ? traitInfo(e.trait).text : 'zeigt sich in den ersten Wochen',
      marketSalaryCents: marketSalaries[e.role] ?? 0,
    };
  });
  const posts: JobPostingDto[] = postings.map((p) => ({
    id: p.id,
    role: p.role,
    roleLabel: ROLES[p.role as EmployeeRole].label,
    contract: p.contract,
    title: p.title,
    channel: p.channel,
    channelLabel: CHANNELS[p.channel as HiringChannel].label,
    salaryCents: n(p.salaryCents),
    status: p.status,
    createdGameDay: p.createdGameDay,
    closesGameDay: p.closesGameDay,
    applicantsCount: p.applicantsCount,
  }));
  const apps: ApplicantDto[] = applicants.map((a) => ({
    id: a.id,
    postingId: a.postingId,
    role: a.posting.role,
    roleLabel: ROLES[a.posting.role as EmployeeRole].label,
    name: a.name,
    age: a.age,
    degree: a.degree,
    experienceYears: a.experienceYears,
    estLow: a.estLow,
    estHigh: a.estHigh,
    interviewed: a.interviewed,
    salaryWishCents: a.wishKnown ? n(a.salaryWishCents) : null,
    noticeDays: a.noticeDays,
    notes: asNotes(a.notes),
    status: a.status,
    appliedGameDay: a.appliedGameDay,
    expiresGameDay: a.expiresGameDay,
    offerSalaryCents: a.offerSalaryCents != null ? n(a.offerSalaryCents) : null,
    offerContract: a.offerContract,
    counterCents: a.counterCents != null ? n(a.counterCents) : null,
    log: asLog(a.log),
  }));
  return {
    employees,
    postings: posts,
    applicants: apps,
    workplaces: workplacesOf(c),
    workplacesUsed: 1 + emps.filter((e) => e.status !== 'LEFT').length,
    monthlyCostCents: employees.filter((e) => e.status === 'ACTIVE' || e.status === 'NOTICE').reduce((a, e) => a + e.totalCostCents, 0),
    effects: { capacityFactor: effects.capacityFactor, productivity: effects.productivity, requestFactor: effects.requestFactor, marketingEquivalentCents: effects.marketingEquivalentCents, serviceRepPerDay: effects.serviceRepPerDay, webQuality: effects.webQuality },
    marketSalaries,
    employerNumber: c.employerNumber,
    employerNumberPending: !!betriebsnummer,
    bgRegistered: c.bgRegistered,
  };
}
