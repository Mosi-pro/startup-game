/**
 * Gründung und Behördenwege: Notar, Handelsregister, Gewerbeamt, Finanzamt (Fragebogen
 * zur steuerlichen Erfassung, Steuernummer, Vorauszahlungen), IHK, Transparenzregister.
 */
import { KLEINUNTERNEHMER_VORJAHR_CENTS, corporateTax, hashString, industryEconomics, soleProprietorIncomeTax, tradeTax } from '@startup-sim/shared';
import type { Tx } from '../../db.js';
import type { AuthorityCase, Company } from '../../generated/prisma/client.js';
import { badRequest, conflict } from '../../http/errors.js';
import { city, eur, fmtDay, moveBusiness, movePrivate, n, processingDays, sendLetter, tryDebitPrivate } from './core.js';
import { addLiability, ensureVatFilings, isCorporation, type WorldCtx } from './taxes.js';

export const LEGAL_FORM_COSTS = {
  EINZELUNTERNEHMEN: { notaryCents: 0, registerCents: 0, minCapitalCents: 0 },
  UG: { notaryCents: 38_000, registerCents: 15_000, minCapitalCents: 100 },
  GMBH: { notaryCents: 105_000, registerCents: 15_000, minCapitalCents: 1_250_000 },
} as const;

const LEGAL_SUFFIX = { EINZELUNTERNEHMEN: 'e. K.', UG: 'UG (haftungsbeschränkt)', GMBH: 'GmbH' } as const;

export interface FoundInput {
  name: string;
  legalForm: 'EINZELUNTERNEHMEN' | 'UG' | 'GMBH';
  industryId: string;
  cityId: string;
  /** Einzuzahlendes Stammkapital (UG/GmbH) */
  capitalCents: number;
  kleinunternehmer: boolean;
}

export async function createCase(tx: Tx, ctx: WorldCtx, c: { memberId: string; companyId: string; authority: AuthorityCase['authority']; kind: string; title: string; status: AuthorityCase['status']; dueGameDay?: number; resolveIn?: [number, number]; data?: object }) {
  return tx.authorityCase.create({
    data: {
      worldId: ctx.worldId,
      memberId: c.memberId,
      companyId: c.companyId,
      authority: c.authority,
      kind: c.kind,
      title: c.title,
      status: c.status,
      createdGameDay: ctx.gameDay,
      dueGameDay: c.dueGameDay,
      resolveGameDay: c.resolveIn ? ctx.gameDay + processingDays(`${c.companyId}${c.kind}${ctx.gameDay}`, c.resolveIn[0], c.resolveIn[1]) : null,
      data: c.data,
    },
  });
}

/** Gründung eines Unternehmens durch einen Spieler. */
export async function foundCompany(tx: Tx, ctx: WorldCtx, member: { id: string; userId: string }, input: FoundInput) {
  const existing = await tx.company.findFirst({ where: { worldId: ctx.worldId, ownerMemberId: member.id, status: { in: ['PLANNING', 'FOUNDED', 'ACTIVE'] } } });
  if (existing) throw conflict('Du führst in dieser Welt bereits ein Unternehmen.');
  industryEconomics(input.industryId);
  const industry = await tx.industry.findUnique({ where: { id: input.industryId } });
  if (!industry) throw badRequest('Unbekannte Branche.');
  const c = await city(input.cityId).catch(() => {
    throw badRequest('Unbekannte Stadt.');
  });
  const costs = LEGAL_FORM_COSTS[input.legalForm];
  const capital = input.legalForm === 'EINZELUNTERNEHMEN' ? 0 : input.capitalCents;
  if (input.legalForm !== 'EINZELUNTERNEHMEN' && capital < costs.minCapitalCents) {
    throw badRequest(input.legalForm === 'GMBH' ? 'Bei der GmbH müssen mindestens 12.500 € des Stammkapitals von 25.000 € eingezahlt werden.' : 'Das Stammkapital der UG muss mindestens 1 € betragen.');
  }
  const savings = await tx.founderSavings.findUnique({ where: { memberId: member.id } });
  const needed = costs.notaryCents + capital + (input.legalForm === 'EINZELUNTERNEHMEN' ? c.tradeRegFeeCents : 0);
  if (!savings || n(savings.balanceCents) < needed) throw badRequest(`Dein Privatkonto reicht nicht aus. Benötigt werden ${eur(needed)} (Gebühren und Kapital).`);

  const fullName = `${input.name.trim()} ${LEGAL_SUFFIX[input.legalForm]}`.slice(0, 80);
  if (await tx.company.findFirst({ where: { worldId: ctx.worldId, name: fullName } })) throw conflict('Ein Unternehmen mit diesem Namen existiert in dieser Welt bereits.');

  const eco = industryEconomics(input.industryId);
  const company = await tx.company.create({
    data: {
      worldId: ctx.worldId,
      name: fullName,
      legalForm: input.legalForm,
      industryId: input.industryId,
      headquartersCityId: c.id,
      status: 'FOUNDED',
      foundingPath: 'BOOTSTRAP',
      createdById: member.userId,
      ownerMemberId: member.id,
      foundedGameDay: ctx.gameDay,
      shareCapitalCents: BigInt(input.legalForm === 'GMBH' ? 2_500_000 : capital),
      priceCents: BigInt(Math.round((eco.ticketCents * (0.85 + 0.15 * (c.purchasingPower / 100))) / 100) * 100),
      kleinunternehmer: input.kleinunternehmer,
      members: { create: { userId: member.userId, role: 'FOUNDER' } },
      shareholders: { create: { holderType: 'USER', userId: member.userId, shares: 10000, acquiredGameDay: ctx.gameDay } },
    },
  });
  await tx.worldMember.update({ where: { id: member.id }, data: { foundingPath: 'BOOTSTRAP' } });
  const base = { worldId: ctx.worldId, memberId: member.id, gameDay: ctx.gameDay };

  await sendLetter(tx, { ...base, companyId: company.id, authority: 'BANK', kind: 'INFO', subject: 'Ihr Geschäftskonto ist eröffnet', body: `Willkommen als Geschäftskunde!\n\nFür ${fullName} wurde ein Geschäftskonto eröffnet.\nKontoführung: 9,90 € monatlich (umsatzsteuerfrei).\nGeduldete Überziehung: 13,0 % p. a.\n\nIhre Hausbank` });

  if (input.legalForm === 'EINZELUNTERNEHMEN') {
    await movePrivate(tx, { ...base, amountCents: -c.tradeRegFeeCents, counterparty: `Stadtkasse ${c.name}`, purpose: `Gebühr Gewerbeanmeldung ${fullName}`, category: 'GEBUEHREN' });
    await createCase(tx, ctx, { memberId: member.id, companyId: company.id, authority: 'GEWERBEAMT', kind: 'GEWERBE_ANMELDUNG', title: `Gewerbeanmeldung bei der Stadt ${c.name}`, status: 'PROCESSING', resolveIn: [1, 3], data: { feeCents: c.tradeRegFeeCents } });
  } else {
    await movePrivate(tx, { ...base, amountCents: -costs.notaryCents, counterparty: 'Notariat', purpose: `Notarkosten Gründung ${fullName} (${input.legalForm === 'UG' ? 'Musterprotokoll' : 'Gesellschaftsvertrag'}) inkl. USt`, category: 'GEBUEHREN' });
    await createCase(tx, ctx, { memberId: member.id, companyId: company.id, authority: 'NOTAR', kind: 'NOTAR_BEURKUNDUNG', title: input.legalForm === 'UG' ? 'Beurkundung Musterprotokoll' : 'Beurkundung Gesellschaftsvertrag', status: 'PROCESSING', resolveIn: [2, 6], data: { capitalCents: capital } });
  }
  return company;
}

function taxNumberFor(companyId: string) {
  const h = hashString(companyId);
  return `${10 + (h % 89)}/${String(100 + ((h >>> 8) % 899))}/${String(10000 + ((h >>> 4) % 89999))}`;
}

function registerCourt(cityName: string) {
  return cityName === 'Berlin' ? 'Amtsgericht Charlottenburg' : `Amtsgericht ${cityName}`;
}

async function startFinanzamtFragebogen(tx: Tx, ctx: WorldCtx, company: Company) {
  await createCase(tx, ctx, { memberId: company.ownerMemberId!, companyId: company.id, authority: 'FINANZAMT', kind: 'FRAGEBOGEN', title: 'Fragebogen zur steuerlichen Erfassung', status: 'WAITING_PLAYER', dueGameDay: ctx.gameDay + 30 });
  await sendLetter(tx, {
    worldId: ctx.worldId,
    memberId: company.ownerMemberId!,
    companyId: company.id,
    authority: 'FINANZAMT',
    kind: 'AUFFORDERUNG',
    subject: 'Aufforderung: Fragebogen zur steuerlichen Erfassung',
    body: `Sehr geehrte Damen und Herren,\n\nwir haben von der Aufnahme Ihrer Tätigkeit (${company.name}) Kenntnis erhalten. Bitte übermitteln Sie den Fragebogen zur steuerlichen Erfassung innerhalb eines Monats bis zum ${fmtDay(ctx.gameStartDate, ctx.gameDay + 30)} elektronisch.\n\nAnhand Ihrer Angaben (erwarteter Umsatz und Gewinn) setzen wir Ihre Steuernummer, den Voranmeldungszeitraum der Umsatzsteuer und ggf. Vorauszahlungen fest.\n\nMit freundlichen Grüßen\nIhr Finanzamt`,
    gameDay: ctx.gameDay,
  });
}

async function activate(tx: Tx, ctx: WorldCtx, company: Company) {
  await tx.company.update({ where: { id: company.id }, data: { status: 'ACTIVE', operatingSinceDay: ctx.gameDay } });
  await startFinanzamtFragebogen(tx, ctx, company);
  await createCase(tx, ctx, { memberId: company.ownerMemberId!, companyId: company.id, authority: 'IHK', kind: 'IHK_MITGLIEDSCHAFT', title: 'IHK-Zugehörigkeit', status: 'PROCESSING', resolveIn: [20, 40] });
}

/** Behörde schließt einen Vorgang ab. */
export async function resolveCase(tx: Tx, ctx: WorldCtx, kase: AuthorityCase) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: kase.companyId! } });
  const c = await city(company.headquartersCityId);
  const base = { worldId: ctx.worldId, memberId: kase.memberId, companyId: company.id, gameDay: ctx.gameDay };
  const done = () => tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'DONE', completedGameDay: ctx.gameDay } });

  switch (kase.kind) {
    case 'GEWERBE_ANMELDUNG': {
      await done();
      await sendLetter(tx, { ...base, authority: 'GEWERBEAMT', kind: 'BESCHEID', subject: 'Empfangsbestätigung der Gewerbeanmeldung (Gewerbeschein)', body: `Ihre Gewerbeanmeldung für ${company.name}, Betriebssitz ${c.name}, wurde entgegengenommen.\n\nDas Gewerbeamt informiert automatisch das Finanzamt, die IHK, die Berufsgenossenschaft und das Statistische Landesamt.\nGewerbesteuer-Hebesatz der Gemeinde: ${c.tradeTaxRate} %.\n\nStadt ${c.name} – Gewerbeamt` });
      await activate(tx, ctx, company);
      return;
    }
    case 'NOTAR_BEURKUNDUNG': {
      const capital = n((kase.data as { capitalCents?: number } | null)?.capitalCents);
      const ok = await tryDebitPrivate(tx, { worldId: ctx.worldId, memberId: kase.memberId, gameDay: ctx.gameDay, amountCents: -capital, counterparty: company.name, purpose: 'Einzahlung Stammkapital', category: 'KAPITAL' });
      if (!ok) {
        // Kapital fehlt: Notar wartet, Spieler muss Privatkonto auffüllen
        await tx.authorityCase.update({ where: { id: kase.id }, data: { resolveGameDay: ctx.gameDay + 7 } });
        await sendLetter(tx, { ...base, authority: 'NOTAR', kind: 'WARNUNG', subject: 'Stammkapital noch nicht eingezahlt', body: `Für die Anmeldung zum Handelsregister fehlt der Nachweis über die Einzahlung des Stammkapitals (${eur(capital)}). Ihr Privatkonto weist nicht genügend Guthaben auf. Wir prüfen in 7 Tagen erneut.` });
        return;
      }
      await moveBusiness(tx, company.id, { worldId: ctx.worldId, memberId: kase.memberId, gameDay: ctx.gameDay, amountCents: capital, counterparty: 'Gesellschafter', purpose: 'Einzahlung Stammkapital', category: 'KAPITAL' });
      await done();
      await sendLetter(tx, { ...base, authority: 'NOTAR', kind: 'INFO', subject: 'Gesellschaftsvertrag beurkundet – Anmeldung zum Handelsregister', body: `Die Gründung von ${company.name} wurde beurkundet. Nach Nachweis der Einzahlung des Stammkapitals (${eur(capital)}) haben wir die Gesellschaft elektronisch beim ${registerCourt(c.name)} zur Eintragung angemeldet.\n\nBis zur Eintragung handeln Sie als „Gesellschaft in Gründung“ und haften persönlich.` });
      await createCase(tx, ctx, { memberId: kase.memberId, companyId: company.id, authority: 'HANDELSREGISTER', kind: 'HR_EINTRAGUNG', title: `Eintragung ins Handelsregister (${registerCourt(c.name)})`, status: 'PROCESSING', resolveIn: [5, 14] });
      return;
    }
    case 'HR_EINTRAGUNG': {
      const hrb = `HRB ${10000 + (hashString(company.id) % 280000)}${c.name === 'Berlin' ? ' B' : ''}`;
      await tx.company.update({ where: { id: company.id }, data: { registerNumber: hrb } });
      await done();
      await addLiability(tx, ctx, company, { kind: 'FEE', authority: 'HANDELSREGISTER', label: `Kostenrechnung ${registerCourt(c.name)} – Ersteintragung`, amountCents: LEGAL_FORM_COSTS[company.legalForm as 'UG' | 'GMBH'].registerCents, dueGameDay: ctx.gameDay + 14 });
      await sendLetter(tx, { ...base, authority: 'HANDELSREGISTER', kind: 'BESCHEID', subject: `Eintragungsnachricht ${hrb}`, body: `In das Handelsregister B des ${registerCourt(c.name)} wurde eingetragen:\n${hrb}: ${company.name}, Sitz: ${c.name}.\nStammkapital: ${eur(n(company.shareCapitalCents))}.\n\nDie Gesellschaft ist damit entstanden. Die Kostenrechnung (${eur(LEGAL_FORM_COSTS[company.legalForm as 'UG' | 'GMBH'].registerCents)}) folgt separat.\n\nHinweis: Die wirtschaftlich Berechtigten sind unverzüglich dem Transparenzregister zu melden (§ 20 GwG).` });
      await createCase(tx, ctx, { memberId: kase.memberId, companyId: company.id, authority: 'TRANSPARENZREGISTER', kind: 'TRANSPARENZREGISTER', title: 'Meldung der wirtschaftlich Berechtigten', status: 'WAITING_PLAYER', dueGameDay: ctx.gameDay + 30 });
      const fee = c.tradeRegFeeCents;
      await moveBusiness(tx, company.id, { worldId: ctx.worldId, memberId: kase.memberId, gameDay: ctx.gameDay, amountCents: -fee, counterparty: `Stadtkasse ${c.name}`, purpose: `Gebühr Gewerbeanmeldung ${company.name}`, category: 'GEBUEHREN' });
      await createCase(tx, ctx, { memberId: kase.memberId, companyId: company.id, authority: 'GEWERBEAMT', kind: 'GEWERBE_ANMELDUNG', title: `Gewerbeanmeldung bei der Stadt ${c.name}`, status: 'PROCESSING', resolveIn: [1, 3], data: { feeCents: fee } });
      return;
    }
    case 'FRAGEBOGEN': {
      // Bearbeitung des eingereichten Fragebogens -> Steuernummer
      const d = (kase.data ?? {}) as { expectedRevenueCents?: number; expectedProfitCents?: number; kleinunternehmer?: boolean; estimated?: boolean };
      const revenue = n(d.expectedRevenueCents);
      const profit = n(d.expectedProfitCents);
      const eco = industryEconomics(company.industryId);
      const kuAllowed = !!d.kleinunternehmer && revenue <= KLEINUNTERNEHMER_VORJAHR_CENTS;
      const expectedVat = eco.vatExempt ? 0 : Math.round((revenue * eco.vatRateBp) / 10000 * 0.6);
      const vatPeriod = kuAllowed || eco.vatExempt ? 'NONE' : expectedVat > 900_000 ? 'MONTHLY' : 'QUARTERLY';
      const income = isCorporation(company) ? corporateTax(profit).total : soleProprietorIncomeTax(profit, c.tradeTaxRate).total;
      const trade = tradeTax(profit, c.tradeTaxRate, !isCorporation(company)).gewst;
      const prepayIncome = income >= 40_000 ? Math.round(income / 4 / 100) * 100 : 0;
      const prepayTrade = trade >= 20_000 ? Math.round(trade / 4 / 100) * 100 : 0;
      const taxNumber = taxNumberFor(company.id);
      const updated = await tx.company.update({
        where: { id: company.id },
        data: { taxNumber, kleinunternehmer: kuAllowed, vatPeriod, expectedProfitCents: BigInt(profit), prepayIncomeQuarterCents: BigInt(prepayIncome), prepayTradeQuarterCents: BigInt(prepayTrade) },
      });
      await done();
      const kuNote = d.kleinunternehmer && !kuAllowed ? `\nDie Kleinunternehmerregelung (§ 19 UStG) kann nicht angewendet werden, da der erwartete Umsatz ${eur(revenue)} die Grenze von 25.000 € übersteigt. Sie müssen Umsatzsteuer ausweisen.` : '';
      await sendLetter(tx, {
        ...base,
        authority: 'FINANZAMT',
        kind: 'BESCHEID',
        subject: `Mitteilung über die Erteilung der Steuernummer ${taxNumber}`,
        body: `Für ${company.name} wurde folgende Steuernummer vergeben: ${taxNumber}\n\nUmsatzsteuer: ${
          vatPeriod === 'NONE' ? (eco.vatExempt ? 'Ihre Umsätze sind steuerfrei (§ 4 UStG) – keine Voranmeldungen.' : 'Kleinunternehmer nach § 19 UStG – keine Umsatzsteuer, kein Vorsteuerabzug, keine Voranmeldungen.') : `Voranmeldungen ${vatPeriod === 'MONTHLY' ? 'monatlich' : 'vierteljährlich'}, jeweils bis zum 10. des Folgemonats.`
        }${kuNote}\n\n${
          prepayIncome || prepayTrade
            ? `Vorauszahlungsbescheid (auf Grundlage Ihres geschätzten Gewinns von ${eur(profit)}):\n${prepayIncome ? `• ${isCorporation(company) ? 'Körperschaftsteuer' : 'Einkommensteuer'}: ${eur(prepayIncome)} je Quartal (10.03./10.06./10.09./10.12.)\n` : ''}${prepayTrade ? `• Gewerbesteuer: ${eur(prepayTrade)} je Quartal (15.02./15.05./15.08./15.11.)\n` : ''}`
            : 'Vorauszahlungen werden derzeit nicht festgesetzt.'
        }\n\nBitte geben Sie die Steuernummer auf allen Rechnungen an.\n\nIhr Finanzamt`,
      });
      await ensureVatFilings(tx, ctx, updated);
      return;
    }
    case 'BETRIEBSNUMMER': {
      const nr = String(10_000_000 + (hashString(`bbnr${company.id}`) % 89_999_999));
      await tx.company.update({ where: { id: company.id }, data: { employerNumber: nr } });
      await done();
      await sendLetter(tx, { ...base, authority: 'ARBEITSAGENTUR', kind: 'BESCHEID', subject: `Zuteilung der Betriebsnummer ${nr}`, body: `Für den Beschäftigungsbetrieb ${company.name} in ${c.name} wurde die Betriebsnummer ${nr} vergeben.\n\nGeben Sie die Betriebsnummer bei allen Meldungen zur Sozialversicherung an (Anmeldung neuer Beschäftigter, Beitragsnachweise). Ohne Betriebsnummer können Sie niemanden anmelden.\n\nBundesagentur für Arbeit – Betriebsnummern-Service` });
      return;
    }
    case 'BAUANTRAG': {
      const { permitDecided } = await import('./build.js');
      await permitDecided(tx, ctx, kase);
      return;
    }
    case 'IHK_MITGLIEDSCHAFT': {
      await done();
      if (isCorporation(company)) {
        const fee = company.legalForm === 'GMBH' ? 25_000 : 15_000;
        await addLiability(tx, ctx, company, { kind: 'FEE', authority: 'IHK', label: 'IHK-Beitrag – Grundbeitrag', amountCents: fee, dueGameDay: ctx.gameDay + 30 });
        await sendLetter(tx, { ...base, authority: 'IHK', kind: 'RECHNUNG', subject: 'Beitragsbescheid der IHK', body: `Als Kapitalgesellschaft ist ${company.name} kraft Gesetzes Mitglied der IHK (§ 2 IHKG).\nGrundbeitrag: ${eur(fee)}, fällig binnen 30 Tagen. Eine Umlage auf den Gewerbeertrag wird nach Vorliegen des Gewerbesteuermessbescheids erhoben.` });
      } else {
        await sendLetter(tx, { ...base, authority: 'IHK', kind: 'INFO', subject: 'Willkommen in der IHK', body: `Mit der Gewerbeanmeldung ist ${company.name} Mitglied der IHK geworden.\nAls Existenzgründer (natürliche Person) sind Sie im Gründungsjahr und im Folgejahr vom Beitrag befreit, solange Ihr Gewinn 25.000 € nicht übersteigt.\n\nNutzen Sie unsere kostenlose Gründungsberatung!` });
      }
      return;
    }
  }
  await done();
}

/** Spieler reicht einen Vorgang ein (Fragebogen, Transparenzregister). */
export async function submitCase(tx: Tx, ctx: WorldCtx, kase: AuthorityCase, payload: { expectedRevenueCents?: number; expectedProfitCents?: number; kleinunternehmer?: boolean }) {
  if (kase.status !== 'WAITING_PLAYER' && kase.status !== 'OVERDUE') throw conflict('Dieser Vorgang erwartet keine Eingabe.');
  if (kase.kind === 'FRAGEBOGEN') {
    if (payload.expectedRevenueCents == null || payload.expectedProfitCents == null) throw badRequest('Bitte erwarteten Umsatz und Gewinn angeben.');
    await tx.authorityCase.update({
      where: { id: kase.id },
      data: { status: 'PROCESSING', data: { expectedRevenueCents: payload.expectedRevenueCents, expectedProfitCents: payload.expectedProfitCents, kleinunternehmer: !!payload.kleinunternehmer }, resolveGameDay: ctx.gameDay + processingDays(kase.id, 14, 35) },
    });
    return 'Der Fragebogen wurde übermittelt. Das Finanzamt teilt die Steuernummer in 2–5 Wochen mit.';
  }
  if (kase.kind === 'TRANSPARENZREGISTER') {
    await tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'DONE', completedGameDay: ctx.gameDay } });
    return 'Die Meldung an das Transparenzregister wurde abgegeben.';
  }
  if (kase.kind === 'BG_ANMELDUNG') {
    await registerBg(tx, ctx, kase, false);
    return 'Ihr Unternehmen ist bei der Berufsgenossenschaft angemeldet. Die Beiträge werden mit der Lohnabrechnung abgeführt.';
  }
  if (kase.kind === 'BAUANTRAG_NACHREICHUNG') {
    await tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'DONE', completedGameDay: ctx.gameDay } });
    const pid = (kase.data as { projectId?: string } | null)?.projectId;
    await createCase(tx, ctx, { memberId: kase.memberId, companyId: kase.companyId!, authority: 'BAUAMT', kind: 'BAUANTRAG', title: 'Bauantrag – nachgereichte Unterlagen', status: 'PROCESSING', resolveIn: [8, 18], data: { projectId: pid, round: 2 } });
    return 'Die Unterlagen wurden beim Bauamt nachgereicht. Die Prüfung dauert noch 1–3 Wochen.';
  }
  throw badRequest('Dieser Vorgang kann nicht eingereicht werden.');
}

/** Frist eines Spieler-Vorgangs verstrichen. */
export async function caseOverdue(tx: Tx, ctx: WorldCtx, kase: AuthorityCase) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: kase.companyId! } });
  const base = { worldId: ctx.worldId, memberId: kase.memberId, companyId: company.id, gameDay: ctx.gameDay };
  const newDue = ctx.gameDay + 14;
  if (kase.kind === 'FRAGEBOGEN') {
    if (kase.remindedCount === 0) {
      await sendLetter(tx, { ...base, authority: 'FINANZAMT', kind: 'MAHNUNG', subject: 'Erinnerung: Fragebogen zur steuerlichen Erfassung', body: `Der Fragebogen zur steuerlichen Erfassung für ${company.name} liegt noch nicht vor. Bitte übermitteln Sie ihn bis zum ${fmtDay(ctx.gameStartDate, newDue)}.\n\nFür den Fall der Nichtabgabe wird ein Zwangsgeld von 250,00 € angedroht (§§ 328, 329, 332 AO).` });
    } else if (kase.remindedCount < 3) {
      await addLiability(tx, ctx, company, { kind: 'PENALTY', label: 'Zwangsgeld – Fragebogen zur steuerlichen Erfassung', amountCents: 25_000, dueGameDay: ctx.gameDay + 14 });
      await sendLetter(tx, { ...base, authority: 'FINANZAMT', kind: 'BESCHEID', subject: 'Festsetzung eines Zwangsgeldes', body: `Da der Fragebogen trotz Erinnerung nicht abgegeben wurde, wird ein Zwangsgeld von 250,00 € festgesetzt. Neue Frist: ${fmtDay(ctx.gameStartDate, newDue)}.` });
    } else {
      // Finanzamt erfasst von Amts wegen mit geschätzten Werten
      const eco = industryEconomics(company.industryId);
      const est = eco.ticketCents * eco.capacityX100 * 2.5;
      await tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'PROCESSING', data: { expectedRevenueCents: est, expectedProfitCents: Math.round(est * 0.45), kleinunternehmer: false, estimated: true }, resolveGameDay: ctx.gameDay + 7, remindedCount: { increment: 1 } } });
      return;
    }
    await tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'OVERDUE', dueGameDay: newDue, remindedCount: { increment: 1 } } });
    return;
  }
  if (kase.kind === 'BG_ANMELDUNG') {
    await addLiability(tx, ctx, company, { kind: 'PENALTY', authority: 'BERUFSGENOSSENSCHAFT', label: 'Bußgeld – verspätete Anmeldung zur Unfallversicherung', amountCents: 50_000, dueGameDay: ctx.gameDay + 14 });
    await registerBg(tx, ctx, kase, true);
    return;
  }
  if (kase.kind === 'BAUANTRAG_NACHREICHUNG') {
    await tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'CANCELLED', completedGameDay: ctx.gameDay } });
    const pid = (kase.data as { projectId?: string } | null)?.projectId;
    if (pid) {
      const { permitRejected } = await import('./build.js');
      await permitRejected(tx, ctx, pid, 'Die angeforderten Unterlagen wurden nicht fristgerecht eingereicht. Der Bauantrag gilt als zurückgenommen.');
    }
    return;
  }
  if (kase.kind === 'TRANSPARENZREGISTER') {
    if (kase.remindedCount >= 2) {
      await tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'OVERDUE', dueGameDay: null } });
      return;
    }
    await addLiability(tx, ctx, company, { kind: 'PENALTY', authority: 'TRANSPARENZREGISTER', label: 'Bußgeld – fehlende Meldung zum Transparenzregister', amountCents: 50_000, dueGameDay: ctx.gameDay + 14 });
    await sendLetter(tx, { ...base, authority: 'TRANSPARENZREGISTER', kind: 'BESCHEID', subject: 'Bußgeldbescheid (§ 56 GwG)', body: `Die Meldung der wirtschaftlich Berechtigten von ${company.name} zum Transparenzregister ist nicht erfolgt. Gegen Sie wird ein Bußgeld von 500,00 € festgesetzt. Holen Sie die Meldung bis zum ${fmtDay(ctx.gameStartDate, ctx.gameDay + 30)} nach.` });
    await tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'OVERDUE', dueGameDay: ctx.gameDay + 30, remindedCount: { increment: 1 } } });
  }
}

async function registerBg(tx: Tx, ctx: WorldCtx, kase: AuthorityCase, late: boolean) {
  const company = await tx.company.update({ where: { id: kase.companyId! }, data: { bgRegistered: true } });
  await tx.authorityCase.update({ where: { id: kase.id }, data: { status: 'DONE', completedGameDay: ctx.gameDay } });
  const nr = `${hashString(`bg${company.id}`) % 900_000 + 100_000}`;
  await sendLetter(tx, { worldId: ctx.worldId, memberId: kase.memberId, companyId: company.id, gameDay: ctx.gameDay, authority: 'BERUFSGENOSSENSCHAFT', kind: 'BESCHEID', subject: `Aufnahmebescheid – Mitgliedsnummer ${nr}`, body: `${company.name} ist ${late ? 'von Amts wegen ' : ''}Mitglied der Berufsgenossenschaft (gesetzliche Unfallversicherung, § 150 SGB VII). Ihre Beschäftigten sind bei Arbeits- und Wegeunfällen versichert.\n\nBeitrag: rund 1,2 % der Lohnsumme, wird mit der Lohnabrechnung abgeführt.\nMitgliedsnummer: ${nr}` });
}

export async function processCasesDay(tx: Tx, ctx: WorldCtx) {
  const toResolve = await tx.authorityCase.findMany({ where: { worldId: ctx.worldId, status: 'PROCESSING', resolveGameDay: { lte: ctx.gameDay } } });
  for (const k of toResolve) await resolveCase(tx, ctx, k);
  const overdue = await tx.authorityCase.findMany({ where: { worldId: ctx.worldId, status: { in: ['WAITING_PLAYER', 'OVERDUE'] }, dueGameDay: { lt: ctx.gameDay } } });
  for (const k of overdue) await caseOverdue(tx, ctx, k);
}
