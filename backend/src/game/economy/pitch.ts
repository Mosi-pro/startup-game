/**
 * TV-Pitch-Show „Kapitalrunde“ (fiktives Format): Bewerbung, Casting, Drehtag,
 * Due Diligence, Kapitalerhöhung beim Notar und Ausstrahlung mit TV-Effekt.
 */
import {
  INVESTORS,
  SHOW_CHANNEL,
  SHOW_NAME,
  SHOW_PRODUCER,
  askValuationCents,
  buildQuestions,
  castingChance,
  categoryOf,
  dueDiligenceFailChance,
  evaluatePitch,
  investorByKey,
  respondToCounter,
  seededRng,
  tvEffect,
  type InvestorOfferState,
  type PitchMetrics,
  type PitchQuestion,
  type TvPitchDto,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import type { Company, TvPitch } from '../../generated/prisma/client.js';
import { badRequest, conflict, notFound } from '../../http/errors.js';
import type { NewWorldEvent } from '../dayHandlers.js';
import { addStat, eur, fmtDay, gameDate, moveBusiness, n, sendLetter } from './core.js';
import type { WorldCtx } from './taxes.js';

const ACTIVE_STATES = ['APPLIED', 'INVITED', 'IN_SHOW', 'DUE_DILIGENCE'] as const;
const REAPPLY_COOLDOWN_DAYS = 90;
const MISSED_GRACE_DAYS = 3;
const NOTARY_NET_CENTS = 120_000;
const REGISTER_FEE_CENTS = 15_000;

const asQuestions = (v: unknown) => (Array.isArray(v) ? (v as PitchQuestion[]) : []);
const asOffers = (v: unknown) => (Array.isArray(v) ? (v as InvestorOfferState[]) : []);
const eurShort = (c: number) => eur(c).replace(',00 €', ' €');

/** Kennzahlen der letzten drei Monate aus den Monatswerten. */
export async function pitchMetrics(tx: Tx, ctx: WorldCtx, c: Company): Promise<PitchMetrics> {
  const date = gameDate(ctx.gameStartDate, ctx.gameDay);
  const months: { year: number; month: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const m = date.month - i;
    months.push(m >= 1 ? { year: date.year, month: m } : { year: date.year - 1, month: m + 12 });
  }
  const stats = await tx.companyMonthStat.findMany({ where: { companyId: c.id, OR: months.map((m) => ({ year: m.year, month: m.month })) } });
  const get = (m: { year: number; month: number }) => stats.find((s) => s.year === m.year && s.month === m.month);
  let revenue = 0;
  let profit = 0;
  for (const s of stats) {
    revenue += n(s.revenueNetCents);
    profit += n(s.revenueNetCents) - n(s.cogsNetCents) - n(s.opexNetCents);
  }
  const last = n(get(months[1])?.revenueNetCents);
  const prev = n(get(months[2])?.revenueNetCents);
  const growth = prev > 0 ? last / prev - 1 : last > 0 ? 0.5 : 0;
  return {
    industryId: c.industryId,
    revenue3mCents: revenue,
    profit3mCents: profit,
    growth: Math.round(growth * 1000) / 1000,
    reputation: c.reputation,
    monthsActive: c.operatingSinceDay == null ? 0 : Math.max(0, Math.floor((ctx.gameDay - c.operatingSinceDay) / 30)),
    bankBalanceCents: n(c.bankBalanceCents),
  };
}

export async function currentPitch(tx: Tx, companyId: string) {
  return tx.tvPitch.findFirst({ where: { companyId }, orderBy: { createdAt: 'desc' } });
}

function canApply(c: Company, last: TvPitch | null, gameDay: number): string | null {
  if (c.legalForm !== 'UG' && c.legalForm !== 'GMBH') return 'Investoren beteiligen sich nur an Kapitalgesellschaften (UG oder GmbH). Ein Einzelunternehmen hat keine Geschäftsanteile, die man verkaufen könnte.';
  if (c.status !== 'ACTIVE') return 'Dein Unternehmen muss erst den Geschäftsbetrieb aufnehmen.';
  if (last && (ACTIVE_STATES as readonly string[]).includes(last.status)) return 'Du hast bereits eine laufende Bewerbung.';
  if (last && last.appliedGameDay > gameDay - REAPPLY_COOLDOWN_DAYS) return `Eine neue Bewerbung ist erst ${REAPPLY_COOLDOWN_DAYS} Tage nach der letzten möglich (ab ${last.appliedGameDay + REAPPLY_COOLDOWN_DAYS - gameDay} Tagen).`;
  return null;
}

export async function applyForShow(tx: Tx, ctx: WorldCtx, memberId: string, c: Company) {
  const last = await currentPitch(tx, c.id);
  const reason = canApply(c, last, ctx.gameDay);
  if (reason) throw badRequest(reason);
  const wait = 7 + Math.floor(seededRng('casting-wait', c.id, ctx.gameDay)() * 8);
  await tx.tvPitch.create({ data: { worldId: ctx.worldId, companyId: c.id, memberId, appliedGameDay: ctx.gameDay, decisionGameDay: ctx.gameDay + wait } });
  await sendLetter(tx, { worldId: ctx.worldId, memberId, companyId: c.id, gameDay: ctx.gameDay, sender: SHOW_PRODUCER, kind: 'INFO', subject: `Ihre Bewerbung für „${SHOW_NAME}“`, body: `Vielen Dank für Ihre Bewerbung mit ${c.name}! Unser Casting-Team prüft Ihre Unterlagen. Sie hören bis spätestens ${fmtDay(ctx.gameStartDate, ctx.gameDay + wait)} von uns.` });
  return 'Bewerbung abgeschickt. Das Casting-Team meldet sich per Post.';
}

export async function preparePitch(tx: Tx, ctx: WorldCtx, c: Company, askCents: number, askStakeBp: number) {
  const p = await currentPitch(tx, c.id);
  if (!p || p.status !== 'INVITED') throw conflict('Du bist aktuell nicht zu einem Drehtag eingeladen.');
  await tx.tvPitch.update({ where: { id: p.id }, data: { askCents: BigInt(askCents), askStakeBp } });
  return `Forderung gespeichert: ${eurShort(askCents)} für ${(askStakeBp / 100).toLocaleString('de-DE')} % – Bewertung ${eurShort(askValuationCents({ askCents, askStakeBp }))}.`;
}

export async function startShow(tx: Tx, ctx: WorldCtx, c: Company) {
  const p = await currentPitch(tx, c.id);
  if (!p || p.status !== 'INVITED') throw conflict('Du bist aktuell nicht zu einem Drehtag eingeladen.');
  if (p.recordingGameDay == null || ctx.gameDay < p.recordingGameDay) throw conflict(`Der Drehtag ist erst am ${fmtDay(ctx.gameStartDate, p.recordingGameDay ?? ctx.gameDay)}.`);
  if (p.askCents == null || p.askStakeBp == null) throw badRequest('Lege zuerst fest, wie viel Kapital du für welchen Anteil forderst.');
  const metrics = await pitchMetrics(tx, ctx, c);
  const questions = buildQuestions(metrics, { askCents: n(p.askCents), askStakeBp: p.askStakeBp }, p.id);
  await tx.tvPitch.update({ where: { id: p.id }, data: { status: 'IN_SHOW', metrics: metrics as object, questions: questions as object[] } });
}

export async function answerQuestion(tx: Tx, c: Company, questionId: string, optionId: string) {
  const p = await currentPitch(tx, c.id);
  if (!p || p.status !== 'IN_SHOW') throw conflict('Du stehst gerade nicht vor den Investoren.');
  const questions = asQuestions(p.questions);
  const q = questions.find((x) => x.id === questionId);
  if (!q) throw notFound('Frage nicht gefunden.');
  if (q.answerId) throw conflict('Diese Frage hast du bereits beantwortet.');
  if (!q.options.some((o) => o.id === optionId)) throw badRequest('Unbekannte Antwort.');
  q.answerId = optionId;
  const data: Record<string, unknown> = { questions: questions as object[] };
  if (questions.every((x) => x.answerId)) {
    const r = evaluatePitch(p.metrics as unknown as PitchMetrics, { askCents: n(p.askCents), askStakeBp: p.askStakeBp ?? 1000 }, questions, p.id);
    data.offers = r.offers as object[];
    data.hype = r.hype;
  }
  await tx.tvPitch.update({ where: { id: p.id }, data });
}

export async function counterOffer(tx: Tx, c: Company, investorKey: string, askCents: number, askStakeBp: number) {
  const p = await currentPitch(tx, c.id);
  if (!p || p.status !== 'IN_SHOW') throw conflict('Du stehst gerade nicht vor den Investoren.');
  const offers = asOffers(p.offers);
  const o = offers.find((x) => x.investorKey === investorKey);
  if (!o || o.status !== 'OFFER') throw conflict('Von diesem Investor liegt kein Angebot vor.');
  if (o.countered) throw conflict('Mit diesem Investor hast du bereits nachverhandelt. Nimm sein Angebot an oder lehne ab.');
  const next = respondToCounter(p.metrics as unknown as PitchMetrics, o, { askCents, askStakeBp }, p.id);
  await tx.tvPitch.update({ where: { id: p.id }, data: { offers: offers.map((x) => (x.investorKey === investorKey ? next : x)) as object[] } });
  return next.message;
}

export async function acceptInvestor(tx: Tx, ctx: WorldCtx, memberId: string, c: Company, investorKey: string) {
  const p = await currentPitch(tx, c.id);
  if (!p || p.status !== 'IN_SHOW') throw conflict('Du stehst gerade nicht vor den Investoren.');
  const offers = asOffers(p.offers);
  const o = offers.find((x) => x.investorKey === investorKey);
  if (!o || o.status !== 'OFFER') throw conflict('Von diesem Investor liegt kein gültiges Angebot vor.');
  const inv = investorByKey(investorKey)!;
  const ddDays = 20 + Math.floor(seededRng('dd', p.id)() * 11);
  await tx.tvPitch.update({
    where: { id: p.id },
    data: {
      status: 'DUE_DILIGENCE',
      ddEndGameDay: ctx.gameDay + ddDays,
      dealInvestorKey: investorKey,
      dealAmountCents: BigInt(o.amountCents),
      dealStakeBp: o.stakeBp,
      offers: offers.map((x) => (x.investorKey === investorKey ? { ...x, status: 'ACCEPTED' } : x.status === 'OFFER' ? { ...x, status: 'DECLINED' } : x)) as object[],
    },
  });
  await sendLetter(tx, { worldId: ctx.worldId, memberId, companyId: c.id, gameDay: ctx.gameDay, sender: inv.name, kind: 'INFO', subject: 'Handschlag – jetzt beginnt die Prüfung', body: `Herzlichen Glückwunsch zum Deal: ${eur(o.amountCents)} für ${(o.stakeBp / 100).toLocaleString('de-DE')} % an ${c.name}.\n\nWie üblich steht der Handschlag in der Sendung unter dem Vorbehalt einer Due Diligence. Mein Team prüft in den nächsten ${ddDays} Tagen Ihre Zahlen, Verträge und Angaben aus der Sendung. Danach folgt der Notartermin.` });
}

export async function leaveShow(tx: Tx, c: Company) {
  const p = await currentPitch(tx, c.id);
  if (!p || p.status !== 'IN_SHOW') throw conflict('Du stehst gerade nicht vor den Investoren.');
  const offers = asOffers(p.offers).map((x) => (x.status === 'OFFER' ? { ...x, status: 'DECLINED' as const } : x));
  await tx.tvPitch.update({ where: { id: p.id }, data: { status: 'NO_DEAL', offers: offers as object[] } });
}

// ---------------- Tageslauf ----------------

export async function runPitchDay(tx: Tx, ctx: WorldCtx, events: NewWorldEvent[]) {
  const pitches = await tx.tvPitch.findMany({
    where: {
      worldId: ctx.worldId,
      OR: [{ status: { in: ['APPLIED', 'INVITED', 'DUE_DILIGENCE'] } }, { broadcastDone: false, broadcastGameDay: { lte: ctx.gameDay }, status: { in: ['NO_DEAL', 'DUE_DILIGENCE', 'DEAL_CLOSED', 'DEAL_FAILED'] } }],
    },
    include: { company: true },
  });
  for (const p of pitches) {
    const c = p.company;
    const base = { worldId: ctx.worldId, memberId: p.memberId, companyId: c.id, gameDay: ctx.gameDay };

    if (p.status === 'APPLIED' && p.decisionGameDay <= ctx.gameDay) {
      const m = await pitchMetrics(tx, ctx, c);
      const rng = seededRng('casting', p.id);
      if (rng() < castingChance(m)) {
        const rec = ctx.gameDay + 10 + Math.floor(rng() * 9);
        const air = rec + 28 + Math.floor(rng() * 15);
        await tx.tvPitch.update({ where: { id: p.id }, data: { status: 'INVITED', recordingGameDay: rec, broadcastGameDay: air } });
        await sendLetter(tx, { ...base, sender: SHOW_PRODUCER, kind: 'AUFFORDERUNG', subject: `Einladung zum Drehtag „${SHOW_NAME}“`, body: `Wir freuen uns: ${c.name} ist dabei!\n\nDrehtag: ${fmtDay(ctx.gameStartDate, rec)} (Sie können den Pitch bis zu ${MISSED_GRACE_DAYS} Tage danach antreten)\nVoraussichtliche Ausstrahlung auf ${SHOW_CHANNEL}: ${fmtDay(ctx.gameStartDate, air)}\n\nBitte legen Sie vorab fest, wie viel Kapital Sie für welchen Anteil fordern. Überlegen Sie gut: Eine überzogene Bewertung schreckt die Investoren ab. Und bleiben Sie bei der Wahrheit – nach jedem Handschlag folgt eine Due Diligence.` });
      } else {
        await tx.tvPitch.update({ where: { id: p.id }, data: { status: 'REJECTED' } });
        await sendLetter(tx, { ...base, sender: SHOW_PRODUCER, kind: 'INFO', subject: `Ihre Bewerbung für „${SHOW_NAME}“`, body: `Vielen Dank für Ihr Interesse. Leider können wir ${c.name} in dieser Staffel nicht berücksichtigen. Mehr Umsatz, ein besserer Ruf und etwas mehr Markterfahrung erhöhen Ihre Chancen. Sie können sich in ${REAPPLY_COOLDOWN_DAYS} Tagen erneut bewerben.` });
      }
      continue;
    }

    if (p.status === 'INVITED' && p.recordingGameDay != null && ctx.gameDay > p.recordingGameDay + MISSED_GRACE_DAYS) {
      await tx.tvPitch.update({ where: { id: p.id }, data: { status: 'MISSED', broadcastDone: true } });
      await tx.company.update({ where: { id: c.id }, data: { reputation: Math.max(0, c.reputation - 15) } });
      await sendLetter(tx, { ...base, sender: SHOW_PRODUCER, kind: 'WARNUNG', subject: 'Drehtag verpasst', body: `Sie sind zum vereinbarten Drehtag nicht erschienen. Das Studio, die Investoren und das Team haben vergeblich gewartet. Wir werden ${c.name} nicht erneut einladen. Das hat sich in der Branche herumgesprochen – Ihr Ruf leidet.` });
      continue;
    }

    if (p.status === 'DUE_DILIGENCE' && p.ddEndGameDay != null && p.ddEndGameDay <= ctx.gameDay) {
      await finishDueDiligence(tx, ctx, p, c, events);
    }

    if (!p.broadcastDone && p.broadcastGameDay != null && p.broadcastGameDay <= ctx.gameDay && p.status !== 'APPLIED' && p.status !== 'INVITED') {
      const fresh = await tx.tvPitch.findUniqueOrThrow({ where: { id: p.id } });
      const offers = asOffers(fresh.offers);
      const avg = offers.length ? offers.reduce((a, o) => a + o.score, 0) / offers.length : 0.3;
      const deal = fresh.status === 'DEAL_CLOSED' || fresh.status === 'DUE_DILIGENCE';
      const fx = tvEffect(avg, deal);
      const comp = await tx.company.findUniqueOrThrow({ where: { id: c.id } });
      await tx.company.update({ where: { id: c.id }, data: { demandBoostBp: fx.boostBp, demandBoostStartDay: ctx.gameDay, demandBoostDays: fx.days, reputation: Math.min(1000, comp.reputation + fx.reputation) } });
      await tx.tvPitch.update({ where: { id: p.id }, data: { broadcastDone: true } });
      await sendLetter(tx, { ...base, sender: SHOW_CHANNEL, kind: 'INFO', subject: `Heute Abend: ${c.name} in „${SHOW_NAME}“`, body: `Ihre Folge wurde heute ausgestrahlt – ${deal ? 'mit Deal' : 'ohne Deal'}. Rechnen Sie in den nächsten ${fx.days} Tagen mit deutlich mehr Nachfrage (anfangs ca. +${Math.round(fx.boostBp / 100)} %, danach abklingend).\n\nTipp: Prüfen Sie Ihre Kapazität. Wer Kunden abweisen muss, verspielt den Ruf, den die Sendung gerade aufgebaut hat.` });
      events.push({ type: 'tv.broadcast', message: `${c.name} war heute in „${SHOW_NAME}“ auf ${SHOW_CHANNEL} zu sehen${deal ? ' – mit Deal' : ''}.` });
    }
  }
}

async function finishDueDiligence(tx: Tx, ctx: WorldCtx, p: TvPitch, c: Company, events: NewWorldEvent[]) {
  const inv = investorByKey(p.dealInvestorKey ?? '');
  const base = { worldId: ctx.worldId, memberId: p.memberId, companyId: c.id, gameDay: ctx.gameDay };
  if (!inv || p.dealAmountCents == null || p.dealStakeBp == null) {
    await tx.tvPitch.update({ where: { id: p.id }, data: { status: 'DEAL_FAILED' } });
    return;
  }
  const then = p.metrics as unknown as PitchMetrics;
  const now = await pitchMetrics(tx, ctx, c);
  const drop = then.revenue3mCents > 0 ? 1 - now.revenue3mCents / then.revenue3mCents : 0;
  const fail = seededRng('ddresult', p.id)() < dueDiligenceFailChance(p.hype, drop);
  if (fail) {
    await tx.tvPitch.update({ where: { id: p.id }, data: { status: 'DEAL_FAILED' } });
    const why = p.hype > 0 ? 'Die Angaben aus der Sendung halten der Prüfung nicht stand. Die Zahlen in Ihrer Buchhaltung sehen deutlich anders aus als das, was Sie vor der Kamera gesagt haben.' : drop > 0.3 ? 'Ihre Umsätze sind seit dem Drehtag deutlich eingebrochen. Unter diesen Umständen kann ich die vereinbarte Bewertung nicht halten.' : 'Bei der Prüfung von Verträgen und Markt sind Risiken aufgetaucht, die ich nicht eingehen möchte.';
    await sendLetter(tx, { ...base, sender: inv.name, kind: 'WARNUNG', subject: 'Der Deal kommt nicht zustande', body: `${why}\n\nIch ziehe mein Angebot zurück. So etwas passiert nach Sendungen häufiger, als die Zuschauer denken.` });
    events.push({ type: 'tv.deal_failed', message: `Der TV-Deal zwischen ${c.name} und ${inv.name} ist nach der Due Diligence geplatzt.` });
    return;
  }

  // Kapitalerhöhung: neue Anteile, Einlage aufs Geschäftskonto, Notar und Registergericht
  const amount = n(p.dealAmountCents);
  const stake = p.dealStakeBp / 10000;
  const newShares = Math.max(1, Math.round((c.totalShares * stake) / (1 - stake)));
  const nominalPerShare = c.totalShares > 0 ? n(c.shareCapitalCents) / c.totalShares : 0;
  const nominal = Math.round(newShares * nominalPerShare);
  const investor = await tx.investor.upsert({ where: { worldId_key: { worldId: ctx.worldId, key: inv.key } }, create: { worldId: ctx.worldId, key: inv.key, name: inv.name, title: inv.title, focus: inv.focus.join(', ') }, update: {} });
  await tx.shareholding.create({ data: { companyId: c.id, holderType: 'INVESTOR', investorId: investor.id, shares: newShares, acquiredGameDay: ctx.gameDay, rights: { source: SHOW_NAME, amountCents: amount, stakeBp: p.dealStakeBp } } });
  await tx.company.update({
    where: { id: c.id },
    data: { totalShares: c.totalShares + newShares, shareCapitalCents: BigInt(n(c.shareCapitalCents) + nominal), investorDemandBp: c.investorDemandBp + inv.perkDemandBp, reputation: Math.min(1000, c.reputation + inv.perkReputation) },
  });
  await moveBusiness(tx, c.id, { ...base, amountCents: amount, counterparty: inv.name, purpose: `Kapitalerhöhung: Stammeinlage ${eur(nominal)} + Agio ${eur(amount - nominal)}`, category: 'EIGENKAPITAL' });
  const notaryVat = Math.round(NOTARY_NET_CENTS * 0.19);
  await moveBusiness(tx, c.id, { ...base, amountCents: -(NOTARY_NET_CENTS + notaryVat), counterparty: 'Notariat', purpose: 'Beurkundung Kapitalerhöhung und Beitrittsvertrag', category: 'BERATUNG' });
  await moveBusiness(tx, c.id, { ...base, amountCents: -REGISTER_FEE_CENTS, counterparty: 'Amtsgericht – Registergericht', purpose: 'Eintragung Kapitalerhöhung', category: 'GEBUEHREN' });
  const date = gameDate(ctx.gameStartDate, ctx.gameDay);
  const deductible = !c.kleinunternehmer;
  await addStat(tx, c.id, date.year, date.month, { opexNetCents: (deductible ? NOTARY_NET_CENTS : NOTARY_NET_CENTS + notaryVat) + REGISTER_FEE_CENTS, vatInCents: deductible ? notaryVat : 0 });
  await tx.tvPitch.update({ where: { id: p.id }, data: { status: 'DEAL_CLOSED' } });
  await sendLetter(tx, {
    ...base,
    authority: 'NOTAR',
    kind: 'BESCHEID',
    subject: 'Kapitalerhöhung beurkundet und eingetragen',
    body: `Die Kapitalerhöhung der ${c.name} ist beurkundet und im Handelsregister eingetragen.\n\nInvestor: ${inv.name}\nEinlage: ${eur(amount)} (davon ${eur(nominal)} Stammkapital, ${eur(amount - nominal)} Kapitalrücklage)\nAnteil: ${(p.dealStakeBp / 100).toLocaleString('de-DE')} %\n\nDer Betrag ist Eigenkapital – kein Umsatz und nicht steuerpflichtig. Notar- und Registerkosten (${eur(NOTARY_NET_CENTS + notaryVat + REGISTER_FEE_CENTS)}) wurden abgebucht.\n\nBonus durch ${inv.name}: ${inv.perkText}.`,
  });
  events.push({ type: 'tv.deal_closed', message: `${inv.name} ist mit ${eurShort(amount)} bei ${c.name} eingestiegen.` });
}

export function pitchDto(p: TvPitch | null, c: Company, gameDay: number, metrics: PitchMetrics | null, investorShares: number): TvPitchDto {
  const last = p;
  const reason = canApply(c, last, gameDay);
  const questions = asQuestions(p?.questions).map((q) => ({ id: q.id, investorKey: q.investorKey, text: q.text, answerId: q.answerId ?? null, options: q.options.map((o) => ({ id: o.id, text: o.text })) }));
  const offers = asOffers(p?.offers).map((o) => ({ investorKey: o.investorKey, status: o.status, amountCents: o.amountCents, stakeBp: o.stakeBp, message: o.message, countered: o.countered, caughtLie: !!o.caughtLie }));
  return {
    showName: SHOW_NAME,
    channel: SHOW_CHANNEL,
    investors: INVESTORS.map((i) => ({ key: i.key, name: i.name, title: i.title, bio: i.bio, focus: i.focus, perkText: i.perkText, maxTicketCents: i.maxTicketCents })),
    canApply: reason == null,
    applyBlockedReason: reason,
    category: categoryOf(c.industryId),
    founderStakeBp: c.totalShares > 0 ? Math.round(((c.totalShares - investorShares) / c.totalShares) * 10000) : 10000,
    metrics,
    pitch: p
      ? {
          id: p.id,
          status: p.status,
          appliedGameDay: p.appliedGameDay,
          decisionGameDay: p.decisionGameDay,
          recordingGameDay: p.recordingGameDay,
          broadcastGameDay: p.broadcastGameDay,
          broadcastDone: p.broadcastDone,
          ddEndGameDay: p.ddEndGameDay,
          askCents: p.askCents == null ? null : n(p.askCents),
          askStakeBp: p.askStakeBp,
          questions,
          offers,
          dealInvestorKey: p.dealInvestorKey,
          dealAmountCents: p.dealAmountCents == null ? null : n(p.dealAmountCents),
          dealStakeBp: p.dealStakeBp,
          canStart: p.status === 'INVITED' && p.recordingGameDay != null && gameDay >= p.recordingGameDay && p.askCents != null,
        }
      : null,
  };
}
