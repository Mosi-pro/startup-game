/**
 * Website & Onlineshop: Baukasten speichern, Domain, Veröffentlichung, Online-Bestellungen,
 * Zahlungsgebühren, Versand, Retouren, Hosting-Kosten und Abmahnungen.
 */
import {
  ABMAHNUNG_COST_CENTS,
  DOMAIN_MONTHLY_NET_CENTS,
  HOSTING,
  ONLINE_FIT,
  RETURN_RATE,
  RETURN_SHIPPING_NET_CENTS,
  SHIPPING_COST_NET_CENTS,
  abmahnungToday,
  defaultWebsite,
  domainAvailable,
  expectedOnlineOrders,
  industryEconomics,
  isPhysicalGoods,
  legalGaps,
  paymentFeeCents,
  sanitizeDomain,
  seededRng,
  unitCostCents,
  websiteQuality,
  type HostingPlan,
  type WebsiteConfig,
  type WebsiteDto,
} from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import type { Company, Website } from '../../generated/prisma/client.js';
import { badRequest, conflict } from '../../http/errors.js';
import { addStat, eur, gameDate, moveBusiness, n, sendLetter, tryDebitBusiness } from './core.js';
import type { WorldCtx } from './taxes.js';
import { takeStock, type StockSession } from './inventory.js';

export const asConfig = (w: Pick<Website, 'config'>): WebsiteConfig => w.config as unknown as WebsiteConfig;

export async function getWebsite(tx: Tx, ctx: WorldCtx, c: Company) {
  const w = await tx.website.findUnique({ where: { companyId: c.id } });
  if (w) return w;
  return tx.website.create({ data: { worldId: ctx.worldId, companyId: c.id, config: defaultWebsite(c.name, c.industryId) as object, updatedGameDay: ctx.gameDay } });
}

export function scoreOf(w: Pick<Website, 'config' | 'hosting'>, industryId: string, devBonus: number) {
  return websiteQuality(asConfig(w), industryId, w.hosting as HostingPlan, devBonus);
}

export async function saveWebsite(tx: Tx, ctx: WorldCtx, c: Company, config: WebsiteConfig, hosting: HostingPlan, devBonus: number) {
  const w = await getWebsite(tx, ctx, c);
  if (config.shop.enabled && hosting === 'START') throw badRequest('Für einen Onlineshop brauchst du mindestens das Hosting „Business“ (Shop-Modul, SSL).');
  if (config.shop.enabled && (ONLINE_FIT[c.industryId] ?? 0) === 0) throw badRequest('In deiner Branche wird nicht über einen Onlineshop verkauft – nutze die Website als digitale Visitenkarte.');
  if (config.shop.enabled && config.shop.payments.length === 0) throw badRequest('Ein Shop braucht mindestens eine Zahlungsart.');
  const score = websiteQuality(config, c.industryId, hosting, devBonus).score;
  return tx.website.update({ where: { id: w.id }, data: { config: config as object, hosting, score, updatedGameDay: ctx.gameDay } });
}

export async function registerDomain(tx: Tx, ctx: WorldCtx, c: Company, raw: string) {
  const w = await getWebsite(tx, ctx, c);
  const label = sanitizeDomain(raw.replace(/\.de$/i, ''));
  if (label.length < 3) throw badRequest('Die Domain ist zu kurz.');
  const taken = (await tx.website.findMany({ where: { worldId: ctx.worldId, domain: { not: null } }, select: { domain: true } })).map((x) => x.domain!.replace(/\.de$/, ''));
  if (!domainAvailable(label, taken)) throw conflict(`${label}.de ist leider schon vergeben. Probiere eine Variante, z. B. mit Stadt oder Branche.`);
  const domain = `${label}.de`;
  await tx.website.update({ where: { id: w.id }, data: { domain } });
  return domain;
}

export async function publishWebsite(tx: Tx, ctx: WorldCtx, c: Company, devBonus: number) {
  const w = await getWebsite(tx, ctx, c);
  if (!w.domain) throw badRequest('Registriere zuerst eine Domain.');
  if (w.published) throw conflict('Die Website ist bereits online.');
  const cfg = asConfig(w);
  if (cfg.heroTitle.trim().length < 3) throw badRequest('Die Startseite braucht mindestens eine Überschrift.');
  const monthly = HOSTING[w.hosting as HostingPlan].monthlyNetCents + DOMAIN_MONTHLY_NET_CENTS;
  const gross = Math.round(monthly * 1.19);
  const ok = await tryDebitBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId!, gameDay: ctx.gameDay, amountCents: -gross, counterparty: 'Webhoster', purpose: `Hosting „${HOSTING[w.hosting as HostingPlan].label}“ und Domain ${w.domain} (erster Monat)`, category: 'BUEROKOSTEN' });
  if (!ok) throw badRequest(`Das Geschäftskonto reicht nicht für den ersten Monat Hosting (${eur(gross)}).`);
  const d = gameDate(ctx.gameStartDate, ctx.gameDay);
  await addStat(tx, c.id, d.year, d.month, { opexNetCents: c.kleinunternehmer ? gross : monthly, vatInCents: c.kleinunternehmer ? 0 : gross - monthly });
  const score = scoreOf(w, c.industryId, devBonus).score;
  await tx.website.update({ where: { id: w.id }, data: { published: true, publishedGameDay: ctx.gameDay, score } });
  const gaps = legalGaps(cfg, n(c.marketingMonthlyCents) > 0);
  await sendLetter(tx, {
    worldId: ctx.worldId,
    memberId: c.ownerMemberId!,
    companyId: c.id,
    gameDay: ctx.gameDay,
    sender: 'Webhoster',
    kind: 'INFO',
    subject: `${w.domain} ist online`,
    body: `Ihre Website ${w.domain} ist ab sofort erreichbar.\n\nHosting: ${HOSTING[w.hosting as HostingPlan].label} (${eur(HOSTING[w.hosting as HostingPlan].monthlyNetCents)} netto/Monat), Domain ${eur(DOMAIN_MONTHLY_NET_CENTS)} netto/Monat.\nQualitätswert beim Start: ${score}/100.${gaps.length ? `\n\nHinweis unseres Rechtschecks: ${gaps.join(', ')}. Das kann abgemahnt werden.` : ''}`,
  });
  return score;
}

export async function unpublishWebsite(tx: Tx, ctx: WorldCtx, c: Company) {
  const w = await getWebsite(tx, ctx, c);
  if (!w.published) throw conflict('Die Website ist nicht online.');
  await tx.website.update({ where: { id: w.id }, data: { published: false } });
}

/** Online-Bestellungen eines Tages. Gibt die genutzte Kapazität zurück. */
export async function runShopDay(
  tx: Tx,
  ctx: WorldCtx,
  c: Company & { grossMarginBp: number },
  w: Website,
  p: { freeCapacity: number; purchasingPower: number; awareness: number; boostFactor: number; returnReduction: number; stock?: StockSession },
): Promise<number> {
  const cfg = asConfig(w);
  if (!w.published || !cfg.shop.enabled || !c.ownerMemberId || n(c.priceCents) <= 0) return 0;
  const expected = expectedOnlineOrders({ industryId: c.industryId, score: w.score, cfg, priceCents: n(c.priceCents), purchasingPower: p.purchasingPower, awareness: p.awareness, reputation: c.reputation, boostFactor: p.boostFactor, hosting: w.hosting as HostingPlan });
  const rng = seededRng('shop', c.id, ctx.gameDay);
  const raw = expected * (0.65 + rng() * 0.7);
  const demand = Math.floor(raw) + (rng() < raw - Math.floor(raw) ? 1 : 0);
  const visits = Math.round(Math.max(demand, expected) * (40 + rng() * 30) + w.score * 2);
  let orders = Math.min(demand, Math.max(0, Math.floor(p.freeCapacity)));
  if (p.stock?.stocked) {
    const avail = Math.max(0, p.stock.available - p.stock.used);
    if (orders > avail) {
      p.stock.shortage += orders - avail;
      orders = avail;
    }
  }
  const lost = demand - orders;
  const date = gameDate(ctx.gameStartDate, ctx.gameDay);
  if (orders === 0) {
    await tx.website.update({ where: { id: w.id }, data: { visitsMonth: { increment: visits } } });
    if (lost > 0) await addStat(tx, c.id, date.year, date.month, { demandUnits: lost, lostUnits: lost });
    return 0;
  }
  const eco = industryEconomics(c.industryId);
  const chargesVat = !c.kleinunternehmer && !eco.vatExempt;
  const vatRate = chargesVat ? eco.vatRateBp : 0;
  const price = n(c.priceCents);
  const physical = isPhysicalGoods(c.industryId);
  const shippingCharged = physical && !(cfg.shop.freeShippingFromCents > 0 && cfg.shop.freeShippingFromCents <= Math.round(price * (1 + vatRate / 10000))) ? cfg.shop.shippingCents : 0;
  const returnRate = (RETURN_RATE[c.industryId] ?? 0.02) * (1 - p.returnReduction);
  const returns = Math.min(orders, Math.round(orders * returnRate + (rng() - 0.5)));
  const kept = orders - returns;
  // Umsatz: behaltene Bestellungen + Versandkostenanteil der Kunden (Bruttobetrag inkl. USt)
  const shippingNetPerOrder = Math.round(shippingCharged / (1 + vatRate / 10000));
  const revenueNet = kept * price + orders * shippingNetPerOrder;
  const vatOut = Math.round((kept * price * vatRate) / 10000) + (orders * shippingCharged - orders * shippingNetPerOrder);
  const grossIn = revenueNet + vatOut;
  const fees = paymentFeeCents(cfg.shop.payments, Math.round(price * (1 + vatRate / 10000)) + shippingCharged) * orders;
  const unitCost = unitCostCents(c.industryId, c.grossMarginBp);
  // Retouren: Ware kommt zurück, 80 % sind wieder verkaufsfähig
  let cogs = kept * unitCost + Math.round(returns * unitCost * 0.2);
  if (p.stock?.stocked) {
    // Ware kommt aus dem Lager; 80 % der Retouren gehen zurück ins Lager
    takeStock(p.stock, kept + Math.round(returns * 0.2));
    cogs = 0;
  }
  const inputRate = eco.vatRateBp === 700 ? 700 : 1900;
  const vatOnCogs = Math.round((cogs * inputRate) / 10000);
  const shipCost = physical ? orders * SHIPPING_COST_NET_CENTS + returns * RETURN_SHIPPING_NET_CENTS : 0;
  const vatOnShip = Math.round(shipCost * 0.19);
  const base = { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay };
  await moveBusiness(tx, c.id, { ...base, amountCents: grossIn - fees, counterparty: 'Zahlungsdienstleister', purpose: `Onlineshop: ${orders} Bestellungen${returns ? `, ${returns} Retouren erstattet` : ''} (abzgl. Gebühren ${eur(fees)})`, category: 'ERLOESE' });
  if (cogs > 0) await moveBusiness(tx, c.id, { ...base, amountCents: -(cogs + vatOnCogs), counterparty: 'Lieferanten', purpose: `Wareneinsatz Onlineshop`, category: 'WARENEINSATZ' });
  if (shipCost > 0) await moveBusiness(tx, c.id, { ...base, amountCents: -(shipCost + vatOnShip), counterparty: 'Paketdienst', purpose: `Versand ${orders} Pakete${returns ? `, ${returns} Rücksendungen` : ''}`, category: 'VERSAND' });
  const deductible = chargesVat;
  await addStat(tx, c.id, date.year, date.month, {
    revenueNetCents: revenueNet,
    vatOutCents: vatOut,
    cogsNetCents: deductible ? cogs : cogs + vatOnCogs,
    vatInCents: deductible ? vatOnCogs + vatOnShip : 0,
    opexNetCents: fees + (deductible ? shipCost : shipCost + vatOnShip),
    units: kept,
    demandUnits: demand,
    lostUnits: lost,
    onlineOrders: orders,
    onlineRevenueNetCents: revenueNet,
  });
  await tx.website.update({ where: { id: w.id }, data: { visitsMonth: { increment: visits }, ordersMonth: { increment: orders }, returnsMonth: { increment: returns }, revenueMonthCents: { increment: BigInt(revenueNet) } } });
  return orders;
}

/** Abmahnung wegen Rechtsverstößen (Impressum, Datenschutz, Widerruf, Cookies). */
export async function runAbmahnungCheck(tx: Tx, ctx: WorldCtx, c: Company, w: Website) {
  if (!w.published || !c.ownerMemberId) return;
  if (w.lastAbmahnungGameDay != null && ctx.gameDay - w.lastAbmahnungGameDay < 30) return;
  const cfg = asConfig(w);
  const gaps = legalGaps(cfg, n(c.marketingMonthlyCents) > 0);
  if (!abmahnungToday(w.id, ctx.gameDay, gaps.length, cfg.shop.enabled)) return;
  const second = w.abmahnungen > 0;
  const cost = second ? ABMAHNUNG_COST_CENTS + 510_000 : ABMAHNUNG_COST_CENTS;
  await moveBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay, amountCents: -cost, counterparty: 'Kanzlei Lindqvist & Ohm', purpose: second ? 'Vertragsstrafe und Anwaltskosten (erneuter Verstoß)' : 'Abmahnkosten (Unterlassungserklärung)', category: 'RECHTSKOSTEN' });
  const d = gameDate(ctx.gameStartDate, ctx.gameDay);
  await addStat(tx, c.id, d.year, d.month, { opexNetCents: cost });
  await tx.website.update({ where: { id: w.id }, data: { lastAbmahnungGameDay: ctx.gameDay, abmahnungen: { increment: 1 } } });
  await sendLetter(tx, {
    worldId: ctx.worldId,
    memberId: c.ownerMemberId,
    companyId: c.id,
    gameDay: ctx.gameDay,
    sender: 'Kanzlei Lindqvist & Ohm (Wettbewerbsrecht)',
    kind: 'WARNUNG',
    subject: second ? `Vertragsstrafe – erneuter Verstoß auf ${w.domain}` : `Abmahnung wegen Wettbewerbsverstößen auf ${w.domain}`,
    body: second
      ? `Trotz abgegebener Unterlassungserklärung weist Ihre Website weiterhin Mängel auf: ${gaps.join(', ')}.\n\nWir machen die vereinbarte Vertragsstrafe von 5.100,00 € sowie unsere Kosten von ${eur(ABMAHNUNG_COST_CENTS)} geltend. Der Betrag wurde eingezogen.`
      : `Namens unseres Mandanten, eines Mitbewerbers, mahnen wir folgende Verstöße auf Ihrer Website ab: ${gaps.join(', ')}.\n\nSie haben die beigefügte strafbewehrte Unterlassungserklärung abgegeben und unsere Kosten (1,3 Geschäftsgebühr aus 10.000 €, Auslagen, USt) von ${eur(cost)} erstattet.\n\nBeheben Sie die Mängel umgehend – bei einem erneuten Verstoß wird eine Vertragsstrafe fällig.`,
  });
}

/** Monatliche Hosting- und Domainkosten, Monatszahlen zurücksetzen. */
export async function runWebsiteMonth(tx: Tx, ctx: WorldCtx, c: Company, label: string): Promise<{ opex: number; vatIn: number }> {
  const w = await tx.website.findUnique({ where: { companyId: c.id } });
  if (!w || !c.ownerMemberId) return { opex: 0, vatIn: 0 };
  await tx.website.update({ where: { id: w.id }, data: { visitsMonth: 0, ordersMonth: 0, returnsMonth: 0, revenueMonthCents: 0n } });
  if (!w.published) return { opex: 0, vatIn: 0 };
  const net = HOSTING[w.hosting as HostingPlan].monthlyNetCents + DOMAIN_MONTHLY_NET_CENTS;
  const gross = Math.round(net * 1.19);
  await moveBusiness(tx, c.id, { worldId: ctx.worldId, memberId: c.ownerMemberId, gameDay: ctx.gameDay, amountCents: -gross, counterparty: 'Webhoster', purpose: `Hosting und Domain ${w.domain} ${label}`, category: 'BUEROKOSTEN' });
  const deductible = !c.kleinunternehmer;
  return { opex: deductible ? net : gross, vatIn: deductible ? gross - net : 0 };
}

export async function websiteDto(tx: Tx, ctx: WorldCtx, c: Company, devBonus: number, awareness: number, purchasingPower: number): Promise<WebsiteDto> {
  const w = await getWebsite(tx, ctx, c);
  const cfg = asConfig(w);
  const q = scoreOf(w, c.industryId, devBonus);
  const taken = (await tx.website.findMany({ where: { worldId: ctx.worldId, domain: { not: null }, companyId: { not: c.id } }, select: { domain: true } })).map((x) => x.domain!);
  return {
    config: cfg,
    hosting: w.hosting as HostingPlan,
    domain: w.domain,
    published: w.published,
    publishedGameDay: w.publishedGameDay,
    score: q.score,
    quality: q.items,
    legalGaps: legalGaps(cfg, n(c.marketingMonthlyCents) > 0),
    onlineFit: ONLINE_FIT[c.industryId] ?? 0,
    monthlyCostCents: HOSTING[w.hosting as HostingPlan].monthlyNetCents + DOMAIN_MONTHLY_NET_CENTS,
    stats: { visitsMonth: w.visitsMonth, ordersMonth: w.ordersMonth, returnsMonth: w.returnsMonth, revenueMonthCents: n(w.revenueMonthCents), abmahnungen: w.abmahnungen },
    expectedOrdersPerDay: expectedOnlineOrders({ industryId: c.industryId, score: q.score, cfg, priceCents: n(c.priceCents), purchasingPower, awareness, reputation: c.reputation, boostFactor: 1, hosting: w.hosting as HostingPlan }),
    takenDomains: taken,
    devBonus,
  };
}
