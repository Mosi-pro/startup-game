/**
 * Standort & Bau: Gewerbefläche anmieten, Bauprojekte mit Angeboten mehrerer Betriebe,
 * Nachlassverhandlung, Bauantrag, Abschlagszahlungen, Verzögerungen, Abnahme, Mängel, AfA.
 */
import {
  PREMISES_KINDS,
  PROJECT_TYPES,
  askDiscount,
  buildDay,
  contractor,
  defectsAtCompletion,
  draftQuote,
  fittingPremises,
  permitFeeCents,
  premisesListings,
  projectEffect,
  referenceCostCents,
  scopeUnitLabel,
  seededRng,
  workplacesFor,
  type BuildDto,
  type PremisesKind,
  type ProjectDto,
  type ProjectScope,
  type ProjectType,
  type QuoteDto,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import type { AuthorityCase, Company, ConstructionProject, ConstructionQuote } from '../../generated/prisma/client.js';
import { badRequest, conflict, notFound } from '../../http/errors.js';
import { createCase } from './cases.js';
import { addStat, city, eur, fmtDay, gameDate, moveBusiness, n, sendLetter, tryDebitBusiness } from './core.js';
import type { WorldCtx } from './taxes.js';

type Log = { gameDay: number; text: string };
const asLog = (v: unknown): Log[] => (Array.isArray(v) ? (v as Log[]) : []);
const STANDARD_LABEL = ['einfach', 'Standard', 'hochwertig'];

const monthKey = (ctx: WorldCtx) => {
  const d = gameDate(ctx.gameStartDate, ctx.gameDay);
  return d.year * 12 + d.month;
};

function scopeOf(p: Pick<ConstructionProject, 'type' | 'size' | 'standard'>): ProjectScope {
  return { type: p.type as ProjectType, size: p.size, standard: p.standard as 0 | 1 | 2 };
}

/** Kapazitätsfaktor während laufender Bauarbeiten. */
export async function buildingCapacityFactor(tx: Tx, companyId: string, gameDay: number) {
  const running = await tx.constructionProject.findMany({ where: { companyId, status: { in: ['BUILDING', 'DEFECTS'] }, startGameDay: { lte: gameDay } }, select: { type: true, status: true } });
  let f = 1;
  for (const r of running) f = Math.min(f, r.status === 'DEFECTS' ? 0.95 : PROJECT_TYPES[r.type as ProjectType].capacityDuring);
  return f;
}

// ---------------------------------------------------------------------------
// Standort
// ---------------------------------------------------------------------------

async function bookCost(tx: Tx, ctx: WorldCtx, c: Company, net: number, withVat: boolean, counterparty: string, purpose: string, opex = true) {
  const vat = withVat ? Math.round(net * 0.19) : 0;
  await moveBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay, amountCents: -(net + vat), counterparty, purpose, category: opex ? 'BETRIEBSKOSTEN' : 'INVESTITION' });
  const d = gameDate(ctx.gameStartDate, ctx.gameDay);
  const deductible = !c.kleinunternehmer;
  await addStat(tx, c.id, d.year, d.month, { opexNetCents: opex ? (deductible ? net : net + vat) : 0, vatInCents: deductible ? vat : 0 });
}

export async function rentPremises(tx: Tx, ctx: WorldCtx, c: Company, listingId: string) {
  const ci = await city(c.headquartersCityId);
  const l = premisesListings(ctx.worldId, ci.id, ci.rentIndex, c.industryId, monthKey(ctx)).find((x) => x.id === listingId);
  if (!l) throw notFound('Dieses Angebot ist nicht mehr verfügbar.');
  const busy = await tx.constructionProject.count({ where: { companyId: c.id, status: { in: ['PERMIT', 'BUILDING', 'ACCEPTANCE', 'DEFECTS'] } } });
  if (busy > 0) throw conflict('Während laufender Bauprojekte ist kein Umzug möglich.');
  const rent = l.coldRentCents + l.serviceChargeCents;
  const vatF = l.withVat ? 1.19 : 1;
  const moveNet = 80_000 + l.sqm * 400;
  const oldRent = n(c.premisesRentCents);
  const leaving = c.premisesKind !== 'HOMEOFFICE';
  const needed = l.depositCents + Math.round(l.brokerNetCents * 1.19) + Math.round(rent * vatF) + Math.round(moveNet * 1.19) + (leaving ? Math.round(oldRent * 2 * (c.premisesVat ? 1.19 : 1)) - n(c.premisesDepositCents) : 0);
  if (n(c.bankBalanceCents) < needed) throw badRequest(`Für Kaution, Makler, erste Miete und Umzug werden ${eur(needed)} benötigt.`);
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay };
  if (leaving) {
    await bookCost(tx, ctx, c, oldRent * 2, c.premisesVat, 'Bisheriger Vermieter', 'Aufhebungsvertrag Mietverhältnis (2 Monatsmieten)');
    if (n(c.premisesDepositCents) > 0) await moveBusiness(tx, c.id, { ...base, amountCents: n(c.premisesDepositCents), counterparty: 'Bisheriger Vermieter', purpose: 'Rückzahlung Mietkaution', category: 'KAUTION' });
  }
  await moveBusiness(tx, c.id, { ...base, amountCents: -l.depositCents, counterparty: 'Vermieter', purpose: `Mietkaution ${l.title} (3 Kaltmieten)`, category: 'KAUTION' });
  if (l.brokerNetCents > 0) await bookCost(tx, ctx, c, l.brokerNetCents, true, 'Gewerbemakler', `Maklerprovision ${l.title}`);
  await bookCost(tx, ctx, c, rent, l.withVat, 'Vermieter', `Miete inkl. Nebenkosten ${l.title} (erster Monat)`);
  await bookCost(tx, ctx, c, moveNet, true, 'Umzugsunternehmen', `Umzug und Einrichtung ${l.district}`);
  await tx.company.update({
    where: { id: c.id },
    data: { premisesKind: l.kind, premisesName: `${l.title} – ${l.district}`, premisesSqm: l.sqm, premisesRentCents: BigInt(rent), premisesVat: l.withVat, premisesDepositCents: BigInt(l.depositCents), premisesLocationBp: l.locationBp, premisesSinceDay: ctx.gameDay, workplacesBonus: 0 },
  });
  await sendLetter(tx, { ...base, companyId: c.id, sender: 'Vermieter', kind: 'INFO', subject: `Gewerbemietvertrag: ${l.title}`, body: `Der Mietvertrag über ${l.title} (${l.district}) ist unterschrieben.\n\nMiete: ${eur(l.coldRentCents)} kalt + ${eur(l.serviceChargeCents)} Nebenkosten${l.withVat ? ' zzgl. 19 % USt (Vermieter hat zur Umsatzsteuer optiert – Vorsteuer abziehbar)' : ' (umsatzsteuerfrei nach § 4 Nr. 12 UStG)'}, monatlich im Voraus.\nKaution: ${eur(l.depositCents)}\nArbeitsplätze: ${l.workplaces}\n\nUmbauten und Erweiterungen sind nach Absprache mit dem Vermieter zulässig.` });
  return `Willkommen am neuen Standort: ${l.title}, ${l.district}.`;
}

export async function leavePremises(tx: Tx, ctx: WorldCtx, c: Company) {
  if (c.premisesKind === 'HOMEOFFICE') throw conflict('Du arbeitest bereits von zu Hause.');
  const busy = await tx.constructionProject.count({ where: { companyId: c.id, status: { in: ['PERMIT', 'BUILDING', 'ACCEPTANCE', 'DEFECTS'] } } });
  if (busy > 0) throw conflict('Während laufender Bauprojekte ist keine Kündigung möglich.');
  await bookCost(tx, ctx, c, n(c.premisesRentCents) * 2, c.premisesVat, 'Vermieter', 'Aufhebungsvertrag Mietverhältnis (2 Monatsmieten)');
  if (n(c.premisesDepositCents) > 0) await moveBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay, amountCents: n(c.premisesDepositCents), counterparty: 'Vermieter', purpose: 'Rückzahlung Mietkaution', category: 'KAUTION' });
  await tx.company.update({ where: { id: c.id }, data: { premisesKind: 'HOMEOFFICE', premisesName: null, premisesSqm: 0, premisesRentCents: 0n, premisesVat: false, premisesDepositCents: 0n, premisesLocationBp: 0, premisesSinceDay: ctx.gameDay, workplacesBonus: 0 } });
  return 'Der Mietvertrag ist aufgehoben. Du arbeitest wieder von zu Hause.';
}

// ---------------------------------------------------------------------------
// Bauprojekte
// ---------------------------------------------------------------------------

export async function createProject(tx: Tx, ctx: WorldCtx, c: Company, input: ProjectScope & { contractors: number }) {
  const t = PROJECT_TYPES[input.type];
  if (t.needsPremises && c.premisesKind === 'HOMEOFFICE') throw badRequest(`${t.label} ist erst mit einer angemieteten Gewerbefläche möglich.`);
  if ((input.type === 'RENOVIERUNG' || input.type === 'UMBAU') && input.size > Math.max(c.premisesSqm, 1)) throw badRequest(`Die Fläche ist größer als dein Standort (${c.premisesSqm} m²).`);
  if (input.type === 'ERWEITERUNG' && input.size > Math.max(40, c.premisesSqm)) throw badRequest('Ein Anbau darf höchstens so groß wie die bestehende Fläche sein.');
  if (input.type === 'AUSSTATTUNG' && input.size > 40) throw badRequest('Höchstens 40 Arbeitsplätze auf einmal.');
  const open = await tx.constructionProject.count({ where: { companyId: c.id, status: { in: ['QUOTING', 'PERMIT', 'BUILDING', 'ACCEPTANCE', 'DEFECTS'] } } });
  if (open >= 3) throw conflict('Höchstens 3 Bauprojekte gleichzeitig.');
  const ref = referenceCostCents(c.industryId, input);
  const title = `${t.label}: ${input.size} ${scopeUnitLabel(input.type)}, ${STANDARD_LABEL[input.standard]}`;
  const p = await tx.constructionProject.create({
    data: { worldId: ctx.worldId, companyId: c.id, type: input.type, size: input.size, standard: input.standard, title, referenceCostCents: BigInt(ref), createdGameDay: ctx.gameDay, log: [{ gameDay: ctx.gameDay, text: `Ausschreibung an ${input.contractors} Betriebe versendet.` }] },
  });
  for (let i = 0; i < input.contractors; i++) {
    const seed = `${p.id}:${i}`;
    const prof = contractor(seed, input.type);
    const q = draftQuote(seed, input, ref, prof);
    await tx.constructionQuote.create({
      data: {
        projectId: p.id,
        contractorSeed: seed,
        contractorName: prof.name,
        stars: Math.round(prof.stars * 10),
        reviews: prof.reviews,
        priceNetCents: BigInt(q.priceNetCents),
        durationDays: q.durationDays,
        arrivesGameDay: ctx.gameDay + q.arrivesInDays,
        validUntilGameDay: ctx.gameDay + q.arrivesInDays + q.validDays,
        plan: q.plan,
        warrantyYears: q.warrantyYears,
        notes: q.notes.slice(0, 300),
        declined: q.declined,
        declineReason: q.declineReason ?? null,
      },
    });
  }
  return p;
}

async function projectOf(tx: Tx, c: Company, id: string) {
  const p = await tx.constructionProject.findFirst({ where: { id, companyId: c.id }, include: { quotes: true } });
  if (!p) throw notFound('Projekt nicht gefunden.');
  return p;
}

export async function requestDiscount(tx: Tx, ctx: WorldCtx, c: Company, quoteId: string, bp: number) {
  const q = await tx.constructionQuote.findUnique({ where: { id: quoteId }, include: { project: true } });
  if (!q || q.project.companyId !== c.id) throw notFound('Angebot nicht gefunden.');
  if (q.status !== 'RECEIVED') throw conflict('Über dieses Angebot kann nicht (mehr) verhandelt werden.');
  if (q.discountAsked) throw conflict('Du hast bei diesem Betrieb bereits nach einem Nachlass gefragt.');
  const prof = contractor(q.contractorSeed, q.project.type as ProjectType);
  const r = askDiscount(q.contractorSeed, prof, bp);
  const log = [...asLog(q.project.log), { gameDay: ctx.gameDay, text: `${q.contractorName}: Nachlass von ${(bp / 100).toLocaleString('de-DE')} % angefragt – ${r.text}` }];
  await tx.constructionQuote.update({ where: { id: q.id }, data: { discountAsked: true, discountBp: r.grantedBp, status: r.result === 'WITHDRAWN' ? 'WITHDRAWN' : q.status } });
  await tx.constructionProject.update({ where: { id: q.projectId }, data: { log } });
  return { result: r.result, message: r.text, grantedBp: r.grantedBp };
}

async function payInstallment(tx: Tx, ctx: WorldCtx, c: Company, p: ConstructionProject, pct: number, label: string) {
  if (pct <= 0) return 0;
  const net = Math.round((n(p.contractNetCents) * pct) / 100);
  const immediate = PROJECT_TYPES[p.type as ProjectType].afaMonths === 0;
  await bookCost(tx, ctx, c, net, true, p.contractorName ?? 'Bauunternehmen', `${label} (${pct} %) – ${p.title}`, immediate);
  await tx.constructionProject.update({ where: { id: p.id }, data: { paidNetCents: { increment: BigInt(net) }, paymentsDone: { increment: 1 } } });
  return net;
}

async function startBuilding(tx: Tx, ctx: WorldCtx, c: Company, p: ConstructionProject, durationDays: number) {
  const start = ctx.gameDay + 3;
  await tx.constructionProject.update({ where: { id: p.id }, data: { status: 'BUILDING', startGameDay: start, plannedEndGameDay: start + durationDays, log: [...asLog(p.log), { gameDay: ctx.gameDay, text: `Baubeginn am ${fmtDay(ctx.gameStartDate, start)}, geplante Fertigstellung ${fmtDay(ctx.gameStartDate, start + durationDays)}.` }] } });
}

export async function awardQuote(tx: Tx, ctx: WorldCtx, c: Company, quoteId: string) {
  const q = await tx.constructionQuote.findUnique({ where: { id: quoteId }, include: { project: true } });
  if (!q || q.project.companyId !== c.id) throw notFound('Angebot nicht gefunden.');
  if (q.project.status !== 'QUOTING') throw conflict('Für dieses Projekt wurde bereits ein Auftrag vergeben.');
  if (q.status !== 'RECEIVED') throw conflict('Dieses Angebot kann nicht angenommen werden.');
  if (q.validUntilGameDay < ctx.gameDay) throw conflict('Die Bindefrist des Angebots ist abgelaufen.');
  const contractNet = Math.round((n(q.priceNetCents) * (10000 - q.discountBp)) / 10000);
  const plan = q.plan as number[];
  const t = PROJECT_TYPES[q.project.type as ProjectType];
  const firstGross = Math.round(((contractNet * plan[0]) / 100) * 1.19) + (t.permit ? permitFeeCents(contractNet) : 0);
  if (n(c.bankBalanceCents) < firstGross) throw badRequest(`Für ${t.permit ? 'Bauantrag und ' : ''}Anzahlung werden ${eur(firstGross)} benötigt.`);
  await tx.constructionQuote.updateMany({ where: { projectId: q.projectId, id: { not: q.id }, status: { in: ['PENDING', 'RECEIVED'] } }, data: { status: 'REJECTED' } });
  await tx.constructionQuote.update({ where: { id: q.id }, data: { status: 'ACCEPTED' } });
  let p = await tx.constructionProject.update({
    where: { id: q.projectId },
    data: { contractNetCents: BigInt(contractNet), quoteId: q.id, contractorName: q.contractorName, contractorSeed: q.contractorSeed, log: [...asLog(q.project.log), { gameDay: ctx.gameDay, text: `Auftrag an ${q.contractorName} vergeben: ${eur(contractNet)} netto${q.discountBp ? ` (inkl. ${(q.discountBp / 100).toLocaleString('de-DE')} % Nachlass)` : ''}, Zahlungsplan ${plan.join(' / ')} %.` }] },
  });
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId!, companyId: c.id, gameDay: ctx.gameDay };
  await sendLetter(tx, { ...base, sender: q.contractorName, kind: 'INFO', subject: `Auftragsbestätigung: ${p.title}`, body: `Vielen Dank für Ihren Auftrag!\n\nAuftragssumme: ${eur(contractNet)} netto zzgl. 19 % USt\nBauzeit: ca. ${q.durationDays} Tage\nZahlungsplan: ${plan[0]} % Anzahlung, ${plan[1]} % Abschlag bei Baufortschritt 50 %, ${plan[2]} % Schlussrechnung nach Abnahme\nGewährleistung: ${q.warrantyYears} Jahre${t.permit ? '\n\nDer Vertrag steht unter dem Vorbehalt der Baugenehmigung.' : ''}` });
  if (plan[0] > 0) await payInstallment(tx, ctx, c, p, plan[0], 'Anzahlung');
  p = await tx.constructionProject.findUniqueOrThrow({ where: { id: p.id } });
  if (t.permit) {
    const fee = permitFeeCents(contractNet);
    await moveBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay, amountCents: -fee, counterparty: 'Bauaufsichtsamt', purpose: `Gebühr Bauantrag ${p.title}`, category: 'GEBUEHREN' });
    const d = gameDate(ctx.gameStartDate, ctx.gameDay);
    await addStat(tx, c.id, d.year, d.month, { opexNetCents: fee });
    await createCase(tx, ctx, { memberId: c.ownerMemberId!, companyId: c.id, authority: 'BAUAMT', kind: 'BAUANTRAG', title: `Bauantrag: ${p.title}`, status: 'PROCESSING', resolveIn: [20, 45], data: { projectId: p.id, round: 1 } });
    await tx.constructionProject.update({ where: { id: p.id }, data: { status: 'PERMIT', log: [...asLog(p.log), { gameDay: ctx.gameDay, text: `Bauantrag eingereicht (Gebühr ${eur(fee)}). Bearbeitung 3–6 Wochen.` }] } });
    return `Auftrag vergeben. Der Bauantrag liegt beim Bauamt – Baubeginn erst nach der Genehmigung.`;
  }
  await startBuilding(tx, ctx, c, p, q.durationDays);
  return `Auftrag an ${q.contractorName} vergeben. Baubeginn in 3 Tagen.`;
}

export async function permitDecided(tx: Tx, ctx: WorldCtx, kase: AuthorityCase) {
  const data = (kase.data ?? {}) as { projectId?: string; round?: number };
  await tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'DONE', completedGameDay: ctx.gameDay } });
  const p = data.projectId ? await tx.constructionProject.findUnique({ where: { id: data.projectId }, include: { quotes: true } }) : null;
  if (!p || p.status !== 'PERMIT') return;
  const c = await tx.company.findUniqueOrThrow({ where: { id: p.companyId } });
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId!, companyId: c.id, gameDay: ctx.gameDay };
  const r = seededRng('permit', p.id, data.round ?? 1)();
  const round = data.round ?? 1;
  if ((round === 1 && r < 0.72) || (round > 1 && r < 0.9)) {
    await sendLetter(tx, { ...base, authority: 'BAUAMT', kind: 'BESCHEID', subject: `Baugenehmigung: ${p.title}`, body: `Die Baugenehmigung für das Vorhaben „${p.title}“ wird erteilt.\n\nAuflagen: Baubeginnanzeige mindestens eine Woche vorher, Abnahme durch Prüfingenieur nach Fertigstellung. Die Genehmigung erlischt, wenn nicht binnen drei Jahren mit dem Bau begonnen wird.` });
    const q = p.quotes.find((x) => x.id === p.quoteId);
    await startBuilding(tx, ctx, c, p, q?.durationDays ?? 90);
    return;
  }
  if (round === 1 && r < 0.95) {
    await createCase(tx, ctx, { memberId: c.ownerMemberId!, companyId: c.id, authority: 'BAUAMT', kind: 'BAUANTRAG_NACHREICHUNG', title: 'Bauantrag: Unterlagen nachreichen', status: 'WAITING_PLAYER', dueGameDay: ctx.gameDay + 21, data: { projectId: p.id } });
    await sendLetter(tx, { ...base, authority: 'BAUAMT', kind: 'AUFFORDERUNG', subject: `Nachforderung von Unterlagen – ${p.title}`, body: `Ihr Bauantrag ist unvollständig. Es fehlen: Stellplatznachweis und ein aktualisierter Brandschutznachweis.\n\nBitte reichen Sie die Unterlagen binnen drei Wochen nach (unter „Behörden“). Andernfalls gilt der Antrag als zurückgenommen.` });
    await tx.constructionProject.update({ where: { id: p.id }, data: { log: [...asLog(p.log), { gameDay: ctx.gameDay, text: 'Bauamt fordert Unterlagen nach.' }] } });
    return;
  }
  await permitRejected(tx, ctx, p.id, 'Das Vorhaben fügt sich nach Art und Maß der baulichen Nutzung nicht in die Umgebung ein (§ 34 BauGB).');
}

export async function permitRejected(tx: Tx, ctx: WorldCtx, projectId: string, reason: string) {
  const p = await tx.constructionProject.findUnique({ where: { id: projectId } });
  if (!p || p.status !== 'PERMIT') return;
  const c = await tx.company.findUniqueOrThrow({ where: { id: p.companyId } });
  // Vertrag stand unter Vorbehalt: Anzahlung wird erstattet
  const paid = n(p.paidNetCents);
  if (paid > 0) {
    await moveBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay, amountCents: Math.round(paid * 1.19), counterparty: p.contractorName ?? 'Bauunternehmen', purpose: `Erstattung Anzahlung – ${p.title}`, category: 'INVESTITION' });
    const d = gameDate(ctx.gameStartDate, ctx.gameDay);
    await addStat(tx, c.id, d.year, d.month, { vatInCents: c.kleinunternehmer ? 0 : -Math.round(paid * 0.19) });
  }
  await tx.constructionProject.update({ where: { id: p.id }, data: { status: 'CANCELLED', paidNetCents: 0n, log: [...asLog(p.log), { gameDay: ctx.gameDay, text: `Bauantrag abgelehnt: ${reason}` }] } });
  await sendLetter(tx, { worldId: ctx.worldId, memberId: c.ownerMemberId!, companyId: c.id, gameDay: ctx.gameDay, authority: 'BAUAMT', kind: 'BESCHEID', subject: `Ablehnung des Bauantrags – ${p.title}`, body: `Der Bauantrag wird abgelehnt. Begründung: ${reason}\n\nDer Bauvertrag stand unter dem Vorbehalt der Genehmigung; eine geleistete Anzahlung wird erstattet. Die Antragsgebühr wird nicht erstattet.` });
}

export async function cancelProject(tx: Tx, ctx: WorldCtx, c: Company, id: string) {
  const p = await projectOf(tx, c, id);
  if (p.status !== 'QUOTING') throw conflict('Nach der Auftragsvergabe kann das Projekt nicht mehr einfach abgebrochen werden.');
  await tx.constructionQuote.updateMany({ where: { projectId: p.id, status: { in: ['PENDING', 'RECEIVED'] } }, data: { status: 'REJECTED' } });
  await tx.constructionProject.update({ where: { id: p.id }, data: { status: 'CANCELLED', log: [...asLog(p.log), { gameDay: ctx.gameDay, text: 'Ausschreibung zurückgezogen.' }] } });
}

async function finishProject(tx: Tx, ctx: WorldCtx, c: Company, p: ConstructionProject, how: 'ACCEPT' | 'MINDERUNG' | 'FIKTIV') {
  const plan = ((await tx.constructionQuote.findUnique({ where: { id: p.quoteId ?? '' } }))?.plan as number[] | undefined) ?? [30, 40, 30];
  let proj = p;
  if (how === 'MINDERUNG') {
    const reduced = Math.round(n(p.contractNetCents) * 0.92);
    proj = await tx.constructionProject.update({ where: { id: p.id }, data: { contractNetCents: BigInt(reduced), minderung: true } });
  }
  // Schlussrechnung: Rest der Auftragssumme
  const restNet = Math.max(0, n(proj.contractNetCents) - n(proj.paidNetCents));
  const pct = n(proj.contractNetCents) > 0 ? Math.round((restNet / n(proj.contractNetCents)) * 100) : plan[2];
  if (restNet > 0) {
    const immediate = PROJECT_TYPES[p.type as ProjectType].afaMonths === 0;
    await bookCost(tx, ctx, c, restNet, true, p.contractorName ?? 'Bauunternehmen', `Schlussrechnung (${pct} %) – ${p.title}`, immediate);
  }
  const t = PROJECT_TYPES[p.type as ProjectType];
  const eff = projectEffect(scopeOf(p), c.premisesSqm, how === 'MINDERUNG' || proj.minderung);
  const fresh = await tx.company.findUniqueOrThrow({ where: { id: c.id } });
  await tx.company.update({
    where: { id: c.id },
    data: {
      capacityBonusBp: fresh.capacityBonusBp + eff.capacityBp,
      reputation: Math.min(1000, fresh.reputation + eff.reputation),
      premisesLocationBp: fresh.premisesLocationBp + eff.locationBp,
      premisesSqm: fresh.premisesSqm + eff.extraSqm,
      workplacesBonus: fresh.workplacesBonus + eff.workplacesBonus,
    },
  });
  const total = n(proj.contractNetCents);
  await tx.constructionProject.update({
    where: { id: p.id },
    data: {
      status: 'DONE',
      finishedGameDay: ctx.gameDay,
      paidNetCents: BigInt(total),
      afaMonthlyCents: t.afaMonths > 0 ? BigInt(Math.round(total / t.afaMonths)) : 0n,
      afaMonthsLeft: t.afaMonths,
      log: [...asLog(proj.log), { gameDay: ctx.gameDay, text: how === 'FIKTIV' ? 'Abnahmefrist verstrichen – das Werk gilt als abgenommen (§ 640 Abs. 2 BGB).' : how === 'MINDERUNG' ? 'Abnahme mit Minderung um 8 % wegen verbleibender Mängel.' : 'Abnahme erklärt, Schlussrechnung bezahlt.' }],
    },
  });
  await sendLetter(tx, {
    worldId: ctx.worldId,
    memberId: c.ownerMemberId!,
    companyId: c.id,
    gameDay: ctx.gameDay,
    sender: p.contractorName ?? 'Bauunternehmen',
    kind: 'RECHNUNG',
    subject: `Schlussrechnung: ${p.title}`,
    body: `Abnahme ${how === 'FIKTIV' ? '(fiktiv nach Fristablauf)' : 'erfolgt'}. Schlussrechnung über ${eur(restNet)} netto zzgl. USt wurde beglichen.\n\nWirkung: ${effectText(scopeOf(p), c.premisesSqm, how === 'MINDERUNG' || proj.minderung)}${t.afaMonths > 0 ? `\n\nBuchhaltung: Die Kosten von ${eur(total)} werden über ${Math.round(t.afaMonths / 12)} Jahre abgeschrieben (${eur(Math.round(total / t.afaMonths))} je Monat).` : '\n\nBuchhaltung: Erhaltungsaufwand, sofort als Betriebsausgabe abziehbar.'}`,
  });
}

export function effectText(s: ProjectScope, sqm: number, minderung = false) {
  const e = projectEffect(s, sqm, minderung);
  const parts: string[] = [];
  if (e.capacityBp) parts.push(`Kapazität +${(e.capacityBp / 100).toLocaleString('de-DE')} %`);
  if (e.workplacesBonus) parts.push(`+${e.workplacesBonus} Arbeitsplätze`);
  if (e.extraSqm) parts.push(`+${e.extraSqm} m² Fläche`);
  if (e.locationBp) parts.push(`Laufkundschaft +${(e.locationBp / 100).toLocaleString('de-DE')} %`);
  if (e.reputation) parts.push(`Ruf +${e.reputation}`);
  return parts.join(', ');
}

export async function acceptProject(tx: Tx, ctx: WorldCtx, c: Company, id: string, mode: 'ACCEPT' | 'MINDERUNG') {
  const p = await projectOf(tx, c, id);
  if (p.status !== 'ACCEPTANCE') throw conflict('Das Projekt wartet nicht auf die Abnahme.');
  const defects = Array.isArray(p.defects) ? (p.defects as string[]) : [];
  if (mode === 'MINDERUNG' && defects.length === 0) throw badRequest('Ohne Mängel gibt es keinen Grund für eine Minderung.');
  const rest = Math.round((n(p.contractNetCents) * (mode === 'MINDERUNG' ? 0.92 : 1) - n(p.paidNetCents)) * 1.19);
  if (rest > 0 && n(c.bankBalanceCents) < rest) throw badRequest(`Für die Schlussrechnung werden ${eur(rest)} benötigt.`);
  await finishProject(tx, ctx, c, p, mode);
  return mode === 'MINDERUNG' ? 'Abgenommen mit 8 % Minderung. Die Mängel bleiben, die Wirkung fällt etwas geringer aus.' : 'Abnahme erklärt – das Projekt ist abgeschlossen.';
}

export async function demandFix(tx: Tx, ctx: WorldCtx, c: Company, id: string) {
  const p = await projectOf(tx, c, id);
  if (p.status !== 'ACCEPTANCE') throw conflict('Das Projekt wartet nicht auf die Abnahme.');
  const defects = Array.isArray(p.defects) ? (p.defects as string[]) : [];
  if (defects.length === 0) throw badRequest('Es wurden keine Mängel festgestellt.');
  const days = 4 + Math.floor(seededRng('fix', p.id)() * 9);
  await tx.constructionProject.update({ where: { id: p.id }, data: { status: 'DEFECTS', plannedEndGameDay: ctx.gameDay + days, acceptanceDueGameDay: null, log: [...asLog(p.log), { gameDay: ctx.gameDay, text: `Abnahme verweigert, Mängelbeseitigung verlangt (Frist ${days} Tage): ${defects.join('; ')}.` }] } });
  return `Der Betrieb beseitigt die Mängel innerhalb von etwa ${days} Tagen.`;
}

// ---------------------------------------------------------------------------
// Tageslauf und Monatsabschluss
// ---------------------------------------------------------------------------

export async function runBuildDay(tx: Tx, ctx: WorldCtx, c: Company) {
  if (!c.ownerMemberId) return;
  const projects = await tx.constructionProject.findMany({ where: { companyId: c.id, status: { in: ['QUOTING', 'BUILDING', 'ACCEPTANCE', 'DEFECTS'] } }, include: { quotes: true } });
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId, companyId: c.id, gameDay: ctx.gameDay };
  for (const p of projects) {
    if (p.status === 'QUOTING') {
      for (const q of p.quotes) {
        if (q.status === 'PENDING' && q.arrivesGameDay <= ctx.gameDay) {
          await tx.constructionQuote.update({ where: { id: q.id }, data: { status: q.declined ? 'REJECTED' : 'RECEIVED' } });
          await sendLetter(tx, { ...base, sender: q.contractorName, kind: 'INFO', subject: q.declined ? `Absage zu Ihrer Anfrage: ${p.title}` : `Angebot: ${p.title}`, body: q.declined ? `Vielen Dank für Ihre Anfrage. ${q.declineReason}` : `Gerne bieten wir Ihnen an: ${eur(n(q.priceNetCents))} netto zzgl. USt, Bauzeit ca. ${q.durationDays} Tage. Bindefrist bis ${fmtDay(ctx.gameStartDate, q.validUntilGameDay)}.\n\n${q.notes}` });
        } else if (q.status === 'RECEIVED' && q.validUntilGameDay < ctx.gameDay) {
          await tx.constructionQuote.update({ where: { id: q.id }, data: { status: 'EXPIRED' } });
        }
      }
      continue;
    }
    if (p.status === 'BUILDING' && p.startGameDay != null && p.plannedEndGameDay != null && ctx.gameDay >= p.startGameDay) {
      const prof = contractor(p.contractorSeed ?? p.id, p.type as ProjectType);
      const d = buildDay(p.id, ctx.gameDay, prof);
      let end = p.plannedEndGameDay;
      let log = asLog(p.log);
      if (d.delayDays > 0 && ctx.gameDay < end) {
        end += d.delayDays;
        log = [...log, { gameDay: ctx.gameDay, text: `Verzögerung um ${d.delayDays} Tage: ${d.reason}.` }];
        await sendLetter(tx, { ...base, sender: p.contractorName ?? 'Bauunternehmen', kind: 'INFO', subject: `Bauverzögerung: ${p.title}`, body: `Leider verzögert sich die Fertigstellung um ${d.delayDays} Tage (${d.reason}). Neuer Termin: ${fmtDay(ctx.gameStartDate, end)}.` });
      }
      const progress = (ctx.gameDay - p.startGameDay) / Math.max(1, end - p.startGameDay);
      const plan = (p.quotes.find((q) => q.id === p.quoteId)?.plan as number[] | undefined) ?? [30, 40, 30];
      const expectedPayments = plan[0] > 0 ? 1 : 0;
      if (progress >= 0.5 && p.paymentsDone <= expectedPayments && plan[1] > 0) {
        await payInstallment(tx, ctx, c, p, plan[1], 'Abschlagsrechnung');
      }
      if (ctx.gameDay >= end) {
        const defects = defectsAtCompletion(p.id, prof);
        log = [...log, { gameDay: ctx.gameDay, text: defects.length ? `Fertigstellung angezeigt. Bei der Begehung festgestellt: ${defects.join('; ')}.` : 'Fertigstellung angezeigt, Begehung ohne Mängel.' }];
        await tx.constructionProject.update({ where: { id: p.id }, data: { status: 'ACCEPTANCE', plannedEndGameDay: end, acceptanceDueGameDay: ctx.gameDay + 14, defects, log } });
        await sendLetter(tx, { ...base, sender: p.contractorName ?? 'Bauunternehmen', kind: 'AUFFORDERUNG', subject: `Fertigstellung und Abnahme: ${p.title}`, body: `Die Arbeiten sind abgeschlossen. Wir bitten um Abnahme binnen 14 Tagen.${defects.length ? `\n\nIhr Protokoll der Begehung nennt: ${defects.join('; ')}. Sie können die Beseitigung verlangen oder unter Minderung abnehmen.` : ''}\n\nOhne Rückmeldung gilt das Werk nach Fristablauf als abgenommen (§ 640 Abs. 2 BGB).` });
      } else if (end !== p.plannedEndGameDay) {
        await tx.constructionProject.update({ where: { id: p.id }, data: { plannedEndGameDay: end, log } });
      }
      continue;
    }
    if (p.status === 'DEFECTS' && p.plannedEndGameDay != null && ctx.gameDay >= p.plannedEndGameDay) {
      await tx.constructionProject.update({ where: { id: p.id }, data: { status: 'ACCEPTANCE', defects: [], acceptanceDueGameDay: ctx.gameDay + 14, log: [...asLog(p.log), { gameDay: ctx.gameDay, text: 'Mängel beseitigt, erneute Abnahme möglich.' }] } });
      await sendLetter(tx, { ...base, sender: p.contractorName ?? 'Bauunternehmen', kind: 'AUFFORDERUNG', subject: `Mängel beseitigt: ${p.title}`, body: 'Alle gerügten Mängel sind beseitigt. Bitte erklären Sie die Abnahme.' });
      continue;
    }
    if (p.status === 'ACCEPTANCE' && p.acceptanceDueGameDay != null && ctx.gameDay > p.acceptanceDueGameDay) {
      await finishProject(tx, ctx, c, p, 'FIKTIV');
    }
  }
}

/** Miete und Abschreibungen zum Monatsanfang. */
export async function runPremisesMonth(tx: Tx, ctx: WorldCtx, c: Company, label: string): Promise<{ opex: number; vatIn: number }> {
  let opex = 0;
  let vatIn = 0;
  const deductible = !c.kleinunternehmer;
  if (c.premisesKind !== 'HOMEOFFICE' && n(c.premisesRentCents) > 0 && c.ownerMemberId) {
    const net = n(c.premisesRentCents);
    const vat = c.premisesVat ? Math.round(net * 0.19) : 0;
    await moveBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay, amountCents: -(net + vat), counterparty: 'Vermieter', purpose: `Miete und Nebenkosten ${label}${c.premisesName ? ` – ${c.premisesName}` : ''}`, category: 'MIETE' });
    opex += deductible ? net : net + vat;
    vatIn += deductible ? vat : 0;
  }
  const assets = await tx.constructionProject.findMany({ where: { companyId: c.id, status: 'DONE', afaMonthsLeft: { gt: 0 } } });
  for (const a of assets) {
    opex += n(a.afaMonthlyCents);
    await tx.constructionProject.update({ where: { id: a.id }, data: { afaMonthsLeft: { decrement: 1 } } });
  }
  return { opex, vatIn };
}

// ---------------------------------------------------------------------------
// Ansicht
// ---------------------------------------------------------------------------

function quoteDto(q: ConstructionQuote, gameDay: number): QuoteDto {
  const visible = q.status !== 'PENDING';
  return {
    id: q.id,
    contractorName: q.contractorName,
    stars: q.stars / 10,
    reviews: q.reviews,
    status: q.status,
    arrivesGameDay: q.arrivesGameDay,
    priceNetCents: visible ? n(q.priceNetCents) : 0,
    durationDays: visible ? q.durationDays : 0,
    validUntilGameDay: q.validUntilGameDay,
    plan: visible ? (q.plan as [number, number, number]) : [0, 0, 0],
    warrantyYears: visible ? q.warrantyYears : 0,
    notes: visible ? q.notes : '',
    declined: visible && q.declined,
    declineReason: visible ? q.declineReason : null,
    discountAsked: q.discountAsked,
    discountBp: q.discountBp,
  };
  void gameDay;
}

export async function buildDto(tx: Tx, ctx: WorldCtx, c: Company): Promise<BuildDto> {
  const ci = await city(c.headquartersCityId);
  const projects = await tx.constructionProject.findMany({ where: { companyId: c.id, OR: [{ status: { notIn: ['DONE', 'CANCELLED'] } }, { createdGameDay: { gte: ctx.gameDay - 365 } }] }, include: { quotes: true }, orderBy: { createdGameDay: 'desc' } });
  const kind = c.premisesKind as PremisesKind;
  const fitting = fittingPremises(c.industryId);
  const dtos: ProjectDto[] = projects.map((p) => {
    const progress = p.status === 'BUILDING' && p.startGameDay != null && p.plannedEndGameDay != null ? Math.max(0, Math.min(99, Math.round(((ctx.gameDay - p.startGameDay) / Math.max(1, p.plannedEndGameDay - p.startGameDay)) * 100))) : p.status === 'DONE' || p.status === 'ACCEPTANCE' || p.status === 'DEFECTS' ? 100 : 0;
    return {
      id: p.id,
      type: p.type,
      typeLabel: PROJECT_TYPES[p.type as ProjectType].label,
      title: p.title,
      size: p.size,
      standard: p.standard,
      status: p.status,
      referenceCostCents: n(p.referenceCostCents),
      contractNetCents: n(p.contractNetCents),
      paidNetCents: n(p.paidNetCents),
      contractorName: p.contractorName,
      createdGameDay: p.createdGameDay,
      startGameDay: p.startGameDay,
      plannedEndGameDay: p.plannedEndGameDay,
      finishedGameDay: p.finishedGameDay,
      acceptanceDueGameDay: p.acceptanceDueGameDay,
      progressPct: progress,
      defects: Array.isArray(p.defects) ? (p.defects as string[]) : [],
      quotes: p.quotes.map((q) => quoteDto(q, ctx.gameDay)).sort((a, b) => (a.priceNetCents || 9e15) - (b.priceNetCents || 9e15)),
      log: asLog(p.log),
      effectText: effectText(scopeOf(p), c.premisesSqm, p.minderung),
    };
  });
  return {
    premises: { kind, label: PREMISES_KINDS[kind].label, name: c.premisesName, sqm: c.premisesSqm, rentCents: n(c.premisesRentCents), withVat: c.premisesVat, workplaces: workplacesFor(kind, c.premisesSqm) + c.workplacesBonus, locationBp: c.premisesLocationBp, depositCents: n(c.premisesDepositCents) },
    fitting,
    fittingLabel: PREMISES_KINDS[fitting].label,
    listings: premisesListings(ctx.worldId, ci.id, ci.rentIndex, c.industryId, monthKey(ctx)),
    projects: dtos,
    capacityBonusBp: c.capacityBonusBp,
    workplacesBonus: c.workplacesBonus,
  };
}
