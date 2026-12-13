/**
 * Kundenaufträge: Anfragen, Verhandlung, Lieferung über die eigene Kapazität,
 * Rechnung (Soll-Versteuerung), Zahlungseingang, Verzug und Forderungsausfall (§ 17 UStG).
 */
import {
  CREDIT_CHECK_NET_CENTS,
  CUSTOMER_PROFILES,
  CREDIT_RATINGS,
  capacityPerDay,
  industryEconomics,
  latePenaltyCents,
  maybeGenerateRequest,
  minDeliveryDays,
  moodLabel,
  paymentBehaviour,
  respondToOffer,
  seededRng,
  unitCostCents,
  weekdayFactor,
  type CreditRating,
  type CustomerDealDto,
  type CustomerKind,
  type DealLogEntry,
  type PlayerOffer,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import type { Company, CustomerDeal } from '../../generated/prisma/client.js';
import { badRequest, conflict, notFound } from '../../http/errors.js';
import { addStat, eur, fmtDay, gameDate, moveBusiness, n, sendLetter, tryDebitBusiness } from './core.js';
import type { WorldCtx } from './taxes.js';
import { takeStock, type StockSession } from './inventory.js';

type DealCompany = Pick<Company, 'id' | 'name' | 'industryId' | 'ownerMemberId' | 'kleinunternehmer' | 'reputation' | 'marketingMonthlyCents' | 'priceCents' | 'status'>;

const asLog = (v: unknown): DealLogEntry[] => (Array.isArray(v) ? (v as DealLogEntry[]) : []);

function vatInfo(c: Pick<Company, 'kleinunternehmer' | 'industryId'>) {
  const eco = industryEconomics(c.industryId);
  const charges = !c.kleinunternehmer && !eco.vatExempt;
  return { charges, rateBp: charges ? eco.vatRateBp : 0, inputRateBp: eco.vatRateBp === 700 ? 700 : 1900 };
}

/** Heutige Kapazität in Einheiten (deterministisch, wie im Geschäftstag). */
function capacityToday(c: DealCompany, gameDay: number, weekday: number, capMult = 1) {
  const eco = industryEconomics(c.industryId);
  if (weekdayFactor(eco.weekend, weekday) === 0) return 0;
  const cap = capacityPerDay(c.industryId) * capMult;
  const r = seededRng('dealcap', c.id, gameDay)();
  return Math.floor(cap) + (r < cap - Math.floor(cap) ? 1 : 0);
}

/**
 * Tageslauf der Aufträge eines Unternehmens. Gibt den Anteil der Kapazität zurück,
 * den Großaufträge heute belegen (für die Laufkundschaft bleibt der Rest).
 */
export interface DealDayOpts {
  stock?: StockSession;
  capMult: number;
  requestFactor: number;
  budgetBonusBp: number;
}

export async function runDealsDay(tx: Tx, ctx: WorldCtx, c: DealCompany & { grossMarginBp: number }, cityName: string, purchasingPower: number, weekday: number, opts: DealDayOpts = { capMult: 1, requestFactor: 1, budgetBonusBp: 0 }): Promise<number> {
  if (!c.ownerMemberId) return 0;
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay };
  const date = gameDate(ctx.gameStartDate, ctx.gameDay);
  const vat = vatInfo(c);
  const deals = await tx.customerDeal.findMany({ where: { companyId: c.id, status: { in: ['OPEN', 'ACTIVE', 'INVOICED'] } }, orderBy: { startedGameDay: 'asc' } });

  // 1) Verfallene Anfragen
  for (const d of deals.filter((x) => x.status === 'OPEN' && x.expiresGameDay < ctx.gameDay)) {
    await tx.customerDeal.update({ where: { id: d.id }, data: { status: 'EXPIRED', log: [...asLog(d.log), { by: 'SYSTEM', gameDay: ctx.gameDay, text: 'Die Anfrage ist verfallen – der Kunde hat sich anders entschieden.' }] } });
  }

  // 2) Lieferungen (Großaufträge haben Vorrang vor der Laufkundschaft)
  const capToday = capacityToday(c, ctx.gameDay, weekday, opts.capMult);
  let available = capToday;
  for (const d of deals.filter((x) => x.status === 'ACTIVE')) {
    if (available <= 0) break;
    const remaining = d.units - d.deliveredUnits;
    const qty = opts.stock ? takeStock(opts.stock, Math.min(remaining, available)) : Math.min(remaining, available);
    if (qty <= 0) continue;
    available -= qty;
    // Mit Warenlager: Wareneinsatz wird beim Lagerabgang gebucht
    const cogs = opts.stock?.stocked ? 0 : qty * unitCostCents(c.industryId, c.grossMarginBp);
    const deductible = vat.charges;
    const vatOnCogs = Math.round((cogs * vat.inputRateBp) / 10000);
    if (cogs > 0) await moveBusiness(tx, c.id, { ...base, amountCents: -(cogs + vatOnCogs), counterparty: 'Lieferanten', purpose: `Material/Fremdleistung Auftrag ${d.customerName}`, category: 'WARENEINSATZ' });
    await addStat(tx, c.id, date.year, date.month, { cogsNetCents: deductible ? cogs : cogs + vatOnCogs, vatInCents: deductible ? vatOnCogs : 0, units: qty });
    const delivered = d.deliveredUnits + qty;
    if (delivered < d.units) {
      await tx.customerDeal.update({ where: { id: d.id }, data: { deliveredUnits: delivered } });
      continue;
    }
    // Vollständig geliefert -> Rechnung
    const gross = d.units * n(d.agreedUnitCents);
    const daysLate = Math.max(0, ctx.gameDay - (d.deliveryDueGameDay ?? ctx.gameDay));
    const penalty = latePenaltyCents(gross, daysLate);
    const net = gross - penalty;
    const vatOut = Math.round((net * vat.rateBp) / 10000);
    const due = ctx.gameDay + (d.agreedPaymentDays ?? 30);
    const pay = paymentBehaviour(d.rating as CreditRating, d.id);
    await addStat(tx, c.id, date.year, date.month, { revenueNetCents: net, vatOutCents: vatOut });
    const repDelta = daysLate > 0 ? -Math.min(20, 4 + daysLate) : 4;
    await tx.company.update({ where: { id: c.id }, data: { reputation: Math.max(0, Math.min(1000, c.reputation + repDelta)) } });
    c.reputation = Math.max(0, Math.min(1000, c.reputation + repDelta));
    const text =
      daysLate > 0
        ? `Lieferung ${daysLate} Tag(e) zu spät abgeschlossen. Vertragsstrafe ${eur(penalty)} wurde von der Rechnung abgezogen.`
        : 'Lieferung termingerecht abgeschlossen. Der Kunde ist zufrieden.';
    await tx.customerDeal.update({
      where: { id: d.id },
      data: {
        deliveredUnits: delivered,
        status: 'INVOICED',
        invoicedGameDay: ctx.gameDay,
        paymentDueGameDay: due,
        payGameDay: pay.defaults ? null : due + pay.lateDays,
        invoiceNetCents: BigInt(net),
        invoiceVatCents: BigInt(vatOut),
        penaltyCents: BigInt(penalty),
        log: [...asLog(d.log), { by: 'SYSTEM', gameDay: ctx.gameDay, text: `${text} Rechnung über ${eur(net + vatOut)} brutto gestellt, fällig am ${fmtDay(ctx.gameStartDate, due)}.` }],
      },
    });
    await sendLetter(tx, { ...base, companyId: c.id, sender: c.name, kind: 'INFO', subject: `Auftrag abgeschlossen: ${d.customerName}`, body: `${text}\n\nRechnung an ${d.customerName}: ${eur(net)} netto${vatOut ? ` + ${eur(vatOut)} USt` : ''}. Zahlungsziel ${d.agreedPaymentDays} Tage (fällig am ${fmtDay(ctx.gameStartDate, due)}).\n\nHinweis: Die Umsatzsteuer entsteht mit der Rechnung (Soll-Versteuerung) – auch wenn der Kunde noch nicht bezahlt hat.` });
  }

  // 3) Zahlungseingänge und Forderungsausfälle
  for (const d of deals.filter((x) => x.status === 'INVOICED')) {
    const gross = n(d.invoiceNetCents) + n(d.invoiceVatCents);
    if (d.payGameDay != null && d.payGameDay <= ctx.gameDay) {
      await moveBusiness(tx, c.id, { ...base, amountCents: gross, counterparty: d.customerName, purpose: `Zahlung Rechnung Auftrag ${d.units} Einheiten`, category: 'ERLOESE' });
      const late = d.payGameDay - (d.paymentDueGameDay ?? d.payGameDay);
      await tx.customerDeal.update({ where: { id: d.id }, data: { status: 'PAID', paidGameDay: ctx.gameDay, log: [...asLog(d.log), { by: 'SYSTEM', gameDay: ctx.gameDay, text: late > 0 ? `Zahlung über ${eur(gross)} mit ${late} Tag(en) Verspätung eingegangen.` : `Zahlung über ${eur(gross)} pünktlich eingegangen.` }] } });
    } else if (d.payGameDay == null && d.paymentDueGameDay != null && ctx.gameDay === d.paymentDueGameDay + 14) {
      await sendLetter(tx, { ...base, companyId: c.id, sender: c.name, kind: 'WARNUNG', subject: `Zahlung überfällig: ${d.customerName}`, body: `${d.customerName} hat die Rechnung über ${eur(gross)} trotz Fälligkeit am ${fmtDay(ctx.gameStartDate, d.paymentDueGameDay)} nicht bezahlt. Erinnerungen bleiben bislang unbeantwortet.` });
    } else if (d.payGameDay == null && d.paymentDueGameDay != null && ctx.gameDay >= d.paymentDueGameDay + 45) {
      // Forderungsausfall: Umsatz und Umsatzsteuer werden berichtigt (§ 17 Abs. 2 UStG)
      await addStat(tx, c.id, date.year, date.month, { revenueNetCents: -n(d.invoiceNetCents), vatOutCents: -n(d.invoiceVatCents) });
      await tx.customerDeal.update({ where: { id: d.id }, data: { status: 'DEFAULTED', log: [...asLog(d.log), { by: 'SYSTEM', gameDay: ctx.gameDay, text: `Forderungsausfall: ${d.customerName} ist zahlungsunfähig. ${eur(gross)} sind verloren.` }] } });
      await sendLetter(tx, { ...base, companyId: c.id, sender: 'Amtsgericht – Insolvenzgericht', kind: 'WARNUNG', subject: `Insolvenzverfahren über ${d.customerName}`, body: `Über das Vermögen der ${d.customerName} wurde das Insolvenzverfahren eröffnet. Ihre Forderung über ${eur(gross)} ist voraussichtlich uneinbringlich.\n\nDie bereits abgeführte Umsatzsteuer von ${eur(n(d.invoiceVatCents))} wird in der nächsten Voranmeldung berichtigt (§ 17 Abs. 2 UStG). Der Nettobetrag mindert Ihren Gewinn.\n\nTipp: Eine Bonitätsauskunft vor Vertragsabschluss hätte das Risiko gezeigt.` });
    }
  }

  // 4) Neue Anfrage?
  if (c.status === 'ACTIVE' && n(c.priceCents) > 0) {
    const open = deals.filter((x) => x.status === 'OPEN' && x.expiresGameDay >= ctx.gameDay).length;
    const req = maybeGenerateRequest({ companyId: c.id, industryId: c.industryId, cityName, purchasingPower, reputation: c.reputation, marketingMonthlyCents: n(c.marketingMonthlyCents), gameDay: ctx.gameDay, openRequests: open, requestFactor: opts.requestFactor, budgetBonusBp: opts.budgetBonusBp, capacityFactor: opts.capMult });
    if (req) {
      const eco = industryEconomics(c.industryId);
      await tx.customerDeal.create({
        data: {
          worldId: ctx.worldId,
          companyId: c.id,
          memberId: c.ownerMemberId,
          customerKind: req.kind,
          customerName: req.customerName,
          contactName: req.contactName,
          description: req.description,
          units: req.units,
          rating: req.rating,
          budgetUnitCents: BigInt(req.budgetUnitCents),
          customerOfferUnitCents: BigInt(req.openingUnitCents),
          wantedPaymentDays: req.wantedPaymentDays,
          maxDeliveryDays: req.maxDeliveryDays,
          patience: req.patience,
          createdGameDay: ctx.gameDay,
          expiresGameDay: ctx.gameDay + req.expiresInDays,
          log: [
            {
              by: 'KUNDE',
              gameDay: ctx.gameDay,
              text: `${req.description} Wir bieten ${eur(req.openingUnitCents)} netto je ${eco.unitLabel}, Lieferung innerhalb von ${req.maxDeliveryDays} Tagen, Zahlungsziel ${req.wantedPaymentDays} Tage.`,
              unitCents: req.openingUnitCents,
              paymentDays: req.wantedPaymentDays,
              deliveryDays: req.maxDeliveryDays,
            },
          ],
        },
      });
    }
  }

  return capToday > 0 ? (capToday - available) / capToday : 0;
}

// ---------------- Aktionen des Spielers ----------------

async function loadOpenDeal(tx: Tx, memberId: string, dealId: string, ctx: WorldCtx) {
  const d = await tx.customerDeal.findFirst({ where: { id: dealId, memberId } });
  if (!d) throw notFound('Anfrage nicht gefunden.');
  if (d.status !== 'OPEN') throw conflict('Diese Anfrage ist bereits abgeschlossen.');
  if (d.expiresGameDay < ctx.gameDay) throw conflict('Die Anfrage ist verfallen.');
  return d;
}

async function startOrder(tx: Tx, ctx: WorldCtx, d: CustomerDeal, unitCents: number, paymentDays: number, deliveryDays: number, log: DealLogEntry[]) {
  const due = ctx.gameDay + deliveryDays;
  await tx.customerDeal.update({
    where: { id: d.id },
    data: {
      status: 'ACTIVE',
      agreedUnitCents: BigInt(unitCents),
      agreedPaymentDays: paymentDays,
      agreedDeliveryDays: deliveryDays,
      startedGameDay: ctx.gameDay,
      deliveryDueGameDay: due,
      log: [...log, { by: 'SYSTEM', gameDay: ctx.gameDay, text: `Auftrag erteilt: ${d.units.toLocaleString('de-DE')} Einheiten zu ${eur(unitCents)} = ${eur(unitCents * d.units)} netto. Liefertermin ${fmtDay(ctx.gameStartDate, due)}, Zahlungsziel ${paymentDays} Tage.` }],
    },
  });
}

export async function negotiateDeal(tx: Tx, ctx: WorldCtx, memberId: string, dealId: string, offer: PlayerOffer) {
  const d = await loadOpenDeal(tx, memberId, dealId, ctx);
  const log = asLog(d.log);
  const mine: DealLogEntry = { by: 'DU', gameDay: ctx.gameDay, text: `Unser Angebot: ${eur(offer.unitPriceCents)} je Einheit, Lieferung in ${offer.deliveryDays} Tagen, Zahlungsziel ${offer.paymentDays} Tage.`, unitCents: offer.unitPriceCents, paymentDays: offer.paymentDays, deliveryDays: offer.deliveryDays };
  const r = respondToOffer(
    { kind: d.customerKind as CustomerKind, budgetUnitCents: n(d.budgetUnitCents), customerOfferUnitCents: n(d.customerOfferUnitCents), wantedPaymentDays: d.wantedPaymentDays, maxDeliveryDays: d.maxDeliveryDays, patience: d.patience, mood: d.mood, round: d.round },
    offer,
    d.id,
  );
  if (r.result === 'ACCEPT') {
    await startOrder(tx, ctx, d, offer.unitPriceCents, offer.paymentDays, offer.deliveryDays, [...log, mine, { by: 'KUNDE', gameDay: ctx.gameDay, text: r.message }]);
    return { result: r.result, message: r.message };
  }
  if (r.result === 'WALKAWAY') {
    await tx.customerDeal.update({ where: { id: d.id }, data: { status: 'LOST', round: d.round + 1, mood: 0, log: [...log, mine, { by: 'KUNDE', gameDay: ctx.gameDay, text: r.message }] } });
    return { result: r.result, message: r.message };
  }
  const text = `${r.message} ${r.customerOfferUnitCents !== n(d.customerOfferUnitCents) ? `Wir bieten jetzt ${eur(r.customerOfferUnitCents)} je Einheit.` : `Unser Angebot bleibt bei ${eur(r.customerOfferUnitCents)} je Einheit.`}`;
  await tx.customerDeal.update({
    where: { id: d.id },
    data: { round: d.round + 1, patience: r.patience, mood: Math.max(0, r.mood), customerOfferUnitCents: BigInt(r.customerOfferUnitCents), log: [...log, mine, { by: 'KUNDE', gameDay: ctx.gameDay, text, unitCents: r.customerOfferUnitCents }] },
  });
  return { result: r.result, message: text };
}

/** Kundenangebot annehmen: Preis und Zahlungsziel des Kunden, Lieferung zur Wunschfrist. */
export async function acceptDeal(tx: Tx, ctx: WorldCtx, memberId: string, dealId: string, deliveryDays?: number) {
  const d = await loadOpenDeal(tx, memberId, dealId, ctx);
  const days = Math.min(d.maxDeliveryDays, Math.max(1, deliveryDays ?? d.maxDeliveryDays));
  const unit = n(d.customerOfferUnitCents);
  await startOrder(tx, ctx, d, unit, d.wantedPaymentDays, days, [...asLog(d.log), { by: 'DU', gameDay: ctx.gameDay, text: `Wir nehmen Ihr Angebot über ${eur(unit)} je Einheit an.` }]);
  return `Auftrag angenommen: ${eur(unit * d.units)} netto. Die Lieferung startet sofort.`;
}

export async function declineDeal(tx: Tx, ctx: WorldCtx, memberId: string, dealId: string) {
  const d = await loadOpenDeal(tx, memberId, dealId, ctx);
  await tx.customerDeal.update({ where: { id: d.id }, data: { status: 'DECLINED', log: [...asLog(d.log), { by: 'DU', gameDay: ctx.gameDay, text: 'Wir müssen leider absagen.' }] } });
  return 'Anfrage abgelehnt.';
}

/** Bonitätsauskunft bei der (fiktiven) Auskunftei – kostet Geld, zeigt das Zahlungsrisiko. */
export async function creditCheck(tx: Tx, ctx: WorldCtx, memberId: string, dealId: string, company: Pick<Company, 'id' | 'kleinunternehmer' | 'industryId'>) {
  const d = await tx.customerDeal.findFirst({ where: { id: dealId, memberId } });
  if (!d) throw notFound('Anfrage nicht gefunden.');
  if (d.creditChecked) throw conflict('Die Auskunft liegt bereits vor.');
  if (!['OPEN', 'ACTIVE', 'INVOICED'].includes(d.status)) throw conflict('Für abgeschlossene Vorgänge ist keine Auskunft mehr nötig.');
  const vat = vatInfo(company);
  const vatAmt = Math.round(CREDIT_CHECK_NET_CENTS * 0.19);
  const ok = await tryDebitBusiness(tx, company.id, { worldId: ctx.worldId, memberId, gameDay: ctx.gameDay, amountCents: -(CREDIT_CHECK_NET_CENTS + vatAmt), counterparty: 'Creditum Auskunftei', purpose: `Bonitätsauskunft ${d.customerName}`, category: 'BUEROKOSTEN' });
  if (!ok) throw badRequest('Das Geschäftskonto ist nicht ausreichend gedeckt.');
  const date = gameDate(ctx.gameStartDate, ctx.gameDay);
  await addStat(tx, company.id, date.year, date.month, { opexNetCents: vat.charges ? CREDIT_CHECK_NET_CENTS : CREDIT_CHECK_NET_CENTS + vatAmt, vatInCents: vat.charges ? vatAmt : 0 });
  const r = CREDIT_RATINGS[d.rating as CreditRating];
  await tx.customerDeal.update({ where: { id: d.id }, data: { creditChecked: true, log: [...asLog(d.log), { by: 'SYSTEM', gameDay: ctx.gameDay, text: `Bonitätsauskunft: Klasse ${d.rating} (${r.label}), Ausfallrisiko ca. ${(r.defaultBp / 100).toLocaleString('de-DE')} %.` }] } });
  return `Bonität von ${d.customerName}: Klasse ${d.rating} (${r.label}).`;
}

export function dealDto(d: CustomerDeal, c: Pick<Company, 'industryId' | 'priceCents'>, grossMarginBp: number, gameDay: number): CustomerDealDto {
  const eco = industryEconomics(c.industryId);
  const rating = d.creditChecked ? (d.rating as CreditRating) : null;
  return {
    id: d.id,
    status: d.status,
    customerKind: d.customerKind as CustomerKind,
    customerKindLabel: CUSTOMER_PROFILES[d.customerKind as CustomerKind]?.label ?? d.customerKind,
    customerName: d.customerName,
    contactName: d.contactName,
    description: d.description,
    units: d.units,
    unitLabel: eco.unitLabel,
    listPriceCents: n(c.priceCents),
    unitCostCents: unitCostCents(c.industryId, grossMarginBp),
    customerOfferUnitCents: n(d.customerOfferUnitCents),
    wantedPaymentDays: d.wantedPaymentDays,
    maxDeliveryDays: d.maxDeliveryDays,
    minDeliveryDays: minDeliveryDays(c.industryId, d.units),
    patience: d.patience,
    mood: d.mood,
    moodLabel: moodLabel(d.mood),
    rating,
    ratingLabel: rating ? CREDIT_RATINGS[rating].label : null,
    defaultRiskBp: rating ? CREDIT_RATINGS[rating].defaultBp : null,
    creditChecked: d.creditChecked,
    expiresGameDay: d.expiresGameDay,
    daysLeft: d.expiresGameDay - gameDay,
    agreedUnitCents: d.agreedUnitCents == null ? null : n(d.agreedUnitCents),
    agreedPaymentDays: d.agreedPaymentDays,
    agreedDeliveryDays: d.agreedDeliveryDays,
    deliveredUnits: d.deliveredUnits,
    deliveryDueGameDay: d.deliveryDueGameDay,
    paymentDueGameDay: d.paymentDueGameDay,
    invoiceGrossCents: d.invoiceNetCents == null ? null : n(d.invoiceNetCents) + n(d.invoiceVatCents),
    penaltyCents: n(d.penaltyCents),
    createdGameDay: d.createdGameDay,
    log: asLog(d.log),
  };
}
