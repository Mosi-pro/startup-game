/**
 * Einkauf & Lager: Bestellungen bei Lieferanten, Wareneingang, Lieferantenrechnungen,
 * Verbrauch beim Verkauf (Wareneinsatz zum Durchschnittspreis), Verderb und Inventur.
 */
import {
  SPOILAGE_PER_DAY,
  capacityPerDay,
  deliveryPlan,
  discountBpFor,
  industryEconomics,
  purchaseUnitCents,
  reorderSuggestion,
  seededRng,
  shrinkageShare,
  stockUnitLabel,
  supplierByKey,
  suppliersFor,
  unitCostCents,
  usesInventory,
  type InventoryDto,
  type Supplier,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import type { Company, Inventory, PurchaseOrder } from '../../generated/prisma/client.js';
import { badRequest, conflict, notFound } from '../../http/errors.js';
import { addStat, eur, fmtDay, gameDate, moveBusiness, n, sendLetter, tryDebitBusiness } from './core.js';
import type { WorldCtx } from './taxes.js';
import { activeInsolvency } from './insolvencyGuard.js';

type Co = Pick<Company, 'id' | 'name' | 'industryId' | 'headquartersCityId' | 'kleinunternehmer' | 'ownerMemberId' | 'operatingSinceDay' | 'status'> & { grossMarginBp?: number };

const deductibleOf = (c: Co) => !c.kleinunternehmer && !industryEconomics(c.industryId).vatExempt;
const inputVatBp = (industryId: string) => (industryEconomics(industryId).vatRateBp === 700 ? 700 : 1900);

async function marginOf(tx: Tx, c: Co) {
  if (c.grossMarginBp != null) return c.grossMarginBp;
  const ind = await tx.industry.findUnique({ where: { id: c.industryId }, select: { grossMarginBp: true } });
  return ind?.grossMarginBp ?? 3000;
}

export async function baseUnitCost(tx: Tx, c: Co) {
  return unitCostCents(c.industryId, await marginOf(tx, c));
}

export function suppliersOf(ctx: WorldCtx, c: Co) {
  return suppliersFor(ctx.worldId, c.industryId, c.headquartersCityId ?? '');
}

/** Lager anlegen (Standard: Großhändler, automatische Nachbestellung). Bestehende Spielstände erhalten einen Anfangsbestand. */
export async function ensureInventory(tx: Tx, ctx: WorldCtx, c: Co): Promise<Inventory | null> {
  if (!usesInventory(c.industryId)) return null;
  const inv = await tx.inventory.findUnique({ where: { companyId: c.id } });
  if (inv) return inv;
  const s = suppliersOf(ctx, c)[0];
  const sug = reorderSuggestion(c.industryId, 1, s);
  const legacy = c.status === 'ACTIVE' && c.operatingSinceDay != null && c.operatingSinceDay < ctx.gameDay;
  const unit = await baseUnitCost(tx, c);
  const start = legacy ? Math.ceil(capacityPerDay(c.industryId) * 10) : 0;
  const unitBasis = deductibleOf(c) ? unit : Math.round(unit * (1 + inputVatBp(c.industryId) / 10000));
  return tx.inventory.create({
    data: { companyId: c.id, stockUnits: start, stockValueCents: BigInt(start * unitBasis), reorderPoint: sug.point, reorderQty: sug.qty, supplierKey: s.key, createdGameDay: ctx.gameDay, quality: s.quality },
  });
}

// ---------------------------------------------------------------------------
// Verbrauch während des Geschäftstags
// ---------------------------------------------------------------------------
export interface StockSession {
  stocked: boolean;
  available: number;
  used: number;
  unitCost: number;
  quality: number;
  shortage: number;
}

export async function openStock(tx: Tx, ctx: WorldCtx, c: Co): Promise<StockSession> {
  const inv = await ensureInventory(tx, ctx, c);
  if (!inv) return { stocked: false, available: Number.POSITIVE_INFINITY, used: 0, unitCost: 0, quality: 70, shortage: 0 };
  return { stocked: true, available: inv.stockUnits, used: 0, unitCost: inv.stockUnits > 0 ? n(inv.stockValueCents) / inv.stockUnits : 0, quality: inv.quality, shortage: 0 };
}

/** Wie viele von `want` Einheiten sind lieferbar? Reserviert sie. */
export function takeStock(s: StockSession, want: number) {
  if (!s.stocked) return want;
  const got = Math.max(0, Math.min(want, s.available - s.used));
  s.used += got;
  s.shortage += want - got;
  return got;
}

/** Bestand abbuchen und Wareneinsatz zum Durchschnittspreis erfassen. */
export async function closeStock(tx: Tx, ctx: WorldCtx, c: Co, s: StockSession) {
  if (!s.stocked || (s.used === 0 && s.shortage === 0)) return;
  const inv = await tx.inventory.findUniqueOrThrow({ where: { companyId: c.id } });
  const used = Math.min(s.used, inv.stockUnits);
  const value = inv.stockUnits > 0 ? Math.round((n(inv.stockValueCents) * used) / inv.stockUnits) : 0;
  const wasStocked = inv.stockUnits > 0;
  await tx.inventory.update({
    where: { id: inv.id },
    data: { stockUnits: inv.stockUnits - used, stockValueCents: BigInt(Math.max(0, n(inv.stockValueCents) - value)), stockoutUnitsMonth: { increment: Math.round(s.shortage) } },
  });
  const d = gameDate(ctx.gameStartDate, ctx.gameDay);
  if (value > 0) await addStat(tx, c.id, d.year, d.month, { cogsNetCents: value });
  if (wasStocked && inv.stockUnits - used <= 0 && c.ownerMemberId) {
    await sendLetter(tx, { worldId: ctx.worldId, memberId: c.ownerMemberId, companyId: c.id, gameDay: ctx.gameDay, sender: 'Lager', kind: 'WARNUNG', subject: 'Lager leer – Kunden gehen ohne Ware', body: `Der Warenbestand von ${c.name} ist aufgebraucht. Bis neue Ware eintrifft, können keine Verkäufe, Shop-Bestellungen oder Auftragslieferungen erfolgen.\n\nBestelle unter „Einkauf & Lager“ nach oder passe den Meldebestand der automatischen Nachbestellung an.` });
  }
}

// ---------------------------------------------------------------------------
// Bestellungen
// ---------------------------------------------------------------------------
async function supplierBlocked(tx: Tx, ctx: WorldCtx, companyId: string, key: string) {
  const overdue = await tx.purchaseOrder.findFirst({ where: { companyId, supplierKey: key, status: 'DELIVERED', dueGameDay: { lt: ctx.gameDay - 14 } } });
  if (overdue) return true;
  // Lieferant insolvent (Betriebsereignis): 90 Tage keine Lieferungen
  const insolvent = await tx.businessEvent.findMany({ where: { companyId, kind: 'LIEFERANT_INSOLVENT', createdGameDay: { gte: ctx.gameDay - 90 } }, select: { data: true } });
  return insolvent.some((e) => (e.data as { supplierKey?: string } | null)?.supplierKey === key);
}

export async function placeOrder(tx: Tx, ctx: WorldCtx, c: Co, supplierKey: string, units: number, auto = false): Promise<{ order: PurchaseOrder; message: string }> {
  if (!usesInventory(c.industryId)) throw badRequest('Deine Branche braucht kein Warenlager.');
  if (!c.ownerMemberId) throw conflict('Kein Inhaber.');
  const s = supplierByKey(ctx.worldId, c.industryId, c.headquartersCityId ?? '', supplierKey);
  if (!s) throw notFound('Lieferant nicht gefunden.');
  if (units < s.minOrderUnits) throw badRequest(`${s.name} liefert erst ab ${s.minOrderUnits.toLocaleString('de-DE')} Einheiten.`);
  if (units > 1_000_000) throw badRequest('Diese Menge ist unrealistisch groß.');
  if (await supplierBlocked(tx, ctx, c.id, s.key)) throw conflict(`${s.name} liefert derzeit nicht (Rechnung über 14 Tage überfällig oder Lieferant insolvent).`);
  await ensureInventory(tx, ctx, c);
  const unit = purchaseUnitCents(await baseUnitCost(tx, c), s, units);
  const net = unit * units;
  const vat = Math.round((net * inputVatBp(c.industryId)) / 10000);
  const prepaid = s.paymentDays === 0;
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay };
  if (prepaid) {
    const ok = await tryDebitBusiness(tx, c.id, { ...base, amountCents: -(net + vat), counterparty: s.name, purpose: `Vorkasse Bestellung ${units} × ${stockUnitLabel(c.industryId)}`, category: 'WARENEINKAUF' });
    if (!ok) throw badRequest(`${s.name} liefert nur gegen Vorkasse: ${eur(net + vat)} brutto. Das Geschäftskonto reicht nicht.`);
    if (deductibleOf(c)) {
      const d = gameDate(ctx.gameStartDate, ctx.gameDay);
      await addStat(tx, c.id, d.year, d.month, { vatInCents: vat });
    }
  }
  const created = await tx.purchaseOrder.create({
    data: { worldId: ctx.worldId, companyId: c.id, supplierKey: s.key, supplierName: s.name, units, unitCostCents: BigInt(unit), netCents: BigInt(net), vatCents: BigInt(vat), auto, prepaid, orderedGameDay: ctx.gameDay, expectedGameDay: ctx.gameDay, arrivalGameDay: ctx.gameDay },
  });
  // Lieferverlauf deterministisch aus der Bestellnummer
  const plan = deliveryPlan(created.id, s, ctx.gameDay);
  const qr = seededRng('quality', created.id)();
  const order = await tx.purchaseOrder.update({
    where: { id: created.id },
    data: { expectedGameDay: plan.expectedGameDay, arrivalGameDay: plan.actualGameDay, quality: Math.max(20, Math.min(100, s.quality + Math.round((qr - 0.5) * 10))), note: plan.partialShare < 1 ? `partial:${plan.partialShare}` : null },
  });
  const disc = discountBpFor(s, units);
  return {
    order,
    message: `Bestellt: ${units.toLocaleString('de-DE')} Einheiten bei ${s.name} zu je ${eur(unit)} netto${disc ? ` (inkl. ${disc / 100} % Mengenrabatt)` : ''} = ${eur(net)}. Lieferung voraussichtlich am ${fmtDay(ctx.gameStartDate, plan.expectedGameDay)}${prepaid ? '; bereits per Vorkasse bezahlt' : `; Zahlungsziel ${s.paymentDays} Tage ab Lieferung`}.`,
  };
}

export async function cancelOrder(tx: Tx, ctx: WorldCtx, c: Co, id: string) {
  const o = await tx.purchaseOrder.findUnique({ where: { id } });
  if (!o || o.companyId !== c.id) throw notFound('Bestellung nicht gefunden.');
  if (o.status !== 'ORDERED') throw conflict('Nur offene Bestellungen können storniert werden.');
  if (o.arrivalGameDay - ctx.gameDay <= 1 || ctx.gameDay - o.orderedGameDay > 2) throw conflict('Die Ware ist bereits unterwegs – Stornierung nur innerhalb von zwei Tagen nach der Bestellung.');
  await tx.purchaseOrder.update({ where: { id }, data: { status: 'CANCELLED' } });
  if (o.prepaid && c.ownerMemberId) {
    const refund = Math.round((n(o.netCents) + n(o.vatCents)) * 0.9);
    await moveBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay, amountCents: refund, counterparty: o.supplierName, purpose: 'Erstattung Vorkasse nach Stornierung (abzgl. 10 % Stornogebühr)', category: 'WARENEINKAUF' });
    const d = gameDate(ctx.gameStartDate, ctx.gameDay);
    const fee = n(o.netCents) + n(o.vatCents) - refund;
    if (deductibleOf(c)) await addStat(tx, c.id, d.year, d.month, { vatInCents: -n(o.vatCents), opexNetCents: Math.round(fee / 1.19) });
    else await addStat(tx, c.id, d.year, d.month, { opexNetCents: fee });
    return `Bestellung storniert. Erstattet: ${eur(refund)} (10 % Stornogebühr).`;
  }
  return 'Bestellung storniert.';
}

async function payOrder(tx: Tx, ctx: WorldCtx, c: Co, o: PurchaseOrder, manual: boolean) {
  if (!c.ownerMemberId) return false;
  const gross = n(o.netCents) + n(o.vatCents) + (o.dunningLevel > 0 ? 500 * o.dunningLevel : 0);
  const ok = await tryDebitBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay, amountCents: -gross, counterparty: o.supplierName, purpose: `${manual ? 'Überweisung' : 'Lastschrift'} Rechnung Wareneinkauf ${o.units} Einheiten${o.dunningLevel ? ' inkl. Mahngebühren' : ''}`, category: 'WARENEINKAUF' });
  if (!ok) return false;
  await tx.purchaseOrder.update({ where: { id: o.id }, data: { status: 'PAID', paidGameDay: ctx.gameDay } });
  if (o.dunningLevel > 0) {
    const d = gameDate(ctx.gameStartDate, ctx.gameDay);
    await addStat(tx, c.id, d.year, d.month, { opexNetCents: 500 * o.dunningLevel });
  }
  return true;
}

export async function payInvoice(tx: Tx, ctx: WorldCtx, c: Co, id: string) {
  const o = await tx.purchaseOrder.findUnique({ where: { id } });
  if (!o || o.companyId !== c.id) throw notFound('Rechnung nicht gefunden.');
  if (o.status !== 'DELIVERED') throw conflict('Diese Rechnung ist nicht offen.');
  if (!(await payOrder(tx, ctx, c, o, true))) throw badRequest('Das Geschäftskonto reicht für diese Rechnung nicht.');
  return `Rechnung von ${o.supplierName} bezahlt.`;
}

export async function updateSettings(tx: Tx, ctx: WorldCtx, c: Co, input: { autoReorder: boolean; reorderPoint: number; reorderQty: number; supplierKey: string }) {
  const inv = await ensureInventory(tx, ctx, c);
  if (!inv) throw badRequest('Deine Branche braucht kein Warenlager.');
  const s = supplierByKey(ctx.worldId, c.industryId, c.headquartersCityId ?? '', input.supplierKey);
  if (!s) throw notFound('Lieferant nicht gefunden.');
  if (input.autoReorder && input.reorderQty < s.minOrderUnits) throw badRequest(`Die Bestellmenge muss mindestens ${s.minOrderUnits} betragen (Mindestmenge ${s.name}).`);
  await tx.inventory.update({ where: { id: inv.id }, data: { autoReorder: input.autoReorder, reorderPoint: input.reorderPoint, reorderQty: input.reorderQty, supplierKey: s.key } });
  return input.autoReorder ? `Automatische Nachbestellung aktiv: ${input.reorderQty} Einheiten bei ${s.name}, sobald der Bestand unter ${input.reorderPoint} fällt.` : 'Automatische Nachbestellung ausgeschaltet.';
}

// ---------------------------------------------------------------------------
// Tageslauf
// ---------------------------------------------------------------------------
export async function runInventoryDay(tx: Tx, ctx: WorldCtx, c: Co) {
  if (!usesInventory(c.industryId) || !c.ownerMemberId) return;
  let inv = await ensureInventory(tx, ctx, c);
  if (!inv) return;
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId, companyId: c.id, gameDay: ctx.gameDay };
  const d = gameDate(ctx.gameStartDate, ctx.gameDay);
  const deductible = deductibleOf(c);

  // 1) Wareneingang
  const arriving = await tx.purchaseOrder.findMany({ where: { companyId: c.id, status: 'ORDERED', arrivalGameDay: { lte: ctx.gameDay } } });
  for (const o of arriving) {
    const partial = o.note?.startsWith('partial:') && o.deliveredUnits === 0 ? Number(o.note.slice(8)) : 1;
    const qty = partial < 1 ? Math.max(1, Math.floor(o.units * partial)) : o.units - o.deliveredUnits;
    const unitBasis = deductible ? n(o.unitCostCents) : Math.round(n(o.unitCostCents) * (1 + inputVatBp(c.industryId) / 10000));
    const totalUnits: number = inv.stockUnits + qty;
    const quality = Math.round((inv.quality * inv.stockUnits + o.quality * qty) / Math.max(1, totalUnits));
    inv = await tx.inventory.update({ where: { id: inv.id }, data: { stockUnits: totalUnits, stockValueCents: { increment: BigInt(qty * unitBasis) }, quality } });
    const delivered = o.deliveredUnits + qty;
    const complete = delivered >= o.units;
    if (!complete) {
      // Rest kommt eine Woche später
      await tx.purchaseOrder.update({ where: { id: o.id }, data: { deliveredUnits: delivered, arrivalGameDay: ctx.gameDay + 7, note: null } });
      await sendLetter(tx, { ...base, sender: o.supplierName, kind: 'INFO', subject: 'Teillieferung', body: `Wir haben heute ${qty.toLocaleString('de-DE')} von ${o.units.toLocaleString('de-DE')} Einheiten geliefert. Der Rest folgt voraussichtlich am ${fmtDay(ctx.gameStartDate, ctx.gameDay + 7)}. Wir bitten um Entschuldigung.` });
      continue;
    }
    const s = supplierByKey(ctx.worldId, c.industryId, c.headquartersCityId ?? '', o.supplierKey);
    const late = ctx.gameDay - o.expectedGameDay;
    if (o.prepaid) {
      await tx.purchaseOrder.update({ where: { id: o.id }, data: { deliveredUnits: delivered, deliveredGameDay: ctx.gameDay, status: 'PAID', paidGameDay: o.orderedGameDay } });
    } else {
      const due = ctx.gameDay + (s?.paymentDays ?? 14);
      await tx.purchaseOrder.update({ where: { id: o.id }, data: { deliveredUnits: delivered, deliveredGameDay: ctx.gameDay, status: 'DELIVERED', dueGameDay: due } });
      // Soll-Versteuerung: Vorsteuer mit Rechnungseingang
      if (deductible) await addStat(tx, c.id, d.year, d.month, { vatInCents: n(o.vatCents) });
    }
    if (late > 0 || !o.auto) {
      await sendLetter(tx, { ...base, sender: o.supplierName, kind: o.prepaid ? 'INFO' : 'RECHNUNG', subject: `Lieferung ${o.units.toLocaleString('de-DE')} Einheiten${late > 0 ? ` (${late} Tage verspätet)` : ''}`, body: `Die bestellte Ware ist eingetroffen.${o.prepaid ? '' : `\n\nRechnungsbetrag: ${eur(n(o.netCents))} netto + ${eur(n(o.vatCents))} USt = ${eur(n(o.netCents) + n(o.vatCents))}\nZahlbar bis ${fmtDay(ctx.gameStartDate, ctx.gameDay + (s?.paymentDays ?? 14))} (Lastschrift zum Fälligkeitstag).`}` });
    }
  }

  // 2) Fällige Lieferantenrechnungen, Mahnwesen
  const frozen = !!(await activeInsolvency(tx, c.id));
  const open = frozen ? [] : await tx.purchaseOrder.findMany({ where: { companyId: c.id, status: 'DELIVERED', dueGameDay: { lte: ctx.gameDay } } });
  for (const o of open) {
    if (await payOrder(tx, ctx, c, o, false)) continue;
    const overdue = ctx.gameDay - (o.dueGameDay ?? ctx.gameDay);
    const level = overdue >= 21 ? 3 : overdue >= 14 ? 2 : overdue >= 7 ? 1 : 0;
    if (level > o.dunningLevel) {
      await tx.purchaseOrder.update({ where: { id: o.id }, data: { dunningLevel: level } });
      await sendLetter(tx, { ...base, sender: o.supplierName, kind: 'MAHNUNG', subject: `${level}. Mahnung – Rechnung über ${eur(n(o.netCents) + n(o.vatCents))}`, body: `Unsere Rechnung für die Lieferung vom ${fmtDay(ctx.gameStartDate, o.deliveredGameDay ?? o.orderedGameDay)} ist seit ${overdue} Tagen fällig. Die Lastschrift konnte mangels Deckung nicht eingelöst werden.\n\nMahngebühr: ${eur(500)}${level >= 2 ? '\nBis zum Zahlungseingang liefern wir nicht mehr.' : ''}${level >= 3 ? '\nOhne Zahlung binnen 7 Tagen übergeben wir die Forderung an ein Inkassobüro.' : ''}` });
    }
  }

  // 3) Verderb
  const spoil = SPOILAGE_PER_DAY[c.industryId] ?? 0;
  if (spoil > 0 && inv.stockUnits > 0) {
    const lost = Math.floor(inv.stockUnits * spoil + (((ctx.gameDay * 7) % 10) / 10));
    if (lost > 0) {
      const value = Math.round((n(inv.stockValueCents) * lost) / inv.stockUnits);
      inv = await tx.inventory.update({ where: { id: inv.id }, data: { stockUnits: inv.stockUnits - lost, stockValueCents: { decrement: BigInt(value) } } });
      await addStat(tx, c.id, d.year, d.month, { cogsNetCents: value });
    }
  }

  // 4) Inventur zum Jahreswechsel
  if (d.month === 1 && d.day === 1 && inv.lastCountYear !== d.year - 1 && inv.stockUnits > 0) {
    const share = shrinkageShare(`${c.id}:${d.year}`, c.industryId);
    const lost = Math.round(inv.stockUnits * share);
    const value = inv.stockUnits > 0 ? Math.round((n(inv.stockValueCents) * lost) / inv.stockUnits) : 0;
    inv = await tx.inventory.update({ where: { id: inv.id }, data: { stockUnits: inv.stockUnits - lost, stockValueCents: { decrement: BigInt(value) }, lastCountYear: d.year - 1 } });
    if (value > 0) await addStat(tx, c.id, d.year - 1, 12, { cogsNetCents: value });
    await sendLetter(tx, { ...base, sender: 'Lager', kind: 'INFO', subject: `Inventur zum 31.12.${d.year - 1}`, body: `Die Stichtagsinventur ist abgeschlossen.\n\nGezählter Bestand: ${inv.stockUnits.toLocaleString('de-DE')} Einheiten\nLagerwert: ${eur(n(inv.stockValueCents))}\nInventurdifferenz (Schwund, Bruch): ${lost.toLocaleString('de-DE')} Einheiten = ${eur(value)} (${(share * 100).toLocaleString('de-DE')} %), als Wareneinsatz ${d.year - 1} gebucht.` });
  }

  // 5) Automatische Nachbestellung
  if (inv.autoReorder && inv.reorderQty > 0) {
    const pending = await tx.purchaseOrder.aggregate({ where: { companyId: c.id, status: 'ORDERED' }, _sum: { units: true, deliveredUnits: true } });
    const incoming = (pending._sum.units ?? 0) - (pending._sum.deliveredUnits ?? 0);
    if (inv.stockUnits + incoming <= inv.reorderPoint) {
      try {
        const r = await placeOrder(tx, ctx, c, inv.supplierKey, inv.reorderQty, true);
        void r;
      } catch (e) {
        // Nur einmal je Woche benachrichtigen
        if (ctx.gameDay % 7 === 0) await sendLetter(tx, { ...base, sender: 'Lager', kind: 'WARNUNG', subject: 'Automatische Nachbestellung fehlgeschlagen', body: `Die automatische Nachbestellung von ${inv.reorderQty} Einheiten konnte nicht ausgelöst werden: ${(e as Error).message}` });
      }
    }
  }
}

/** Monatsanfang: Fehlmengen-Zähler zurücksetzen. */
export async function runInventoryMonth(tx: Tx, c: Co) {
  await tx.inventory.updateMany({ where: { companyId: c.id }, data: { stockoutUnitsMonth: 0 } });
}

// ---------------------------------------------------------------------------
// Ansicht
// ---------------------------------------------------------------------------
export async function inventoryDto(tx: Tx, ctx: WorldCtx, c: Co, capacityFactor: number): Promise<InventoryDto> {
  const stocked = usesInventory(c.industryId);
  const suppliers: Supplier[] = stocked ? suppliersOf(ctx, c) : [];
  if (!stocked) return { stocked: false, unitLabel: '', stockUnits: 0, stockValueCents: 0, quality: 0, coverageDays: 0, perDay: 0, baseUnitCostCents: 0, autoReorder: false, reorderPoint: 0, reorderQty: 0, supplierKey: '', stockoutUnitsMonth: 0, suppliers: [], blocked: [], orders: [], spoilagePerDay: 0, openPayablesCents: 0 };
  const inv = (await ensureInventory(tx, ctx, c))!;
  const orders = await tx.purchaseOrder.findMany({ where: { companyId: c.id, OR: [{ status: { in: ['ORDERED', 'DELIVERED'] } }, { orderedGameDay: { gte: ctx.gameDay - 90 } }] }, orderBy: { orderedGameDay: 'desc' }, take: 40 });
  const perDay = capacityPerDay(c.industryId) * Math.max(1, capacityFactor);
  const blocked: string[] = [];
  for (const s of suppliers) if (await supplierBlocked(tx, ctx, c.id, s.key)) blocked.push(s.key);
  return {
    stocked: true,
    unitLabel: stockUnitLabel(c.industryId),
    stockUnits: inv.stockUnits,
    stockValueCents: n(inv.stockValueCents),
    quality: inv.quality,
    perDay: Math.round(perDay * 10) / 10,
    coverageDays: perDay > 0 ? Math.round((inv.stockUnits / perDay) * 10) / 10 : 0,
    baseUnitCostCents: await baseUnitCost(tx, c),
    autoReorder: inv.autoReorder,
    reorderPoint: inv.reorderPoint,
    reorderQty: inv.reorderQty,
    supplierKey: inv.supplierKey,
    stockoutUnitsMonth: inv.stockoutUnitsMonth,
    suppliers,
    blocked,
    spoilagePerDay: SPOILAGE_PER_DAY[c.industryId] ?? 0,
    openPayablesCents: orders.filter((o) => o.status === 'DELIVERED').reduce((a, o) => a + n(o.netCents) + n(o.vatCents), 0),
    orders: orders.map((o) => ({
      id: o.id,
      supplierName: o.supplierName,
      units: o.units,
      deliveredUnits: o.deliveredUnits,
      unitCostCents: n(o.unitCostCents),
      netCents: n(o.netCents),
      grossCents: n(o.netCents) + n(o.vatCents),
      status: o.status as InventoryDto['orders'][number]['status'],
      auto: o.auto,
      prepaid: o.prepaid,
      orderedGameDay: o.orderedGameDay,
      expectedGameDay: o.expectedGameDay,
      deliveredGameDay: o.deliveredGameDay,
      dueGameDay: o.dueGameDay,
      dunningLevel: o.dunningLevel,
    })),
  };
}
