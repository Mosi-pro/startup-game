import { dateParts, formatEuro } from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import { prisma } from '../../db.js';
import type { AuthorityType, LetterKind, Prisma } from '../../generated/prisma/client.js';

export const n = (v: bigint | number | null | undefined) => (v == null ? 0 : typeof v === 'bigint' ? Number(v) : v);
export const eur = (cents: number) => formatEuro(cents);

/** Startkapital (Privatkonto) je Schwierigkeitsgrad. */
export const STARTING_SAVINGS_CENTS: Record<string, number> = {
  EASY: 6_000_000,
  NORMAL: 2_500_000,
  HARD: 1_200_000,
  REALISTIC: 1_800_000,
};

export const AUTHORITY_NAMES: Record<AuthorityType, string> = {
  GEWERBEAMT: 'Gewerbeamt',
  FINANZAMT: 'Finanzamt',
  NOTAR: 'Notariat',
  HANDELSREGISTER: 'Amtsgericht – Registergericht',
  TRANSPARENZREGISTER: 'Bundesverwaltungsamt – Transparenzregister',
  IHK: 'Industrie- und Handelskammer',
  BANK: 'Hausbank',
  KRANKENKASSE: 'Krankenkasse',
  ARBEITSAGENTUR: 'Bundesagentur für Arbeit – Betriebsnummern-Service',
  BERUFSGENOSSENSCHAFT: 'Berufsgenossenschaft',
  BAUAMT: 'Bauaufsichtsamt',
};

// ---------------- Stammdaten-Cache (Städte ändern sich nur per Seed) ----------------
export interface CityInfo {
  id: string;
  name: string;
  population: number;
  purchasingPower: number;
  tradeTaxRate: number;
  tradeRegFeeCents: number;
  rentIndex: number;
  wageIndex: number;
}
let cityCache: Map<string, CityInfo> | null = null;
export async function cities(): Promise<Map<string, CityInfo>> {
  if (!cityCache) {
    const rows = await prisma.city.findMany();
    cityCache = new Map(rows.map((c) => [c.id, c]));
  }
  return cityCache;
}
export async function city(id: string | null | undefined): Promise<CityInfo> {
  const c = id ? (await cities()).get(id) : undefined;
  if (!c) throw new Error(`Unbekannte Stadt: ${id}`);
  return c;
}

export function gameDate(gameStartDate: string, gameDay: number) {
  return dateParts(gameStartDate, gameDay);
}
export const fmtDay = (gameStartDate: string, gameDay: number) =>
  gameDate(gameStartDate, gameDay).date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

// ---------------- Konten ----------------
export interface Movement {
  worldId: string;
  memberId: string;
  gameDay: number;
  amountCents: number;
  counterparty: string;
  purpose: string;
  category: string;
}

/** Bucht auf das Geschäftskonto (Betrag mit Vorzeichen). Gibt den neuen Kontostand zurück. */
export async function moveBusiness(tx: Tx, companyId: string, m: Movement): Promise<number> {
  if (m.amountCents === 0) return n((await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { bankBalanceCents: true } })).bankBalanceCents);
  const c = await tx.company.update({ where: { id: companyId }, data: { bankBalanceCents: { increment: BigInt(m.amountCents) } }, select: { bankBalanceCents: true } });
  await tx.bankTransaction.create({
    data: { worldId: m.worldId, memberId: m.memberId, companyId, account: 'BUSINESS', gameDay: m.gameDay, amountCents: BigInt(m.amountCents), balanceAfterCents: c.bankBalanceCents, counterparty: m.counterparty.slice(0, 80), purpose: m.purpose.slice(0, 160), category: m.category },
  });
  return n(c.bankBalanceCents);
}

/** Bucht auf das Privatkonto des Spielers. */
export async function movePrivate(tx: Tx, m: Movement): Promise<number> {
  const s = await tx.founderSavings.update({ where: { memberId: m.memberId }, data: { balanceCents: { increment: BigInt(m.amountCents) } }, select: { balanceCents: true } });
  await tx.bankTransaction.create({
    data: { worldId: m.worldId, memberId: m.memberId, account: 'PRIVATE', gameDay: m.gameDay, amountCents: BigInt(m.amountCents), balanceAfterCents: s.balanceCents, counterparty: m.counterparty.slice(0, 80), purpose: m.purpose.slice(0, 160), category: m.category },
  });
  return n(s.balanceCents);
}

/** Belastung nur, wenn gedeckt (für Überweisungen/Lastschriften). Gibt false zurück, wenn nicht genug Guthaben. */
export async function tryDebitBusiness(tx: Tx, companyId: string, m: Movement): Promise<boolean> {
  const amount = Math.abs(m.amountCents);
  const upd = await tx.company.updateMany({ where: { id: companyId, bankBalanceCents: { gte: BigInt(amount) } }, data: { bankBalanceCents: { decrement: BigInt(amount) } } });
  if (upd.count !== 1) return false;
  const c = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { bankBalanceCents: true } });
  await tx.bankTransaction.create({
    data: { worldId: m.worldId, memberId: m.memberId, companyId, account: 'BUSINESS', gameDay: m.gameDay, amountCents: BigInt(-amount), balanceAfterCents: c.bankBalanceCents, counterparty: m.counterparty.slice(0, 80), purpose: m.purpose.slice(0, 160), category: m.category },
  });
  return true;
}

export async function tryDebitPrivate(tx: Tx, m: Movement): Promise<boolean> {
  const amount = Math.abs(m.amountCents);
  const upd = await tx.founderSavings.updateMany({ where: { memberId: m.memberId, balanceCents: { gte: BigInt(amount) } }, data: { balanceCents: { decrement: BigInt(amount) } } });
  if (upd.count !== 1) return false;
  const s = await tx.founderSavings.findUniqueOrThrow({ where: { memberId: m.memberId }, select: { balanceCents: true } });
  await tx.bankTransaction.create({
    data: { worldId: m.worldId, memberId: m.memberId, account: 'PRIVATE', gameDay: m.gameDay, amountCents: BigInt(-amount), balanceAfterCents: s.balanceCents, counterparty: m.counterparty.slice(0, 80), purpose: m.purpose.slice(0, 160), category: m.category },
  });
  return true;
}

// ---------------- Monatswerte ----------------
export type StatDelta = Partial<{
  revenueNetCents: number;
  vatOutCents: number;
  cogsNetCents: number;
  vatInCents: number;
  opexNetCents: number;
  nonDeductibleCents: number;
  units: number;
  demandUnits: number;
  lostUnits: number;
  personnelCents: number;
  onlineOrders: number;
  onlineRevenueNetCents: number;
}>;

export async function addStat(tx: Tx, companyId: string, year: number, month: number, d: StatDelta) {
  const inc: Record<string, { increment: bigint | number }> = {};
  const create: Record<string, bigint | number> = {};
  for (const [k, v] of Object.entries(d)) {
    if (!v) continue;
    const isInt = k === 'units' || k === 'demandUnits' || k === 'lostUnits' || k === 'onlineOrders';
    inc[k] = { increment: isInt ? v : BigInt(v) };
    create[k] = isInt ? v : BigInt(v);
  }
  if (Object.keys(inc).length === 0) return;
  await tx.companyMonthStat.upsert({
    where: { companyId_year_month: { companyId, year, month } },
    create: { companyId, year, month, ...create } as Prisma.CompanyMonthStatUncheckedCreateInput,
    update: inc as Prisma.CompanyMonthStatUpdateInput,
  });
}

// ---------------- Post & Vorgänge ----------------
export interface LetterInput {
  worldId: string;
  memberId: string;
  companyId?: string | null;
  authority?: AuthorityType | null;
  sender?: string;
  kind: LetterKind;
  subject: string;
  body: string;
  gameDay: number;
}
export async function sendLetter(tx: Tx, l: LetterInput) {
  await tx.letter.create({
    data: {
      worldId: l.worldId,
      memberId: l.memberId,
      companyId: l.companyId ?? null,
      authority: l.authority ?? null,
      sender: l.sender ?? (l.authority ? AUTHORITY_NAMES[l.authority] : 'Post'),
      kind: l.kind,
      subject: l.subject.slice(0, 160),
      body: l.body,
      gameDay: l.gameDay,
    },
  });
}

/** Deterministische Bearbeitungsdauer einer Behörde (Tage). */
export function processingDays(key: string, min: number, max: number) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return min + (h % (max - min + 1));
}
