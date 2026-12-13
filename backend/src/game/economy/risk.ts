/**
 * Betriebsereignisse mit Entscheidungen, Versicherungen und Steuerberater-Mandat.
 */
import {
  ADVISORS,
  ADVISOR_PACKAGES,
  DEDUCTIBLES,
  EVENT_DAILY_CHANCE,
  EVENT_DEFS,
  INSURANCES,
  advisorFeeCents,
  claimPayoutCents,
  contentsValueCents,
  industryEconomics,
  insurancePremiumCents,
  seededRng,
  suppliersFor,
  usesInventory,
  type AdvisorPackage,
  type BusinessEventDto,
  type EventKind,
  type InsuranceDto,
  type InsuranceKind,
  type RiskDto,
  type RiskProfile,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import type { BusinessEvent, Company, Insurance, Prisma } from '../../generated/prisma/client.js';
import { badRequest, conflict, notFound } from '../../http/errors.js';
import { addStat, eur, fmtDay, gameDate, moveBusiness, n, sendLetter, tryDebitBusiness } from './core.js';
import { placeOrder } from './inventory.js';
import { addLiability, submitFiling, type WorldCtx } from './taxes.js';

type Task = { day: number; type: 'CLAIM' | 'AUDIT' | 'QUOTA' | 'FINE' | 'VERDICT' | 'HEALTH'; amount?: number };
type EvData = { tasks?: Task[]; [k: string]: unknown };
const J = (d: EvData) => d as unknown as Prisma.InputJsonValue;

const baseOf = (ctx: WorldCtx, c: Pick<Company, 'id' | 'ownerMemberId'>) => ({ worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay, companyId: c.id });
const ymOf = (ctx: WorldCtx) => gameDate(ctx.gameStartDate, ctx.gameDay);
const WORKING = ['ACTIVE', 'NOTICE'] as const;

async function revenueYear(tx: Tx, ctx: WorldCtx, companyId: string) {
  const d = ymOf(ctx);
  const rows = await tx.companyMonthStat.findMany({ where: { companyId, year: { gte: d.year - 1 } } });
  const key = d.year * 12 + d.month;
  return rows.filter((r) => key - (r.year * 12 + r.month) >= 1 && key - (r.year * 12 + r.month) <= 12).reduce((s, r) => s + n(r.revenueNetCents), 0);
}

export async function riskProfile(tx: Tx, ctx: WorldCtx, c: Company): Promise<RiskProfile> {
  const [rev, inv, employees, ind] = await Promise.all([
    revenueYear(tx, ctx, c.id),
    tx.inventory.findUnique({ where: { companyId: c.id } }),
    tx.employee.count({ where: { companyId: c.id, status: { in: [...WORKING] } } }),
    tx.industry.findUnique({ where: { id: c.industryId }, select: { regulation: true } }),
  ]);
  return { industryId: c.industryId, regulation: ind?.regulation ?? 2, revenueYearCents: rev, premisesSqm: c.premisesSqm, stockValueCents: n(inv?.stockValueCents), employees };
}

async function activeInsurance(tx: Tx, ctx: WorldCtx, companyId: string, kind: InsuranceKind): Promise<Insurance | null> {
  const i = await tx.insurance.findFirst({ where: { companyId, kind, OR: [{ status: 'ACTIVE' }, { status: 'CANCELLED', endGameDay: { gt: ctx.gameDay } }] } });
  if (!i) return null;
  // Rechtsschutz: drei Monate Wartezeit
  if (kind === 'RECHTSSCHUTZ' && ctx.gameDay - i.startedGameDay < 90) return null;
  return i;
}

function setDisruption(c: Company, ctx: WorldCtx, bp: number, days: number) {
  const active = c.disruptionUntilDay != null && c.disruptionUntilDay >= ctx.gameDay;
  return { disruptionBp: Math.max(bp, active ? c.disruptionBp : 0), disruptionUntilDay: Math.max(ctx.gameDay + days - 1, active ? c.disruptionUntilDay! : 0) };
}

/** Kapazitätsfaktor durch Betriebsstörungen (1 = ungestört). */
export function disruptionFactor(c: Pick<Company, 'disruptionBp' | 'disruptionUntilDay'>, gameDay: number) {
  return c.disruptionUntilDay != null && c.disruptionUntilDay >= gameDay ? 1 - c.disruptionBp / 10000 : 1;
}

async function payNet(tx: Tx, ctx: WorldCtx, c: Company, net: number, counterparty: string, purpose: string) {
  if (net <= 0) return;
  const deductible = !c.kleinunternehmer && !industryEconomics(c.industryId).vatExempt;
  const vat = Math.round(net * 0.19);
  await moveBusiness(tx, c.id, { ...baseOf(ctx, c), amountCents: -(net + vat), counterparty, purpose, category: 'SONSTIGES' });
  const d = ymOf(ctx);
  await addStat(tx, c.id, d.year, d.month, deductible ? { opexNetCents: net, vatInCents: vat } : { opexNetCents: net + vat });
}

/** Versicherungsfall anmelden; Auszahlung nach 14 Tagen. */
async function fileClaim(tx: Tx, ctx: WorldCtx, c: Company, kind: InsuranceKind, damage: number, data: EvData): Promise<{ text: string; payout: number }> {
  const ins = await activeInsurance(tx, ctx, c.id, kind);
  if (!ins || damage <= 0) return { text: ins ? '' : `Keine ${INSURANCES[kind].label} – Sie tragen den Schaden selbst.`, payout: 0 };
  const prof = await riskProfile(tx, ctx, c);
  const r = claimPayoutCents(kind, damage, n(ins.deductibleCents), n(ins.sumInsuredCents), contentsValueCents(prof));
  await tx.insurance.update({ where: { id: ins.id }, data: { claims: { increment: 1 } } });
  if (r.payout > 0) (data.tasks ??= []).push({ day: ctx.gameDay + 14, type: 'CLAIM', amount: r.payout });
  return {
    payout: r.payout,
    text: `Schaden an die ${INSURANCES[kind].label} gemeldet: erstattet werden ${eur(r.payout)}${n(ins.deductibleCents) ? ` (Selbstbehalt ${eur(n(ins.deductibleCents))})` : ''}${r.underinsuredBp ? ` – Unterversicherung um ${(r.underinsuredBp / 100).toFixed(0)} %, daher nur anteilig` : ''}. Auszahlung in etwa 14 Tagen.`,
  };
}

// =============================================================================
// Ereignisse auslösen
// =============================================================================

async function eligibleKinds(tx: Tx, ctx: WorldCtx, c: Company): Promise<{ kind: EventKind; weight: number; data: EvData }[]> {
  const out: { kind: EventKind; weight: number; data: EvData }[] = [];
  const recent = await tx.businessEvent.findMany({ where: { companyId: c.id, createdGameDay: { gte: ctx.gameDay - 365 * 3 } }, select: { kind: true, createdGameDay: true } });
  const since = (k: EventKind) => Math.min(...recent.filter((r) => r.kind === k).map((r) => ctx.gameDay - r.createdGameDay), 99999);
  const add = (kind: EventKind, weight: number, data: EvData = {}) => {
    if (since(kind) > 120) out.push({ kind, weight: weight * EVENT_DEFS[kind].weight, data });
  };
  if (c.premisesKind !== 'HOMEOFFICE') add('WASSERSCHADEN', 1);
  if (c.operatingSinceDay != null && ctx.gameDay - c.operatingSinceDay >= 365 && since('BETRIEBSPRUEFUNG') > 365 * 3) add('BETRIEBSPRUEFUNG', 1);
  const security = await tx.grant.findFirst({ where: { companyId: c.id, measure: 'SECURITY', implementedGameDay: { not: null } } });
  add('HACKERANGRIFF', security ? 0.5 : 1, { security: !!security });
  const deal = await tx.customerDeal.findFirst({ where: { companyId: c.id, status: 'INVOICED', invoiceNetCents: { gte: 100_000n } }, orderBy: { invoiceNetCents: 'desc' } });
  if (deal) add('KUNDE_INSOLVENT', 1, { dealId: deal.id });
  if (usesInventory(c.industryId)) {
    const inv = await tx.inventory.findUnique({ where: { companyId: c.id } });
    if (inv) add('LIEFERANT_INSOLVENT', 1, { supplierKey: inv.supplierKey });
  }
  if (['gastronomie', 'lebensmittel'].includes(c.industryId)) add('GESUNDHEITSAMT', 1);
  add('HAFTPFLICHTFALL', ['gastronomie', 'bau', 'fitness', 'gesundheit', 'tourismus'].includes(c.industryId) ? 1.6 : 0.8);
  if (c.reputation >= 200) add('PRESSE', 1);
  return out;
}

async function maybeSpawnEvent(tx: Tx, ctx: WorldCtx, c: Company) {
  // In automatischen Tests werden Zufallsereignisse gezielt ausgelöst (RISK_EVENTS=false)
  if (process.env.RISK_EVENTS === 'false') return;
  if (c.operatingSinceDay == null || ctx.gameDay - c.operatingSinceDay < 30) return;
  const rng = seededRng('event', c.id, ctx.gameDay);
  if (rng() >= EVENT_DAILY_CHANCE) return;
  if (await tx.businessEvent.findFirst({ where: { companyId: c.id, status: 'OPEN' } })) return;
  const kinds = await eligibleKinds(tx, ctx, c);
  if (!kinds.length) return;
  let pick = rng() * kinds.reduce((s, k) => s + k.weight, 0);
  const chosen = kinds.find((k) => (pick -= k.weight) < 0) ?? kinds[0];
  await createEvent(tx, ctx, c, chosen.kind, chosen.data);
}

/** Ereignis anlegen (auch für Tests direkt aufrufbar). */
export async function createEvent(tx: Tx, ctx: WorldCtx, c: Company, kind: EventKind, data: EvData = {}) {
  const def = EVENT_DEFS[kind];
  const rng = seededRng('event-size', c.id, kind, ctx.gameDay);
  const inv = await tx.inventory.findUnique({ where: { companyId: c.id } });
  let damage = 0;
  let text = '';
  switch (kind) {
    case 'WASSERSCHADEN': {
      const repair = Math.round((150_000 + c.premisesSqm * 4_000) * (0.6 + rng()));
      const stockShare = inv && inv.stockUnits > 0 ? 0.15 + rng() * 0.25 : 0;
      data.repair = repair;
      data.stockShare = stockShare;
      damage = repair + Math.round(n(inv?.stockValueCents) * stockShare);
      text = `In der Nacht ist in Ihren Räumen eine Wasserleitung geplatzt. Böden, Einrichtung${stockShare ? ' und ein Teil des Warenlagers' : ''} sind betroffen. Geschätzter Schaden: ${eur(damage)}.`;
      break;
    }
    case 'BETRIEBSPRUEFUNG':
      text = `Das Finanzamt hat eine Außenprüfung für ${c.name} angeordnet (§ 193 AO). Geprüft werden die letzten Jahre: Umsatzsteuer, Gewerbesteuer und ${c.legalForm === 'UG' || c.legalForm === 'GMBH' ? 'Körperschaftsteuer' : 'Einkommensteuer'}. Beginn der Prüfung in 10 Tagen.`;
      break;
    case 'HACKERANGRIFF':
      text = `Heute früh waren alle Rechner gesperrt: Eine Ransomware hat Ihre Daten verschlüsselt. Die Erpresser verlangen 0,1 Bitcoin (ca. 6.000 €). Kundendaten könnten betroffen sein – nach Art. 33 DSGVO ist binnen 72 Stunden eine Meldung an die Datenschutzbehörde nötig.`;
      break;
    case 'KUNDE_INSOLVENT': {
      const d = await tx.customerDeal.findUnique({ where: { id: String(data.dealId) } });
      if (!d || d.status !== 'INVOICED') return null;
      const net = n(d.invoiceNetCents);
      const vat = n(d.invoiceVatCents);
      const ym = ymOf(ctx);
      // Forderung uneinbringlich: Umsatz und Umsatzsteuer berichtigen (§ 17 Abs. 2 UStG)
      await addStat(tx, c.id, ym.year, ym.month, { revenueNetCents: -net, vatOutCents: -vat });
      await tx.customerDeal.update({ where: { id: d.id }, data: { status: 'DEFAULTED' } });
      Object.assign(data, { customer: d.customerName, net, vat, units: d.units });
      damage = net + vat;
      text = `${d.customerName} hat Insolvenz angemeldet. Ihre offene Rechnung über ${eur(net + vat)} wird voraussichtlich nicht bezahlt. Die Umsatzsteuer (${eur(vat)}) wird in der nächsten Voranmeldung berichtigt.`;
      break;
    }
    case 'LIEFERANT_INSOLVENT': {
      const key = String(data.supplierKey ?? 'S1');
      const supplier = suppliersFor(ctx.worldId, c.industryId, c.headquartersCityId ?? '').find((s) => s.key === key);
      const orders = await tx.purchaseOrder.findMany({ where: { companyId: c.id, supplierKey: key, status: 'ORDERED' } });
      let lost = 0;
      for (const o of orders) {
        if (o.prepaid) lost += n(o.netCents) + n(o.vatCents);
        await tx.purchaseOrder.update({ where: { id: o.id }, data: { status: 'CANCELLED' } });
      }
      if (inv && inv.supplierKey === key) {
        const alt = suppliersFor(ctx.worldId, c.industryId, c.headquartersCityId ?? '').find((s) => s.key !== key && s.paymentDays > 0);
        if (alt) await tx.inventory.update({ where: { id: inv.id }, data: { supplierKey: alt.key } });
      }
      Object.assign(data, { supplierName: supplier?.name ?? key, lost, cancelled: orders.length, blockedUntil: ctx.gameDay + 90 });
      damage = lost;
      text = `${supplier?.name ?? 'Ihr Lieferant'} ist zahlungsunfähig und liefert nicht mehr.${orders.length ? ` ${orders.length} offene Bestellung(en) sind storniert.` : ''}${lost ? ` Ihre Vorkasse über ${eur(lost)} ist verloren (Anmeldung zur Insolvenztabelle ohne nennenswerte Quote).` : ''} Die automatische Nachbestellung läuft über einen anderen Lieferanten.`;
      break;
    }
    case 'GESUNDHEITSAMT':
      text = 'Bei einer unangemeldeten Kontrolle hat die Lebensmittelüberwachung Mängel festgestellt: unzureichende Kühlkettendokumentation und Reinigungsmängel in der Küche. Eine Nachkontrolle folgt.';
      break;
    case 'HAFTPFLICHTFALL':
      damage = Math.round((200_000 + rng() * 2_300_000) / 100) * 100;
      text = `Ein Kunde macht Schadensersatz geltend: Er sei in Ihrem Betrieb bzw. durch Ihre Leistung zu Schaden gekommen. Gefordert werden ${eur(damage)} (Behandlungskosten, Schmerzensgeld, Sachschaden).`;
      break;
    case 'PRESSE':
      text = 'Die Lokalzeitung möchte in einer Serie über junge Unternehmen der Stadt über Sie berichten und bittet um ein Interview mit Fotos in Ihrem Betrieb.';
      break;
  }
  data.text = text;
  const ev = await tx.businessEvent.create({ data: { worldId: ctx.worldId, companyId: c.id, memberId: c.ownerMemberId!, kind, createdGameDay: ctx.gameDay, deadlineGameDay: ctx.gameDay + def.decisionDays, damageCents: BigInt(damage), data: J(data) } });
  await sendLetter(tx, { ...baseOf(ctx, c), sender: def.sender, kind: kind === 'PRESSE' ? 'INFO' : 'AUFFORDERUNG', subject: def.title, body: `${text}\n\nBitte entscheiden Sie bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + def.decisionDays)} unter „Risiken & Versicherungen“.` });
  return ev;
}

function optionsFor(ev: Pick<BusinessEvent, 'kind'>, c: Pick<Company, 'industryId'>) {
  const def = EVENT_DEFS[ev.kind as EventKind];
  return def.options.filter((o) => !(ev.kind === 'KUNDE_INSOLVENT' && o.key === 'EIGENTUM' && !usesInventory(c.industryId))).map((o) => o.key);
}

// =============================================================================
// Entscheidung
// =============================================================================

export async function decideEvent(tx: Tx, ctx: WorldCtx, c: Company, eventId: string, option: string, auto = false) {
  const ev = await tx.businessEvent.findFirst({ where: { id: eventId, companyId: c.id } });
  if (!ev) throw notFound('Ereignis nicht gefunden.');
  if (ev.status !== 'OPEN') throw conflict('Hier wurde bereits entschieden.');
  if (!optionsFor(ev, c).includes(option)) throw badRequest('Diese Möglichkeit gibt es hier nicht.');
  const data = { ...((ev.data as EvData) ?? {}) };
  const rng = seededRng('event-choice', ev.id);
  const base = baseOf(ctx, c);
  const ym = ymOf(ctx);
  let cost = 0;
  const lines: string[] = [];
  let companyUpdate: Partial<Company> = {};
  const avgDaily = Math.round((await revenueYear(tx, ctx, c.id)) / 365);
  const margin = (await tx.industry.findUnique({ where: { id: c.industryId }, select: { grossMarginBp: true } }))?.grossMarginBp ?? 4000;

  switch (ev.kind as EventKind) {
    case 'WASSERSCHADEN': {
      const factor = option === 'NOTDIENST' ? 0.5 : 1;
      if (option === 'NOTDIENST') {
        cost = 90_000;
        await payNet(tx, ctx, c, cost, 'Notdienst & Bautrocknung', 'Notdienst Wasserschaden');
      }
      const repair = Math.round(Number(data.repair ?? 0) * factor);
      await payNet(tx, ctx, c, repair, 'Handwerksbetrieb', 'Reparatur Wasserschaden');
      const inv = await tx.inventory.findUnique({ where: { companyId: c.id } });
      let stockLoss = 0;
      const share = Number(data.stockShare ?? 0) * factor;
      if (inv && share > 0 && inv.stockUnits > 0) {
        const units = Math.round(inv.stockUnits * share);
        stockLoss = Math.round(n(inv.stockValueCents) * (units / inv.stockUnits));
        await tx.inventory.update({ where: { id: inv.id }, data: { stockUnits: { decrement: units }, stockValueCents: { decrement: BigInt(stockLoss) } } });
        await addStat(tx, c.id, ym.year, ym.month, { cogsNetCents: stockLoss });
        lines.push(`${units} Einheiten Ware sind unbrauchbar (${eur(stockLoss)}).`);
      }
      lines.push(`Reparaturkosten: ${eur(repair)} netto.`);
      companyUpdate = setDisruption(c, ctx, option === 'NOTDIENST' ? 6000 : 5000, option === 'NOTDIENST' ? 1 : 4);
      const claim = await fileClaim(tx, ctx, c, 'INHALT', repair + stockLoss + cost, data);
      if (claim.text) lines.push(claim.text);
      break;
    }
    case 'BETRIEBSPRUEFUNG': {
      if (option === 'BERATER') {
        cost = c.advisorPackage === 'KOMPLETT' && !advisorEnded(c, ctx) ? 0 : c.advisorPackage && !advisorEnded(c, ctx) ? 90_000 : 180_000;
        if (cost) await payNet(tx, ctx, c, cost, c.advisorKey ? ADVISORS.find((a) => a.key === c.advisorKey)!.name : 'Steuerberater', 'Honorar Begleitung Betriebsprüfung');
        lines.push(cost ? `Honorar für die Prüfungsbegleitung: ${eur(cost)} netto.` : 'Die Prüfungsbegleitung ist in Ihrem Mandat enthalten.');
      } else {
        companyUpdate = setDisruption(c, ctx, 2500, 5);
        lines.push('Sie begleiten die Prüfung selbst – das kostet Sie in den nächsten Tagen viel Zeit.');
      }
      (data.tasks ??= []).push({ day: ctx.gameDay + 12, type: 'AUDIT' });
      lines.push('Der Prüfungsbericht folgt in etwa 12 Tagen.');
      break;
    }
    case 'HACKERANGRIFF': {
      const security = !!data.security;
      let days = 8;
      let bp = 6000;
      if (option === 'FORENSIK') {
        cost = 450_000;
        await payNet(tx, ctx, c, cost, 'IT-Forensik', 'Incident Response und Datenwiederherstellung');
        days = 3;
        bp = 7000;
        lines.push('Die Forensiker stellen die Systeme aus Backups wieder her; die Meldung an die Datenschutzbehörde ist erfolgt.');
      } else if (option === 'LOESEGELD') {
        cost = 600_000;
        await moveBusiness(tx, c.id, { ...base, amountCents: -cost, counterparty: 'Unbekannt (Bitcoin)', purpose: 'Lösegeldzahlung', category: 'SONSTIGES' });
        await addStat(tx, c.id, ym.year, ym.month, { nonDeductibleCents: cost });
        if (rng() < 0.55) {
          days = 1;
          bp = 5000;
          lines.push('Die Erpresser haben einen Schlüssel geschickt – die meisten Daten sind wieder lesbar.');
        } else lines.push('Der gelieferte Schlüssel funktioniert nicht. Das Geld ist weg, die Systeme müssen neu aufgesetzt werden.');
      } else lines.push('Sie setzen alle Systeme selbst neu auf. Kunden bemerken den Ausfall.');
      if (security) days = Math.max(1, Math.ceil(days / 2));
      companyUpdate = { ...setDisruption(c, ctx, bp, days), ...(option !== 'FORENSIK' ? { reputation: Math.max(0, c.reputation - (option === 'SELBST' ? 15 : 10)) } : {}) };
      if (option !== 'FORENSIK' && rng() < 0.3) (data.tasks ??= []).push({ day: ctx.gameDay + 45, type: 'FINE', amount: 500_000 });
      if (option !== 'LOESEGELD') {
        const interruption = Math.round(avgDaily * days * (bp / 10000) * (margin / 10000));
        const claim = await fileClaim(tx, ctx, c, 'CYBER', (option === 'FORENSIK' ? cost : 0) + interruption, data);
        if (claim.text) lines.push(claim.text);
      } else if (await activeInsurance(tx, ctx, c.id, 'CYBER')) lines.push('Ihre Cyberversicherung erstattet Lösegeldzahlungen nicht.');
      break;
    }
    case 'KUNDE_INSOLVENT': {
      const gross = Number(data.net ?? 0) + Number(data.vat ?? 0);
      if (option === 'EIGENTUM') {
        const units = Math.max(1, Math.round(Number(data.units ?? 0) * 0.6));
        const value = Math.round(Number(data.net ?? 0) * (1 - margin / 10000) * 0.6);
        await tx.inventory.updateMany({ where: { companyId: c.id }, data: { stockUnits: { increment: units }, stockValueCents: { increment: BigInt(value) } } });
        await addStat(tx, c.id, ym.year, ym.month, { cogsNetCents: -value });
        cost = 30_000;
        await payNet(tx, ctx, c, cost, 'Spedition', 'Rücktransport Ware (Eigentumsvorbehalt)');
        lines.push(`${units} Einheiten zurückgeholt (Wert ${eur(value)}).`);
      } else {
        if (option === 'ANWALT') {
          const rs = await activeInsurance(tx, ctx, c.id, 'RECHTSSCHUTZ');
          cost = rs ? 0 : 60_000;
          if (cost) await payNet(tx, ctx, c, cost, 'Rechtsanwalt', 'Forderungsanmeldung Insolvenzverfahren');
          lines.push(rs ? 'Die Anwaltskosten trägt Ihre Rechtsschutzversicherung.' : 'Anwaltshonorar: 600 € netto.');
        }
        const quota = option === 'ANWALT' ? 0.08 + rng() * 0.1 : 0.03 + rng() * 0.09;
        (data.tasks ??= []).push({ day: ctx.gameDay + 90, type: 'QUOTA', amount: Math.round(gross * quota) });
        lines.push('Die Forderung ist zur Insolvenztabelle angemeldet. Eine Quote wird in etwa 90 Tagen ausgeschüttet.');
      }
      break;
    }
    case 'LIEFERANT_INSOLVENT': {
      if (option === 'EXPRESS') {
        const regional = suppliersFor(ctx.worldId, c.industryId, c.headquartersCityId ?? '').find((s) => s.kind === 'REGIONAL');
        const inv = await tx.inventory.findUnique({ where: { companyId: c.id } });
        if (regional && inv) {
          try {
            const r = await placeOrder(tx, ctx, c, regional.key, Math.max(regional.minOrderUnits, inv.reorderQty || regional.minOrderUnits));
            lines.push(r.message);
          } catch (e) {
            lines.push(`Nachkauf nicht möglich: ${(e as Error).message}`);
          }
        }
      } else lines.push('Sie warten ab. Prüfen Sie Ihren Bestand.');
      break;
    }
    case 'GESUNDHEITSAMT': {
      if (option === 'BEHEBEN') {
        cost = 120_000;
        await payNet(tx, ctx, c, cost, 'Hygienefachbetrieb', 'Behebung Hygienemängel');
        lines.push('Die Mängel sind behoben. Die Nachkontrolle war ohne Beanstandung.');
      } else {
        const rs = await activeInsurance(tx, ctx, c.id, 'RECHTSSCHUTZ');
        if (!rs) {
          cost = 80_000;
          await payNet(tx, ctx, c, cost, 'Rechtsanwalt', 'Widerspruch Lebensmittelüberwachung');
        }
        (data.tasks ??= []).push({ day: ctx.gameDay + 14, type: 'HEALTH', amount: rs ? 1 : 0 });
        lines.push(`Widerspruch eingelegt${rs ? ' (Anwaltskosten trägt die Rechtsschutzversicherung)' : ' – Anwaltshonorar 800 € netto'}. Entscheidung in etwa 14 Tagen.`);
      }
      break;
    }
    case 'HAFTPFLICHTFALL': {
      const damage = n(ev.damageCents);
      const ins = await activeInsurance(tx, ctx, c.id, 'HAFTPFLICHT');
      if (ins) {
        const justified = option === 'ANERKENNEN' || rng() < 0.5;
        if (justified) {
          const ded = Math.min(damage, n(ins.deductibleCents));
          if (ded) await moveBusiness(tx, c.id, { ...base, amountCents: -ded, counterparty: 'Betriebshaftpflicht', purpose: 'Selbstbehalt Haftpflichtschaden', category: 'VERSICHERUNG' });
          if (ded) await addStat(tx, c.id, ym.year, ym.month, { opexNetCents: ded });
          await tx.insurance.update({ where: { id: ins.id }, data: { claims: { increment: 1 } } });
          lines.push(`Ihre Betriebshaftpflicht reguliert den Schaden${ded ? `; Sie tragen den Selbstbehalt von ${eur(ded)}` : ''}.`);
        } else lines.push('Ihr Haftpflichtversicherer hat die Forderung als unbegründet zurückgewiesen (passiver Rechtsschutz). Für Sie entstehen keine Kosten.');
      } else if (option === 'ANERKENNEN') {
        cost = damage;
        await moveBusiness(tx, c.id, { ...base, amountCents: -damage, counterparty: 'Geschädigter Kunde', purpose: 'Schadensersatz', category: 'SONSTIGES' });
        await addStat(tx, c.id, ym.year, ym.month, { opexNetCents: damage });
        lines.push(`Ohne Betriebshaftpflicht zahlen Sie den Schaden selbst: ${eur(damage)}.`);
      } else {
        (data.tasks ??= []).push({ day: ctx.gameDay + 60, type: 'VERDICT', amount: damage });
        lines.push('Die Gegenseite hat Klage erhoben. Das Urteil wird in etwa 60 Tagen erwartet.');
      }
      break;
    }
    case 'PRESSE': {
      if (option === 'INTERVIEW') {
        const boostFree = !c.demandBoostStartDay || ctx.gameDay > c.demandBoostStartDay + c.demandBoostDays;
        companyUpdate = { ...setDisruption(c, ctx, 3000, 1), reputation: Math.min(1000, c.reputation + 25), ...(boostFree ? { demandBoostBp: 1500, demandBoostStartDay: ctx.gameDay, demandBoostDays: 14 } : {}) };
        lines.push('Der Artikel erscheint morgen – mehr Menschen kennen jetzt Ihr Unternehmen.');
      } else lines.push('Sie haben die Anfrage abgelehnt.');
      break;
    }
  }
  if (Object.keys(companyUpdate).length) await tx.company.update({ where: { id: c.id }, data: companyUpdate });
  const outcome = `${auto ? 'Keine Entscheidung bis zur Frist – ' : ''}${lines.join(' ')}`.slice(0, 800);
  const pending = data.tasks?.length ?? 0;
  await tx.businessEvent.update({
    where: { id: ev.id },
    data: { status: pending ? 'DECIDED' : 'DONE', choice: option, decidedGameDay: ctx.gameDay, costCents: BigInt(cost), data: J(data), outcome, followUpGameDay: pending ? Math.min(...data.tasks!.map((t) => t.day)) : null, claimKind: data.tasks?.some((t) => t.type === 'CLAIM') ? EVENT_DEFS[ev.kind as EventKind].insurance : null, claimPayoutCents: BigInt(data.tasks?.filter((t) => t.type === 'CLAIM').reduce((s, t) => s + (t.amount ?? 0), 0) ?? 0) },
  });
  return outcome;
}

const advisorEnded = (c: Pick<Company, 'advisorEndDay'>, ctx: WorldCtx) => c.advisorEndDay != null && c.advisorEndDay <= ctx.gameDay;

// =============================================================================
// Folgetermine
// =============================================================================

async function runFollowUps(tx: Tx, ctx: WorldCtx, c: Company) {
  const evs = await tx.businessEvent.findMany({ where: { companyId: c.id, status: 'DECIDED', followUpGameDay: { lte: ctx.gameDay } } });
  const base = baseOf(ctx, c);
  const ym = ymOf(ctx);
  for (const ev of evs) {
    const data = { ...((ev.data as EvData) ?? {}) };
    const due = (data.tasks ?? []).filter((t) => t.day <= ctx.gameDay);
    const rest = (data.tasks ?? []).filter((t) => t.day > ctx.gameDay);
    const notes: string[] = [];
    for (const t of due) {
      const rng = seededRng('followup', ev.id, t.type);
      if (t.type === 'CLAIM' && t.amount) {
        await moveBusiness(tx, c.id, { ...base, amountCents: t.amount, counterparty: 'Versicherung', purpose: `Versicherungsleistung: ${EVENT_DEFS[ev.kind as EventKind].title}`.slice(0, 160), category: 'VERSICHERUNG' });
        await addStat(tx, c.id, ym.year, ym.month, { opexNetCents: -t.amount });
        await sendLetter(tx, { ...base, sender: 'Versicherung – Schadenabteilung', kind: 'INFO', subject: 'Schadenregulierung', body: `Wir haben Ihren Schaden geprüft und ${eur(t.amount)} auf Ihr Geschäftskonto überwiesen.` });
        notes.push(`Versicherung zahlte ${eur(t.amount)}.`);
      } else if (t.type === 'AUDIT') {
        const rev = await revenueYear(tx, ctx, c.id);
        const advisor = ev.choice === 'BERATER' ? (ADVISORS.find((a) => a.key === c.advisorKey)?.quality ?? 0.85) : 0;
        const factor = ev.choice === 'BERATER' ? 1.4 - advisor : 1.3;
        const finding = Math.round((rev * (0.002 + rng() * 0.02) * factor) / 100) * 100;
        if (finding < 20_000) {
          await sendLetter(tx, { ...base, authority: 'FINANZAMT', kind: 'BESCHEID', subject: 'Prüfungsbericht: keine Beanstandungen', body: 'Die Außenprüfung hat zu keinen nennenswerten Feststellungen geführt. Die Prüfung ist abgeschlossen.' });
          notes.push('Prüfung ohne Beanstandungen.');
        } else {
          const interest = Math.round(finding * 0.0015 * 18);
          await addLiability(tx, ctx, c, { kind: 'TAX', label: 'Mehrsteuern lt. Betriebsprüfung inkl. Zinsen (§ 233a AO)', amountCents: finding + interest, dueGameDay: ctx.gameDay + 30 });
          await sendLetter(tx, { ...base, authority: 'FINANZAMT', kind: 'BESCHEID', subject: 'Prüfungsbericht und geänderte Bescheide', body: `Die Außenprüfung hat Feststellungen ergeben (u. a. nicht anerkannte Betriebsausgaben, fehlende Belege, Vorsteuerkürzungen). Mehrsteuern: ${eur(finding)}, Zinsen nach § 233a AO: ${eur(interest)}. Zahlbar bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + 30)}.` });
          notes.push(`Mehrsteuern ${eur(finding + interest)}.`);
        }
      } else if (t.type === 'QUOTA' && t.amount) {
        const gross = Number(data.net ?? 0) + Number(data.vat ?? 0);
        const vatPart = gross ? Math.round((t.amount * Number(data.vat ?? 0)) / gross) : 0;
        await moveBusiness(tx, c.id, { ...base, amountCents: t.amount, counterparty: 'Insolvenzverwaltung', purpose: `Quote Insolvenzverfahren ${String(data.customer ?? '')}`.slice(0, 160), category: 'ERLOESE' });
        await addStat(tx, c.id, ym.year, ym.month, { revenueNetCents: t.amount - vatPart, vatOutCents: vatPart });
        await sendLetter(tx, { ...base, sender: 'Insolvenzverwaltung', kind: 'INFO', subject: `Ausschüttung: ${String(data.customer ?? 'Insolvenzverfahren')}`, body: `Auf Ihre angemeldete Forderung über ${eur(gross)} wird eine Quote von ${eur(t.amount)} ausgeschüttet. Die darin enthaltene Umsatzsteuer (${eur(vatPart)}) ist wieder abzuführen.` });
        notes.push(`Quote ${eur(t.amount)} erhalten.`);
      } else if (t.type === 'FINE' && t.amount) {
        await moveBusiness(tx, c.id, { ...base, amountCents: -t.amount, counterparty: 'Landesdatenschutzbehörde', purpose: 'Bußgeld Verstoß Meldepflicht Art. 33 DSGVO', category: 'SONSTIGES' });
        await addStat(tx, c.id, ym.year, ym.month, { nonDeductibleCents: t.amount });
        await sendLetter(tx, { ...base, sender: 'Landesdatenschutzbehörde', kind: 'BESCHEID', subject: 'Bußgeldbescheid nach DSGVO', body: `Ihr Unternehmen hat den Hackerangriff mit Zugriff auf Kundendaten nicht fristgerecht gemeldet (Art. 33 DSGVO). Bußgeld: ${eur(t.amount)}.` });
        notes.push(`DSGVO-Bußgeld ${eur(t.amount)}.`);
      } else if (t.type === 'HEALTH') {
        const ok = rng() < (t.amount ? 0.6 : 0.4);
        if (ok) {
          await sendLetter(tx, { ...base, sender: EVENT_DEFS.GESUNDHEITSAMT.sender, kind: 'BESCHEID', subject: 'Widerspruch erfolgreich', body: 'Ihrem Widerspruch wird abgeholfen. Es bleibt bei einer Verwarnung ohne Bußgeld.' });
          notes.push('Widerspruch erfolgreich.');
        } else {
          await moveBusiness(tx, c.id, { ...base, amountCents: -250_000, counterparty: 'Gesundheitsamt', purpose: 'Bußgeld Lebensmittelhygiene', category: 'SONSTIGES' });
          await addStat(tx, c.id, ym.year, ym.month, { nonDeductibleCents: 250_000 });
          const fresh = await tx.company.findUniqueOrThrow({ where: { id: c.id } });
          await tx.company.update({ where: { id: c.id }, data: { ...setDisruption(fresh, ctx, 10000, 3), reputation: Math.max(0, fresh.reputation - 40) } });
          await sendLetter(tx, { ...base, sender: EVENT_DEFS.GESUNDHEITSAMT.sender, kind: 'BESCHEID', subject: 'Widerspruch zurückgewiesen – Bußgeld und Schließung', body: 'Ihr Widerspruch wird zurückgewiesen. Bußgeld: 2.500 €. Der Betrieb wird für 3 Tage bis zur Nachkontrolle geschlossen. Die Lokalpresse hat über den Fall berichtet.' });
          notes.push('Bußgeld 2.500 €, 3 Tage geschlossen.');
        }
      } else if (t.type === 'VERDICT' && t.amount) {
        const won = rng() < 0.4;
        const rs = await activeInsurance(tx, ctx, c.id, 'RECHTSSCHUTZ');
        if (won) {
          await sendLetter(tx, { ...base, sender: 'Amtsgericht', kind: 'BESCHEID', subject: 'Urteil: Klage abgewiesen', body: 'Das Gericht hat die Schadensersatzklage abgewiesen. Die Kosten des Verfahrens trägt die Gegenseite.' });
          notes.push('Prozess gewonnen.');
        } else {
          const costs = rs ? 0 : 300_000;
          await moveBusiness(tx, c.id, { ...base, amountCents: -(t.amount + costs), counterparty: 'Gegenseite / Gerichtskasse', purpose: 'Schadensersatz laut Urteil inkl. Verfahrenskosten', category: 'SONSTIGES' });
          await addStat(tx, c.id, ym.year, ym.month, { opexNetCents: t.amount + costs });
          await sendLetter(tx, { ...base, sender: 'Amtsgericht', kind: 'BESCHEID', subject: 'Urteil: Verurteilung zum Schadensersatz', body: `Sie werden zur Zahlung von ${eur(t.amount)} verurteilt.${costs ? ` Zusätzlich tragen Sie Gerichts- und Anwaltskosten von ${eur(costs)}.` : ' Die Verfahrenskosten übernimmt Ihre Rechtsschutzversicherung.'}` });
          notes.push(`Prozess verloren: ${eur(t.amount + costs)}.`);
        }
      }
    }
    data.tasks = rest;
    await tx.businessEvent.update({ where: { id: ev.id }, data: { data: J(data), status: rest.length ? 'DECIDED' : 'DONE', followUpGameDay: rest.length ? Math.min(...rest.map((t) => t.day)) : null, outcome: `${ev.outcome ?? ''} ${notes.join(' ')}`.trim().slice(0, 800) } });
  }
}

// =============================================================================
// Versicherungen
// =============================================================================

/** Bestandskunden und neue Unternehmen: Betriebshaftpflicht wie bisher. */
async function ensureInsurances(tx: Tx, ctx: WorldCtx, c: Company) {
  if (c.insurancesInit) return;
  const prof = await riskProfile(tx, ctx, c);
  await tx.insurance.create({ data: { worldId: ctx.worldId, companyId: c.id, kind: 'HAFTPFLICHT', deductibleCents: 0n, premiumCents: BigInt(insurancePremiumCents('HAFTPFLICHT', prof, 0, 0, 0)), startedGameDay: ctx.gameDay } });
  await tx.company.update({ where: { id: c.id }, data: { insurancesInit: true } });
}

/** Monatsbeiträge (am Monatsersten). Gibt den Aufwand zurück. */
export async function runInsuranceMonth(tx: Tx, ctx: WorldCtx, c: Company, label: string): Promise<number> {
  if (c.status !== 'ACTIVE') return 0;
  await ensureInsurances(tx, ctx, c);
  const prof = await riskProfile(tx, ctx, c);
  const list = await tx.insurance.findMany({ where: { companyId: c.id, status: 'ACTIVE' } });
  let opex = 0;
  for (const i of list) {
    const premium = insurancePremiumCents(i.kind as InsuranceKind, prof, n(i.deductibleCents), n(i.sumInsuredCents), i.claims);
    const ok = await tryDebitBusiness(tx, c.id, { ...baseOf(ctx, c), amountCents: -premium, counterparty: 'Versicherung', purpose: `${INSURANCES[i.kind as InsuranceKind].label} ${label}`, category: 'VERSICHERUNG' });
    if (ok) {
      opex += premium;
      await tx.insurance.update({ where: { id: i.id }, data: { premiumCents: BigInt(premium), missedPayments: 0 } });
      continue;
    }
    const missed = i.missedPayments + 1;
    if (missed >= 2) {
      await tx.insurance.update({ where: { id: i.id }, data: { status: 'CANCELLED', endGameDay: ctx.gameDay, missedPayments: missed } });
      await sendLetter(tx, { ...baseOf(ctx, c), sender: 'Versicherung', kind: 'WARNUNG', subject: `Kündigung: ${INSURANCES[i.kind as InsuranceKind].label}`, body: 'Wegen wiederholt nicht gezahlter Beiträge kündigen wir den Vertrag fristlos (§ 38 VVG). Ab sofort besteht kein Versicherungsschutz.' });
    } else {
      await tx.insurance.update({ where: { id: i.id }, data: { premiumCents: BigInt(premium), missedPayments: missed } });
      await sendLetter(tx, { ...baseOf(ctx, c), sender: 'Versicherung', kind: 'MAHNUNG', subject: `Beitrag nicht gezahlt: ${INSURANCES[i.kind as InsuranceKind].label}`, body: `Der Beitrag von ${eur(premium)} konnte nicht eingezogen werden. Bleibt auch der nächste Beitrag aus, kündigen wir den Vertrag und Sie verlieren den Versicherungsschutz.` });
    }
  }
  return opex;
}

export async function takeInsurance(tx: Tx, ctx: WorldCtx, c: Company, input: { kind: InsuranceKind; deductibleCents: number; sumInsuredCents?: number }) {
  if (c.status !== 'ACTIVE' && c.status !== 'FOUNDED') throw conflict('Versicherungen sind erst nach der Gründung möglich.');
  if (!(DEDUCTIBLES as readonly number[]).includes(input.deductibleCents)) throw badRequest('Ungültiger Selbstbehalt.');
  const prof = await riskProfile(tx, ctx, c);
  const sum = input.kind === 'INHALT' ? Math.max(500_000, input.sumInsuredCents ?? contentsValueCents(prof)) : 0;
  const premium = insurancePremiumCents(input.kind, prof, input.deductibleCents, sum, 0);
  await ensureInsurances(tx, ctx, c);
  const existing = await tx.insurance.findFirst({ where: { companyId: c.id, kind: input.kind, status: 'ACTIVE' } });
  if (existing) {
    await tx.insurance.update({ where: { id: existing.id }, data: { deductibleCents: BigInt(input.deductibleCents), sumInsuredCents: BigInt(sum), premiumCents: BigInt(insurancePremiumCents(input.kind, prof, input.deductibleCents, sum, existing.claims)) } });
    return `${INSURANCES[input.kind].label} angepasst.`;
  }
  await tx.insurance.create({ data: { worldId: ctx.worldId, companyId: c.id, kind: input.kind, deductibleCents: BigInt(input.deductibleCents), sumInsuredCents: BigInt(sum), premiumCents: BigInt(premium), startedGameDay: ctx.gameDay } });
  await sendLetter(tx, { ...baseOf(ctx, c), sender: 'Versicherung', kind: 'INFO', subject: `Versicherungsschein: ${INSURANCES[input.kind].label}`, body: `Ihr Vertrag beginnt heute. Monatsbeitrag ${eur(premium)} inkl. Versicherungsteuer, Selbstbehalt ${eur(input.deductibleCents)}${sum ? `, Versicherungssumme ${eur(sum)}` : ''}.${input.kind === 'RECHTSSCHUTZ' ? ' Wartezeit: 3 Monate.' : ''}` });
  return `${INSURANCES[input.kind].label} abgeschlossen: ${eur(premium)} im Monat.`;
}

export async function cancelInsurance(tx: Tx, ctx: WorldCtx, c: Company, id: string) {
  const i = await tx.insurance.findFirst({ where: { id, companyId: c.id, status: 'ACTIVE' } });
  if (!i) throw notFound('Vertrag nicht gefunden.');
  const d = ymOf(ctx);
  // Kündigung zum Monatsende: Schutz bis zum nächsten Monatsersten
  const end = ctx.gameDay + (new Date(Date.UTC(d.year, d.month, 0)).getUTCDate() - d.day) + 1;
  await tx.insurance.update({ where: { id: i.id }, data: { status: 'CANCELLED', endGameDay: end } });
  return `${INSURANCES[i.kind as InsuranceKind].label} gekündigt – Schutz besteht bis ${fmtDay(ctx.gameStartDate, end - 1)}.`;
}

// =============================================================================
// Steuerberater
// =============================================================================

async function avgMonthlyRevenue(tx: Tx, ctx: WorldCtx, c: Company) {
  const months = Math.max(1, Math.min(12, c.operatingSinceDay != null ? Math.floor((ctx.gameDay - c.operatingSinceDay) / 30) : 1));
  return Math.round((await revenueYear(tx, ctx, c.id)) / months);
}

export async function hireAdvisor(tx: Tx, ctx: WorldCtx, c: Company, key: string, pkg: AdvisorPackage) {
  if (c.status !== 'ACTIVE' && c.status !== 'FOUNDED') throw conflict('Erst nach der Gründung möglich.');
  const a = ADVISORS.find((x) => x.key === key);
  if (!a) throw badRequest('Kanzlei unbekannt.');
  const fee = advisorFeeCents(pkg, key, await avgMonthlyRevenue(tx, ctx, c), await tx.employee.count({ where: { companyId: c.id, status: { in: [...WORKING] } } }));
  await tx.company.update({ where: { id: c.id }, data: { advisorKey: key, advisorPackage: pkg, advisorSinceDay: c.advisorKey === key ? c.advisorSinceDay : ctx.gameDay, advisorEndDay: null } });
  await sendLetter(tx, { ...baseOf(ctx, c), sender: a.name, kind: 'INFO', subject: 'Mandatsbestätigung', body: `Vielen Dank für Ihr Vertrauen. Wir übernehmen ab sofort: ${ADVISOR_PACKAGES[pkg].includes.join(', ')}.\n\nPauschalhonorar derzeit ${eur(fee)} netto im Monat (angepasst an Umsatz und Mitarbeiterzahl). Ihre Vollmacht beim Finanzamt ist eingetragen.` });
  return `${a.name} beauftragt (${ADVISOR_PACKAGES[pkg].label}, ca. ${eur(fee)} netto/Monat).`;
}

export async function endAdvisor(tx: Tx, ctx: WorldCtx, c: Company) {
  if (!c.advisorKey || advisorEnded(c, ctx)) throw conflict('Kein laufendes Mandat.');
  const d = ymOf(ctx);
  // Kündigung zum Quartalsende
  const qEndMonth = Math.ceil(d.month / 3) * 3;
  const end = gameDayOf(ctx, d.year, qEndMonth + 1, 1, d);
  await tx.company.update({ where: { id: c.id }, data: { advisorEndDay: end } });
  return `Mandat gekündigt zum Quartalsende (${fmtDay(ctx.gameStartDate, end - 1)}).`;
}

function gameDayOf(ctx: WorldCtx, year: number, month: number, day: number, now: { year: number; month: number; day: number }) {
  const target = Date.UTC(month > 12 ? year + 1 : year, (month - 1) % 12, day);
  const cur = Date.UTC(now.year, now.month - 1, now.day);
  return ctx.gameDay + Math.round((target - cur) / 86_400_000);
}

async function runAdvisorDay(tx: Tx, ctx: WorldCtx, c: Company, firstOfMonth: boolean) {
  if (!c.advisorKey || !c.advisorPackage) return;
  const a = ADVISORS.find((x) => x.key === c.advisorKey)!;
  if (advisorEnded(c, ctx)) {
    await tx.company.update({ where: { id: c.id }, data: { advisorKey: null, advisorPackage: null, advisorSinceDay: null, advisorEndDay: null } });
    await sendLetter(tx, { ...baseOf(ctx, c), sender: a.name, kind: 'INFO', subject: 'Mandat beendet', body: 'Unser Mandat ist beendet. Ab sofort sind Sie selbst für Ihre Steuererklärungen und Voranmeldungen verantwortlich.' });
    return;
  }
  if (firstOfMonth && (c.advisorSinceDay ?? ctx.gameDay) < ctx.gameDay) {
    const fee = advisorFeeCents(c.advisorPackage as AdvisorPackage, c.advisorKey, await avgMonthlyRevenue(tx, ctx, c), await tx.employee.count({ where: { companyId: c.id, status: { in: [...WORKING] } } }));
    await payNet(tx, ctx, c, fee, a.name, `Steuerberatung ${ADVISOR_PACKAGES[c.advisorPackage as AdvisorPackage].label}`);
  }
  // Erklärungen nach Ende des Zeitraums übermitteln
  const types = c.advisorPackage === 'KOMPLETT' ? undefined : (['UST_VA'] as const);
  const filings = await tx.taxFiling.findMany({ where: { companyId: c.id, status: { in: ['OPEN', 'ESTIMATED'] }, periodEndDay: { lt: ctx.gameDay - 2 }, ...(types ? { taxType: { in: [...types] } } : {}) } });
  for (const f of filings) {
    await submitFiling(tx, ctx, f);
    await sendLetter(tx, { ...baseOf(ctx, c), sender: a.name, kind: 'INFO', subject: `Übermittelt: ${f.label}`, body: `Wir haben die ${f.label} für Sie an das Finanzamt übermittelt.` });
  }
}

// =============================================================================
// Tageslauf & DTO
// =============================================================================

export async function runRiskDay(tx: Tx, ctx: WorldCtx) {
  const firstOfMonth = ymOf(ctx).day === 1;
  const companies = await tx.company.findMany({ where: { worldId: ctx.worldId, isNpc: false, status: 'ACTIVE', ownerMemberId: { not: null } } });
  for (const c of companies) {
    const open = await tx.businessEvent.findMany({ where: { companyId: c.id, status: 'OPEN', deadlineGameDay: { lt: ctx.gameDay } } });
    for (const ev of open) await decideEvent(tx, ctx, await tx.company.findUniqueOrThrow({ where: { id: c.id } }), ev.id, EVENT_DEFS[ev.kind as EventKind].defaultOption, true);
    await runFollowUps(tx, ctx, await tx.company.findUniqueOrThrow({ where: { id: c.id } }));
    await runAdvisorDay(tx, ctx, c, firstOfMonth);
    await maybeSpawnEvent(tx, ctx, await tx.company.findUniqueOrThrow({ where: { id: c.id } }));
  }
}

function eventDto(ev: BusinessEvent, c: Company): BusinessEventDto {
  const data = (ev.data as EvData) ?? {};
  return {
    id: ev.id,
    kind: ev.kind as BusinessEventDto['kind'],
    status: ev.status as BusinessEventDto['status'],
    createdGameDay: ev.createdGameDay,
    deadlineGameDay: ev.deadlineGameDay,
    choice: ev.choice,
    damageCents: n(ev.damageCents),
    costCents: n(ev.costCents),
    followUpGameDay: ev.followUpGameDay,
    claimKind: ev.claimKind,
    claimPayoutCents: n(ev.claimPayoutCents),
    text: String(data.text ?? ''),
    options: optionsFor(ev, c),
    outcome: ev.outcome,
  };
}

function insuranceDto(i: Insurance): InsuranceDto {
  return { id: i.id, kind: i.kind as InsuranceDto['kind'], status: i.status as InsuranceDto['status'], deductibleCents: n(i.deductibleCents), sumInsuredCents: n(i.sumInsuredCents), premiumCents: n(i.premiumCents), claims: i.claims, startedGameDay: i.startedGameDay, endGameDay: i.endGameDay };
}

export async function riskDto(tx: Tx, ctx: WorldCtx, c: Company): Promise<RiskDto> {
  const prof = await riskProfile(tx, ctx, c);
  const [ins, evs] = await Promise.all([
    tx.insurance.findMany({ where: { companyId: c.id, OR: [{ status: 'ACTIVE' }, { endGameDay: { gte: ctx.gameDay - 60 } }] }, orderBy: { startedGameDay: 'asc' } }),
    tx.businessEvent.findMany({ where: { companyId: c.id }, orderBy: { createdGameDay: 'desc' }, take: 25 }),
  ]);
  const avg = await avgMonthlyRevenue(tx, ctx, c);
  return {
    profile: prof,
    contentsValueCents: contentsValueCents(prof),
    insurances: ins.map(insuranceDto),
    events: evs.map((e) => eventDto(e, c)),
    disruptionBp: c.disruptionUntilDay != null && c.disruptionUntilDay >= ctx.gameDay ? c.disruptionBp : 0,
    disruptionUntilDay: c.disruptionUntilDay != null && c.disruptionUntilDay >= ctx.gameDay ? c.disruptionUntilDay : null,
    advisor:
      c.advisorKey && c.advisorPackage
        ? { key: c.advisorKey, package: c.advisorPackage as AdvisorPackage, sinceDay: c.advisorSinceDay ?? ctx.gameDay, endDay: c.advisorEndDay, feeCents: advisorFeeCents(c.advisorPackage as AdvisorPackage, c.advisorKey, avg, prof.employees) }
        : null,
    avgMonthlyRevenueCents: avg,
  };
}
