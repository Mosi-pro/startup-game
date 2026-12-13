/**
 * Finanzierung: Bankkredit (Hausbank, KfW-Startgeld, mit Bürgschaftsbank), Fördermittel, Insolvenz.
 * Reine Rechenregeln – Server und Client rechnen identisch.
 */

export type LoanKind = 'BANK' | 'KFW' | 'BUERGSCHAFT';
export type LoanPurpose = 'INVESTITION' | 'BETRIEBSMITTEL' | 'WARENLAGER' | 'UMSCHULDUNG';

export const LOAN_KINDS: Record<LoanKind, { label: string; note: string; minCents: number; maxCents: number; minMonths: number; maxMonths: number; graceMonths: number; scoreBonus: number; baseRateBp: number; maxAgeMonths: number | null }> = {
  BANK: {
    label: 'Hausbank-Darlehen',
    note: 'Klassisches Ratendarlehen. Die Bank trägt das volle Risiko und verlangt deshalb Zahlen, Sicherheiten und ein überzeugendes Gespräch.',
    minCents: 500_000,
    maxCents: 50_000_000,
    minMonths: 12,
    maxMonths: 84,
    graceMonths: 0,
    scoreBonus: 0,
    baseRateBp: 520,
    maxAgeMonths: null,
  },
  KFW: {
    label: 'KfW-Gründerkredit StartGeld (über die Hausbank)',
    note: 'Förderkredit bis 125.000 € für Gründungen bis 5 Jahre. Die KfW übernimmt 80 % des Risikos der Hausbank, 1 tilgungsfreies Jahr.',
    minCents: 500_000,
    maxCents: 12_500_000,
    minMonths: 24,
    maxMonths: 120,
    graceMonths: 12,
    scoreBonus: 14,
    baseRateBp: 470,
    maxAgeMonths: 60,
  },
  BUERGSCHAFT: {
    label: 'Bankdarlehen mit Ausfallbürgschaft der Bürgschaftsbank',
    note: 'Die Bürgschaftsbank des Landes bürgt für 80 % – geeignet, wenn Sicherheiten fehlen. Kosten: 1,5 % Bearbeitungsentgelt einmalig und 1 % p. a. Bürgschaftsprovision.',
    minCents: 1_000_000,
    maxCents: 100_000_000,
    minMonths: 24,
    maxMonths: 120,
    graceMonths: 6,
    scoreBonus: 18,
    baseRateBp: 500,
    maxAgeMonths: null,
  },
};

export const LOAN_PURPOSES: Record<LoanPurpose, string> = {
  INVESTITION: 'Investition (Ausstattung, Maschinen, Umbau)',
  BETRIEBSMITTEL: 'Betriebsmittel (laufende Kosten, Gehälter)',
  WARENLAGER: 'Warenlager / Vorfinanzierung von Aufträgen',
  UMSCHULDUNG: 'Umschuldung (Kontoüberziehung ablösen)',
};

export const GUARANTEE_ONE_TIME_BP = 150;
export const GUARANTEE_ANNUAL_BP = 100;
/** Vorfälligkeitsentschädigung bei Sondertilgung */
export const PREPAYMENT_FEE_BP = 100;
/** Bearbeitungszeit der Bank bis zum Gesprächstermin / bis zur Kreditentscheidung */
export const LOAN_REVIEW_DAYS = { interview: 5, decision: 4, kfwExtra: 7, guaranteeExtra: 10, offerValid: 14 };

/** Annuität je Monat (Cent). */
export function annuityCents(principal: number, rateBp: number, months: number): number {
  if (months <= 0) return principal;
  const r = rateBp / 10000 / 12;
  if (r === 0) return Math.ceil(principal / months);
  return Math.ceil((principal * r) / (1 - Math.pow(1 + r, -months)));
}

export interface ScheduleRow {
  month: number;
  interestCents: number;
  principalCents: number;
  feeCents: number;
  paymentCents: number;
  remainingCents: number;
}

/** Tilgungsplan: tilgungsfreie Anlaufmonate, dann Annuität. Gebühr = Bürgschaftsprovision auf den Restbetrag. */
export function loanSchedule(principal: number, rateBp: number, termMonths: number, graceMonths: number, annualFeeBp = 0): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  let rest = principal;
  const amortMonths = Math.max(1, termMonths - graceMonths);
  const rate = annuityCents(principal, rateBp, amortMonths);
  for (let m = 1; m <= termMonths && rest > 0; m++) {
    const interest = Math.round((rest * rateBp) / 10000 / 12);
    const fee = Math.round((rest * annualFeeBp) / 10000 / 12);
    let principalPart = m <= graceMonths ? 0 : Math.min(rest, rate - interest);
    if (m === termMonths) principalPart = rest;
    rest -= principalPart;
    rows.push({ month: m, interestCents: interest, principalCents: principalPart, feeCents: fee, paymentCents: interest + principalPart + fee, remainingCents: rest });
  }
  return rows;
}

// ---------------- Kreditgespräch ----------------
export interface LoanInterviewQuestion {
  key: 'umsatz' | 'verwendung' | 'krise';
  question: string;
  options: { key: string; text: string }[];
}

export const LOAN_INTERVIEW: LoanInterviewQuestion[] = [
  {
    key: 'umsatz',
    question: 'Wie hat sich Ihr Umsatz in den letzten drei Monaten entwickelt?',
    options: [
      { key: 'exakt', text: 'Ich nenne die Zahlen aus meiner BWA – genau so, wie sie sind.' },
      { key: 'geschoent', text: 'Ich runde großzügig auf, das wirkt überzeugender.' },
      { key: 'unklar', text: 'So genau habe ich das gerade nicht im Kopf.' },
    ],
  },
  {
    key: 'verwendung',
    question: 'Wofür genau setzen Sie das Geld ein?',
    options: [
      { key: 'plan', text: 'Ich lege einen Investitions- und Liquiditätsplan mit Angeboten vor.' },
      { key: 'loecher', text: 'Damit stopfen wir erst einmal die Löcher auf dem Konto.' },
      { key: 'spaeter', text: 'Für Wachstum – die Details klären wir später.' },
    ],
  },
  {
    key: 'krise',
    question: 'Was tun Sie, wenn Ihr Umsatz für ein halbes Jahr um 30 % einbricht?',
    options: [
      { key: 'szenario', text: 'Ich habe einen Plan: Kosten senken, Reserve, Raten weiter bedienen.' },
      { key: 'privat', text: 'Dann schieße ich privat Geld nach.' },
      { key: 'nie', text: 'Das wird nicht passieren, die Nachfrage ist sicher.' },
    ],
  },
];

export interface CreditInputs {
  kind: LoanKind;
  purpose: LoanPurpose;
  amountCents: number;
  termMonths: number;
  legalForm: string;
  monthsOperating: number;
  /** Durchschnitt der letzten bis zu 3 abgeschlossenen Monate */
  avgRevenueCents: number;
  avgProfitCents: number;
  /** Laut Businessplan erwarteter Monatsgewinn */
  planProfitCents: number;
  businessBalanceCents: number;
  shareCapitalCents: number;
  privateBalanceCents: number;
  overdueCount: number;
  otherLoanPaymentCents: number;
  schufaNegative: boolean;
  collateralCents: number;
  personalGuarantee: boolean;
  /** Antworten im Kreditgespräch, null = Gespräch noch nicht geführt */
  answers: Record<string, string> | null;
}

export interface CreditAssessment {
  score: number;
  rating: string;
  rateBp: number;
  monthlyPaymentCents: number;
  dscr: number;
  decision: 'APPROVE' | 'REDUCE' | 'REJECT';
  offerCents: number;
  reasons: { text: string; points: number }[];
}

export function interviewPoints(answers: Record<string, string> | null, privateBalanceCents: number, monthlyPaymentCents: number): { text: string; points: number }[] {
  if (!answers) return [];
  const out: { text: string; points: number }[] = [];
  const a = (k: string) => answers[k];
  if (a('umsatz') === 'exakt') out.push({ text: 'Zahlen im Gespräch stimmen mit der BWA überein', points: 6 });
  if (a('umsatz') === 'geschoent') out.push({ text: 'Angaben im Gespräch weichen von der BWA ab – Vertrauensverlust', points: -14 });
  if (a('umsatz') === 'unklar') out.push({ text: 'Gründer kennt die eigenen Zahlen nicht', points: -6 });
  if (a('verwendung') === 'plan') out.push({ text: 'Klarer Investitions- und Liquiditätsplan', points: 8 });
  if (a('verwendung') === 'loecher') out.push({ text: 'Kredit soll Liquiditätslöcher stopfen', points: -10 });
  if (a('verwendung') === 'spaeter') out.push({ text: 'Mittelverwendung unklar', points: -4 });
  if (a('krise') === 'szenario') out.push({ text: 'Krisenszenario durchdacht', points: 6 });
  if (a('krise') === 'privat') out.push(privateBalanceCents >= monthlyPaymentCents * 6 ? { text: 'Private Reserve kann Raten überbrücken', points: 3 } : { text: 'Private Reserve reicht für Nachschüsse nicht aus', points: -4 });
  if (a('krise') === 'nie') out.push({ text: 'Risiken werden nicht gesehen', points: -8 });
  return out;
}

/** Bonitätsprüfung der Bank (vereinfachtes Rating). */
export function assessCredit(i: CreditInputs): CreditAssessment {
  const k = LOAN_KINDS[i.kind];
  const reasons: { text: string; points: number }[] = [];
  const push = (text: string, points: number) => points !== 0 && reasons.push({ text, points });
  let score = 50;

  // Unternehmensalter
  if (i.monthsOperating < 3) push('Unternehmen erst in der Gründungsphase – kaum Zahlen', -8);
  else if (i.monthsOperating < 12) push(`${i.monthsOperating} Monate am Markt`, 0);
  else if (i.monthsOperating < 36) push(`${i.monthsOperating} Monate am Markt`, 5);
  else push(`${Math.floor(i.monthsOperating / 12)} Jahre am Markt`, 10);

  // Kapitaldienstfähigkeit
  const graceRate = loanSchedule(i.amountCents, k.baseRateBp + 300, i.termMonths, k.graceMonths, i.kind === 'BUERGSCHAFT' ? GUARANTEE_ANNUAL_BP : 0);
  const maxPayment = Math.max(1, ...graceRate.map((r) => r.paymentCents)) + i.otherLoanPaymentCents;
  const profitBasis = i.monthsOperating >= 3 ? i.avgProfitCents : Math.round(i.planProfitCents * 0.5);
  const dscr = profitBasis / maxPayment;
  if (dscr >= 2) push(`Kapitaldienst sehr gut gedeckt (${dscr.toFixed(1)}-fach)`, 14);
  else if (dscr >= 1.3) push(`Kapitaldienst gedeckt (${dscr.toFixed(1)}-fach)`, 8);
  else if (dscr >= 1) push(`Kapitaldienst knapp gedeckt (${dscr.toFixed(1)}-fach)`, 0);
  else if (dscr >= 0.5) push(`Gewinn deckt die Rate nicht (${dscr.toFixed(1)}-fach)`, -12);
  else push('Kein Überschuss für Zins und Tilgung erkennbar', -22);
  if (i.monthsOperating < 3 && i.planProfitCents > 0) push('Bewertung nach Businessplan (mit 50 % Sicherheitsabschlag)', 0);

  // Umsatz relativ zur Kreditsumme
  const yearRevenue = i.avgRevenueCents * 12;
  if (i.monthsOperating >= 3) {
    if (yearRevenue > 0 && i.amountCents <= yearRevenue * 0.3) push('Kreditsumme im Verhältnis zum Umsatz moderat', 5);
    else if (yearRevenue === 0 || i.amountCents > yearRevenue) push('Kreditsumme übersteigt den Jahresumsatz', -10);
  }

  // Eigenkapital & Liquidität
  const equity = i.businessBalanceCents + i.shareCapitalCents;
  if (equity >= i.amountCents * 0.3) push('Eigenmittel von mind. 30 % der Kreditsumme', 8);
  else if (equity >= i.amountCents * 0.1) push('Eigenmittel von mind. 10 % der Kreditsumme', 2);
  else push('Kaum Eigenmittel', -6);
  if (i.businessBalanceCents < 0) push('Geschäftskonto überzogen', -8);
  if (i.overdueCount > 0) push(`${i.overdueCount} überfällige Zahlung(en) bei Behörden oder Lieferanten`, -Math.min(20, 6 * i.overdueCount));
  if (i.schufaNegative) push('Negativer SCHUFA-Eintrag (früherer Kreditausfall)', -25);

  // Sicherheiten
  const cover = (i.collateralCents + (i.kind === 'BUERGSCHAFT' ? i.amountCents * 0.8 : 0)) / Math.max(1, i.amountCents);
  if (cover >= 0.8) push('Kredit weitgehend besichert', 12);
  else if (cover >= 0.4) push('Kredit teilweise besichert', 6);
  else if (cover > 0) push('Geringe Sicherheiten', 2);
  else push('Keine Sicherheiten', -4);
  if (i.personalGuarantee && (i.legalForm === 'UG' || i.legalForm === 'GMBH')) push('Persönliche Bürgschaft des Gesellschafters', 5);
  if (i.kind !== 'BANK') push(i.kind === 'KFW' ? '80 % Haftungsfreistellung durch die KfW' : '80 % Ausfallbürgschaft der Bürgschaftsbank', k.scoreBonus - (i.kind === 'BUERGSCHAFT' ? 12 : 0));
  if (i.purpose === 'UMSCHULDUNG') push('Umschuldung einer Überziehung', -4);
  if (i.purpose === 'INVESTITION') push('Investitionsfinanzierung', 3);

  // Gespräch
  const prelimPayment = annuityCents(i.amountCents, k.baseRateBp, Math.max(1, i.termMonths - k.graceMonths));
  for (const r of interviewPoints(i.answers, i.privateBalanceCents, prelimPayment)) push(r.text, r.points);

  score = Math.max(0, Math.min(100, score + reasons.reduce((s, r) => s + r.points, 0)));
  const rating = score >= 80 ? 'A (sehr gut)' : score >= 65 ? 'B (gut)' : score >= 52 ? 'C (befriedigend)' : score >= 40 ? 'D (ausreichend)' : 'E (mangelhaft)';
  const rateBp = Math.round(k.baseRateBp + Math.max(0, 80 - score) * 9);
  const decision: CreditAssessment['decision'] = score >= 52 ? 'APPROVE' : score >= 40 ? 'REDUCE' : 'REJECT';
  const offerCents = decision === 'APPROVE' ? i.amountCents : decision === 'REDUCE' ? Math.max(k.minCents, Math.floor((i.amountCents * 0.5) / 10_000) * 10_000) : 0;
  const sched = loanSchedule(offerCents || i.amountCents, rateBp, i.termMonths, k.graceMonths, i.kind === 'BUERGSCHAFT' ? GUARANTEE_ANNUAL_BP : 0);
  const monthly = sched.length > k.graceMonths ? sched[k.graceMonths].paymentCents : sched[0]?.paymentCents ?? 0;
  return { score, rating, rateBp, monthlyPaymentCents: monthly, dscr: Math.round(dscr * 100) / 100, decision, offerCents, reasons };
}

// ---------------- Fördermittel ----------------
export type GrantProgram = 'GRUENDUNGSZUSCHUSS' | 'DIGITALBONUS' | 'BERATUNG';

export const GRANT_PROGRAMS: Record<GrantProgram, { label: string; giver: string; summary: string; rules: string[] }> = {
  GRUENDUNGSZUSCHUSS: {
    label: 'Gründungszuschuss',
    giver: 'Agentur für Arbeit',
    summary: '6 Monate 1.300 € Lebensunterhalt plus 300 € Sozialversicherungspauschale aufs Privatkonto. Ermessensleistung, steuerfrei.',
    rules: [
      'Antrag innerhalb von 90 Tagen nach Geschäftsaufnahme',
      'Fachkundige Stellungnahme der IHK zur Tragfähigkeit (Businessplan) erforderlich',
      'Hauptberufliche Selbstständigkeit; wird der Betrieb während der Förderung eingestellt, wird zurückgefordert',
    ],
  },
  DIGITALBONUS: {
    label: 'Digitalbonus des Landes',
    giver: 'Landesförderinstitut',
    summary: '50 % Zuschuss zu Digitalisierungsprojekten (Warenwirtschaft, Kasse, IT-Sicherheit), max. 10.000 €. Auszahlung nach Verwendungsnachweis.',
    rules: [
      'Antrag VOR Beginn der Maßnahme – vorzeitiger Maßnahmebeginn schließt die Förderung aus',
      'Umsetzung innerhalb von 90 Tagen nach Bewilligung',
      'Verwendungsnachweis spätestens 30 Tage nach Umsetzung, sonst erlischt der Anspruch',
      'Zweckbindung 12 Monate – bei Betriebsaufgabe Rückforderung mit 6 % Zinsen p. a.',
    ],
  },
  BERATUNG: {
    label: 'Förderung unternehmerischen Know-hows',
    giver: 'BAFA',
    summary: '50 % Zuschuss zu einer Unternehmensberatung (max. 3.500 € förderfähig). Die Beratung liefert konkrete Verbesserungsvorschläge.',
    rules: [
      'Informationsgespräch und Antrag vor Beginn der Beratung',
      'Beratung durch zugelassenen Berater innerhalb von 6 Monaten',
      'Verwendungsnachweis mit Beratungsbericht und Zahlungsnachweis',
    ],
  },
};

export const GRUENDUNGSZUSCHUSS = { monthlyCents: 130_000, socialCents: 30_000, months: 6, applyWithinDays: 90 };
export const DIGITAL_MEASURES: Record<string, { label: string; minCents: number; maxCents: number; effect: string; capacityBp: number; reputation: number }> = {
  WAWI: { label: 'Warenwirtschaft & Kassensystem', minCents: 400_000, maxCents: 2_000_000, effect: '+4 % Kapazität (weniger Verwaltungsaufwand)', capacityBp: 400, reputation: 0 },
  CRM: { label: 'Kundenmanagement (CRM) & Online-Terminbuchung', minCents: 300_000, maxCents: 1_500_000, effect: '+3 % Kapazität, +15 Ruf', capacityBp: 300, reputation: 15 },
  SECURITY: { label: 'IT-Sicherheit, Backup & Datenschutz', minCents: 250_000, maxCents: 1_200_000, effect: '+10 Ruf, besserer Schutz vor IT-Ausfällen', capacityBp: 0, reputation: 10 },
};
export const DIGITAL_RATE_BP = 5000;
export const DIGITAL_MAX_GRANT_CENTS = 1_000_000;
export const CONSULTING = { netCents: 320_000, maxEligibleCents: 350_000, rateBp: 5000 };

// ---------------- Insolvenz ----------------
/** Geduldete Überziehung, die die Bank noch hinnimmt, bevor sie als fällige Forderung zählt */
export const OVERDRAFT_TOLERANCE_CENTS = 500_000;
export const INSOLVENCY_FILING_DEADLINE_DAYS = 21;
export const INSOLVENCY = {
  preliminaryDays: 24,
  planDays: 30,
  voteDays: 14,
  baseCostCents: 300_000,
  costShareBp: 1000,
  creditorFilingAfterDays: 60,
};

/** Kosten des Insolvenzverfahrens (Gericht + Verwalter), vereinfacht nach InsVV. */
export function insolvencyCosts(massCents: number) {
  return INSOLVENCY.baseCostCents + Math.round((Math.max(0, massCents) * INSOLVENCY.costShareBp) / 10000);
}

export interface LiquidityStatus {
  liquidCents: number;
  dueCents: number;
  gapCents: number;
  /** Anteil der nicht deckbaren fälligen Verbindlichkeiten (BGH: ab 10 % in der Regel Zahlungsunfähigkeit) */
  gapShareBp: number;
  illiquid: boolean;
}

export function liquidityStatus(balanceCents: number, overdueCents: number): LiquidityStatus {
  const liquid = Math.max(0, balanceCents);
  const overdraftDue = Math.max(0, -balanceCents - OVERDRAFT_TOLERANCE_CENTS);
  const due = overdueCents + overdraftDue;
  const gap = Math.max(0, due - liquid);
  const share = due > 0 ? Math.round((gap / due) * 10000) : 0;
  return { liquidCents: liquid, dueCents: due, gapCents: gap, gapShareBp: share, illiquid: due >= 100_000 && share >= 1000 };
}
