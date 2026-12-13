/**
 * Personal: Rollen, Verträge, Lohnabrechnung, Bewerber und Wirkung auf das Geschäft.
 * Werte vereinfacht nach Stand 2025 (Beitragssätze, Minijob-Grenze, Lohnsteuer Klasse I).
 */
import { INDUSTRIES } from '../industries.js';
import { incomeTax, soliOnIncomeTax } from './tax.js';
import { seededRng } from './rng.js';

export type EmployeeRole = 'FACHKRAFT' | 'VERTRIEB' | 'MARKETING' | 'ENTWICKLUNG' | 'SERVICE' | 'VERWALTUNG';
export type ContractType = 'VOLLZEIT' | 'TEILZEIT' | 'MINIJOB';
export type HiringChannel = 'ARBEITSAGENTUR' | 'JOBPORTAL' | 'HEADHUNTER';

export interface RoleDefinition {
  id: EmployeeRole;
  label: string;
  short: string;
  effect: string;
  /** Marktgehalt Vollzeit brutto/Monat bei Lohnindex 100; FACHKRAFT nutzt den Branchenlohn */
  baseSalaryCents: number;
}

export const ROLES: Record<EmployeeRole, RoleDefinition> = {
  FACHKRAFT: { id: 'FACHKRAFT', label: 'Fachkraft', short: 'Leistung', effect: 'Erhöht die Kapazität (mehr Verkäufe und Aufträge je Tag).', baseSalaryCents: 0 },
  VERTRIEB: { id: 'VERTRIEB', label: 'Vertrieb / Key Account', short: 'Vertrieb', effect: 'Mehr Kundenanfragen und höhere Budgets bei Großaufträgen.', baseSalaryCents: 410_000 },
  MARKETING: { id: 'MARKETING', label: 'Marketing & Social Media', short: 'Marketing', effect: 'Steigert die Bekanntheit wie zusätzliches Werbebudget.', baseSalaryCents: 360_000 },
  ENTWICKLUNG: { id: 'ENTWICKLUNG', label: 'Web- & Softwareentwicklung', short: 'Web', effect: 'Verbessert Website und Onlineshop (Qualität, Ladezeit, Conversion).', baseSalaryCents: 460_000 },
  SERVICE: { id: 'SERVICE', label: 'Kundenservice', short: 'Service', effect: 'Stärkt den Ruf und dämpft Ärger über Wartezeiten und Retouren.', baseSalaryCents: 285_000 },
  VERWALTUNG: { id: 'VERWALTUNG', label: 'Büro & Buchhaltung', short: 'Büro', effect: 'Entlastet das Team: ohne Verwaltung sinkt ab 5 Mitarbeitern die Produktivität.', baseSalaryCents: 310_000 },
};

export const CONTRACTS: Record<ContractType, { label: string; fte: number; hours: number }> = {
  VOLLZEIT: { label: 'Vollzeit (40 Std.)', fte: 1, hours: 40 },
  TEILZEIT: { label: 'Teilzeit (20 Std.)', fte: 0.5, hours: 20 },
  MINIJOB: { label: 'Minijob (bis 556 €)', fte: 0.25, hours: 10 },
};

export const MINIJOB_LIMIT_CENTS = 55_600;
export const MIN_WAGE_HOUR_CENTS = 1_282;

export const CHANNELS: Record<HiringChannel, { label: string; costNetCents: number; feeOnHireBp: number; perDay: number; skill: [number, number]; text: string }> = {
  ARBEITSAGENTUR: { label: 'Jobbörse der Arbeitsagentur', costNetCents: 0, feeOnHireBp: 0, perDay: 0.35, skill: [20, 75], text: 'Kostenlos, viele Bewerbungen, gemischte Qualität.' },
  JOBPORTAL: { label: 'Jobportal (30 Tage)', costNetCents: 49_500, feeOnHireBp: 0, perDay: 0.7, skill: [35, 85], text: '495 € netto, schnelle und solide Bewerbungen.' },
  HEADHUNTER: { label: 'Personalberatung', costNetCents: 0, feeOnHireBp: 2000, perDay: 0.25, skill: [60, 97], text: 'Honorar 20 % des Jahresgehalts bei Einstellung, wenige, aber starke Kandidaten.' },
};

/** Marktgehalt (Vollzeit, brutto/Monat) in einer Stadt. */
export function marketSalaryCents(role: EmployeeRole, industryId: string, wageIndex = 100) {
  const base = role === 'FACHKRAFT' ? (INDUSTRIES.find((i) => i.id === industryId)?.avgMonthlyWageCents ?? 330_000) : ROLES[role].baseSalaryCents;
  return Math.round((base * wageIndex) / 100 / 1000) * 1000;
}

/** Monatsgehalt eines Vertrags (Teilzeit anteilig, Minijob gedeckelt). */
export function contractSalaryCents(fullTimeCents: number, contract: ContractType) {
  if (contract === 'MINIJOB') return Math.min(MINIJOB_LIMIT_CENTS, Math.round(fullTimeCents * CONTRACTS.MINIJOB.fte));
  return Math.round(fullTimeCents * CONTRACTS[contract].fte);
}

// ---------------------------------------------------------------------------
// Lohnabrechnung
// ---------------------------------------------------------------------------

/** Beitragssätze 2025 (Arbeitnehmer kinderlos, durchschnittlicher Zusatzbeitrag 2,5 %). */
export const SOCIAL_RATES = {
  rv: 0.093, // Rentenversicherung je Seite
  kv: 0.073 + 0.0125, // Krankenversicherung + halber Zusatzbeitrag je Seite
  av: 0.013, // Arbeitslosenversicherung je Seite
  pvEmployer: 0.018,
  pvEmployee: 0.024, // inkl. Kinderlosenzuschlag
  umlagen: 0.0215, // U1, U2, Insolvenzgeldumlage (nur Arbeitgeber)
  bg: 0.012, // Berufsgenossenschaft (Unfallversicherung, nur Arbeitgeber)
  minijobEmployer: 0.13 + 0.15 + 0.02 + 0.0145 + 0.012, // KV, RV, Pauschsteuer, Umlagen, BG
  bbgKvMonthCents: 551_250,
  bbgRvMonthCents: 805_000,
};

export interface Payslip {
  grossCents: number;
  employeeSocialCents: number;
  wageTaxCents: number;
  netCents: number;
  employerSocialCents: number;
  /** Gesamtkosten Arbeitgeber */
  totalCostCents: number;
  /** An Krankenkasse/Minijob-Zentrale: AN- und AG-Anteile ohne BG */
  socialToFundCents: number;
  bgCents: number;
}

/** Monatliche Lohnabrechnung (Steuerklasse I, ohne Kirchensteuer). */
export function payslip(grossCents: number, contract: ContractType): Payslip {
  const g = Math.max(0, Math.round(grossCents));
  if (contract === 'MINIJOB') {
    const employer = Math.round(g * SOCIAL_RATES.minijobEmployer);
    const bg = Math.round(g * SOCIAL_RATES.bg);
    return { grossCents: g, employeeSocialCents: 0, wageTaxCents: 0, netCents: g, employerSocialCents: employer, totalCostCents: g + employer, socialToFundCents: employer - bg, bgCents: bg };
  }
  const kvBase = Math.min(g, SOCIAL_RATES.bbgKvMonthCents);
  const rvBase = Math.min(g, SOCIAL_RATES.bbgRvMonthCents);
  const rv = Math.round(rvBase * SOCIAL_RATES.rv);
  const av = Math.round(rvBase * SOCIAL_RATES.av);
  const kv = Math.round(kvBase * SOCIAL_RATES.kv);
  const pvAn = Math.round(kvBase * SOCIAL_RATES.pvEmployee);
  const pvAg = Math.round(kvBase * SOCIAL_RATES.pvEmployer);
  const employeeSocial = rv + av + kv + pvAn;
  const umlagen = Math.round(g * SOCIAL_RATES.umlagen);
  const bg = Math.round(g * SOCIAL_RATES.bg);
  const employerSocial = rv + av + kv + pvAg + umlagen + bg;
  // Lohnsteuer: Jahreshochrechnung mit Vorsorgepauschale (vereinfacht) und Arbeitnehmerpauschbetrag
  const annual = g * 12;
  const vorsorge = (rv + kv + pvAn + av) * 12;
  const zvE = Math.max(0, annual - vorsorge - 123_000 - 3_600);
  const est = incomeTax(zvE);
  const wageTax = Math.round((est + soliOnIncomeTax(est)) / 12);
  const net = g - employeeSocial - wageTax;
  return { grossCents: g, employeeSocialCents: employeeSocial, wageTaxCents: wageTax, netCents: net, employerSocialCents: employerSocial, totalCostCents: g + employerSocial, socialToFundCents: employeeSocial + employerSocial - bg, bgCents: bg };
}

// ---------------------------------------------------------------------------
// Bewerber
// ---------------------------------------------------------------------------

const FIRST = ['Anna', 'Lukas', 'Mia', 'Jonas', 'Lea', 'Felix', 'Sophie', 'Paul', 'Emilia', 'Leon', 'Hannah', 'Elias', 'Lina', 'Noah', 'Marie', 'Ben', 'Clara', 'Tim', 'Laura', 'David', 'Sarah', 'Can', 'Aylin', 'Mateo', 'Zofia', 'Ivan', 'Fatma', 'Ole', 'Greta', 'Yusuf'];
const LAST = ['Schmidt', 'Neumann', 'Krüger', 'Wolf', 'Braun', 'Zimmermann', 'Hartmann', 'Lange', 'Werner', 'Krause', 'Meier', 'Lehmann', 'Köhler', 'Yılmaz', 'Nowak', 'Kaya', 'Peters', 'Fuchs', 'Scholz', 'Möller', 'Weber', 'Roth', 'Jung', 'Haas', 'Simon'];
const DEGREES: Record<EmployeeRole, string[]> = {
  FACHKRAFT: ['abgeschlossene Ausbildung', 'Meisterbrief', 'Quereinsteiger', 'Techniker', 'Bachelor (FH)'],
  VERTRIEB: ['Kaufmann/-frau im Groß- und Außenhandel', 'Bachelor BWL', 'Vertriebsassistenz', 'Quereinsteiger aus dem Einzelhandel'],
  MARKETING: ['Bachelor Medienmanagement', 'Kaufmann/-frau für Marketingkommunikation', 'Master Marketing', 'Social-Media-Weiterbildung'],
  ENTWICKLUNG: ['Fachinformatiker/-in Anwendungsentwicklung', 'Bachelor Informatik', 'Bootcamp Webentwicklung', 'Master Informatik'],
  SERVICE: ['Kaufmann/-frau für Dialogmarketing', 'Hotelfach', 'Quereinsteiger', 'Einzelhandelskaufmann/-frau'],
  VERWALTUNG: ['Kaufmann/-frau für Büromanagement', 'Steuerfachangestellte/-r', 'Bilanzbuchhalter/-in', 'Bachelor BWL'],
};
const TRAITS = [
  { key: 'zuverlaessig', text: 'sehr zuverlässig, kaum Fehlzeiten', sick: 0.5, morale: 5 },
  { key: 'ehrgeizig', text: 'ehrgeizig, will sich schnell entwickeln', sick: 1, morale: -5 },
  { key: 'teamplayer', text: 'Teamplayer, hebt die Stimmung', sick: 1, morale: 10 },
  { key: 'wechselwillig', text: 'wechselt häufig den Arbeitgeber', sick: 1, morale: -12 },
  { key: 'gesundheit', text: 'öfter krank gewesen', sick: 2, morale: 0 },
  { key: 'erfahren', text: 'ruhig und erfahren', sick: 1, morale: 3 },
] as const;
export type TraitKey = (typeof TRAITS)[number]['key'];
export const traitInfo = (k: string) => TRAITS.find((t) => t.key === k) ?? TRAITS[0];

export interface GeneratedApplicant {
  name: string;
  age: number;
  degree: string;
  experienceYears: number;
  skill: number;
  trait: TraitKey;
  salaryWishCents: number;
  noticeDays: number;
  patienceDays: number;
  /** Schätzung aus den Unterlagen (ungenau) */
  cvLow: number;
  cvHigh: number;
}

/** Erwartete Bewerbungen je Tag. */
export function applicantRate(channel: HiringChannel, offerCents: number, marketCents: number, reputation: number, population: number) {
  const pay = Math.pow(Math.max(0.4, offerCents / Math.max(1, marketCents)), 2.2);
  const rep = 0.6 + Math.min(1000, Math.max(0, reputation)) / 1000;
  const city = Math.min(1.6, Math.max(0.6, Math.pow(population / 500_000, 0.25)));
  return CHANNELS[channel].perDay * pay * rep * city;
}

export function maybeApplicant(seed: string, gameDay: number, channel: HiringChannel, role: EmployeeRole, offerCents: number, marketCents: number, rate: number): GeneratedApplicant | null {
  const rng = seededRng('applicant', seed, gameDay);
  if (rng() >= Math.min(0.95, rate)) return null;
  const [lo, hi] = CHANNELS[channel].skill;
  // Besseres Gehalt zieht bessere Leute an
  const payShift = Math.max(-12, Math.min(12, (offerCents / Math.max(1, marketCents) - 1) * 40));
  const skill = Math.round(Math.max(5, Math.min(99, lo + (hi - lo) * Math.pow(rng(), 0.9) + payShift * rng())));
  const experienceYears = Math.max(0, Math.round((skill / 100) * 14 * (0.5 + rng())));
  const age = Math.min(63, 19 + experienceYears + Math.round(rng() * 10));
  const trait = TRAITS[Math.floor(rng() * TRAITS.length)].key;
  const wish = marketCents * (0.82 + (skill / 100) * 0.45) * (0.92 + rng() * 0.16);
  const spread = 18 + Math.round(rng() * 14);
  const noticeOptions = [0, 14, 28, 30, 60, 90];
  return {
    name: `${FIRST[Math.floor(rng() * FIRST.length)]} ${LAST[Math.floor(rng() * LAST.length)]}`,
    age,
    degree: DEGREES[role][Math.floor(rng() * DEGREES[role].length)],
    experienceYears,
    skill,
    trait,
    salaryWishCents: Math.round(wish / 5000) * 5000,
    noticeDays: noticeOptions[Math.floor(rng() * (skill > 60 ? noticeOptions.length : 4))],
    patienceDays: 6 + Math.floor(rng() * 12),
    cvLow: Math.max(0, skill - spread + Math.round((rng() - 0.5) * 10)),
    cvHigh: Math.min(100, skill + spread + Math.round((rng() - 0.5) * 10)),
  };
}

export type InterviewQuestion = 'FACH' | 'MOTIVATION' | 'GEHALT' | 'TEAM';
export const INTERVIEW_QUESTIONS: Record<InterviewQuestion, string> = {
  FACH: 'Fachliche Aufgabe stellen',
  MOTIVATION: 'Nach Motivation und Wechselgrund fragen',
  GEHALT: 'Gehaltsvorstellung klären',
  TEAM: 'Probetag im Team vereinbaren',
};

/** Ergebnis eines Vorstellungsgesprächs: engere Einschätzung, Hinweise auf Charakter und Gehalt. */
export function interviewInsight(a: { skill: number; trait: string; salaryWishCents: number }, questions: InterviewQuestion[], seed: string) {
  const rng = seededRng('interview', seed);
  const spread = questions.includes('FACH') ? (questions.includes('TEAM') ? 4 : 7) : questions.includes('TEAM') ? 10 : 15;
  const center = a.skill + Math.round((rng() - 0.5) * spread);
  const notes: string[] = [];
  const t = traitInfo(a.trait);
  if (questions.includes('MOTIVATION') || questions.includes('TEAM')) notes.push(`Eindruck: ${t.text}.`);
  else notes.push('Persönlichkeit schwer einzuschätzen.');
  if (questions.includes('FACH')) notes.push(a.skill >= 75 ? 'Löst die Fachaufgabe souverän und strukturiert.' : a.skill >= 50 ? 'Solide Lösung mit kleinen Lücken.' : 'Tut sich mit der Fachaufgabe schwer.');
  if (questions.includes('GEHALT')) notes.push(`Nennt als Gehaltswunsch rund ${Math.round(a.salaryWishCents / 100).toLocaleString('de-DE')} € brutto (Vollzeit).`);
  if (questions.includes('TEAM')) notes.push(a.skill >= 60 ? 'Das Team war vom Probetag angetan.' : 'Beim Probetag gab es Abstimmungsprobleme.');
  return { low: Math.max(0, center - spread), high: Math.min(100, center + spread), notes, revealWish: questions.includes('GEHALT') };
}

/** Reaktion auf ein Vertragsangebot. */
export function respondToJobOffer(a: { salaryWishCents: number; trait: string }, offerFullTimeCents: number, round: number, seed: string): { result: 'ACCEPT' | 'COUNTER' | 'DECLINE'; counterCents?: number; text: string } {
  const rng = seededRng('joboffer', seed, round);
  const ratio = offerFullTimeCents / Math.max(1, a.salaryWishCents);
  if (ratio >= 0.98 || (ratio >= 0.94 && rng() < 0.5)) return { result: 'ACCEPT', text: 'Sehr gerne – ich freue mich auf den Start!' };
  if (round === 0 && ratio >= 0.85) {
    const counter = Math.round((a.salaryWishCents * (0.97 + rng() * 0.05)) / 5000) * 5000;
    return { result: 'COUNTER', counterCents: counter, text: `Das Angebot ist interessant, aber ich hatte mit etwa ${Math.round(counter / 100).toLocaleString('de-DE')} € brutto gerechnet. Können Sie da mitgehen?` };
  }
  return { result: 'DECLINE', text: ratio < 0.85 ? 'Das liegt leider deutlich unter meiner Vorstellung. Ich habe ein anderes Angebot angenommen.' : 'Danke, ich habe mich für ein anderes Angebot entschieden.' };
}

// ---------------------------------------------------------------------------
// Wirkung des Teams auf das Geschäft
// ---------------------------------------------------------------------------

export interface TeamMember {
  role: EmployeeRole;
  contract: ContractType;
  skill: number;
  morale: number;
  /** krank, im Urlaub, gekündigt mit Freistellung */
  absent: boolean;
}

export interface TeamEffects {
  /** Faktor auf die Kapazität (Gründer = 1) */
  capacityFactor: number;
  /** zusätzliches „Werbebudget“ in Cent/Monat */
  marketingEquivalentCents: number;
  /** Faktor auf die Wahrscheinlichkeit neuer Kundenanfragen */
  requestFactor: number;
  /** Aufschlag auf Kundenbudgets in Basispunkten */
  dealBudgetBp: number;
  /** Rufpunkte pro Tag (Service) */
  serviceRepPerDay: number;
  /** Qualitätspunkte für Website/Shop */
  webQuality: number;
  headcount: number;
  workplacesNeeded: number;
  productivity: number;
}

const skillFactor = (s: number) => 0.55 + (Math.max(0, Math.min(100, s)) / 100) * 0.7;
const moraleFactor = (m: number) => 0.75 + (Math.max(0, Math.min(100, m)) / 100) * 0.35;

export function teamEffects(team: TeamMember[], workplaces: number): TeamEffects {
  const active = team.filter((t) => !t.absent);
  const headcount = team.length;
  const admins = active.filter((t) => t.role === 'VERWALTUNG').reduce((a, t) => a + CONTRACTS[t.contract].fte, 0);
  const others = team.filter((t) => t.role !== 'VERWALTUNG').length;
  // Ab 5 Mitarbeitern braucht es Verwaltung (je Vollzeitkraft ca. 8 Personen)
  let productivity = 1;
  if (others > 4) productivity -= Math.min(0.2, Math.max(0, (others - 4 - admins * 8) * 0.03));
  // Platzmangel: Gründer + Team brauchen Arbeitsplätze
  const needed = headcount + 1;
  if (needed > workplaces) productivity *= Math.max(0.5, 1 - (needed - workplaces) * 0.12);
  const w = (t: TeamMember) => CONTRACTS[t.contract].fte * skillFactor(t.skill) * moraleFactor(t.morale) * productivity;
  const sum = (role: EmployeeRole) => active.filter((t) => t.role === role).reduce((a, t) => a + w(t), 0);
  const fach = sum('FACHKRAFT');
  return {
    capacityFactor: 1 + fach * 0.85,
    marketingEquivalentCents: Math.round(sum('MARKETING') * 300_000),
    requestFactor: 1 + Math.min(1.5, sum('VERTRIEB') * 0.45),
    dealBudgetBp: Math.round(Math.min(800, sum('VERTRIEB') * 300)),
    serviceRepPerDay: sum('SERVICE') * 0.45,
    webQuality: Math.min(30, sum('ENTWICKLUNG') * 14),
    headcount,
    workplacesNeeded: needed,
    productivity,
  };
}

/** Monatliche Stimmungsänderung eines Mitarbeiters. */
export function moraleDrift(salaryCents: number, marketCents: number, contract: ContractType, utilization: number, trait: string) {
  const full = contract === 'MINIJOB' ? salaryCents / CONTRACTS.MINIJOB.fte : salaryCents / CONTRACTS[contract].fte;
  const pay = (full / Math.max(1, marketCents) - 1) * 40; // +10 % Gehalt -> +4
  const load = utilization > 0.95 ? -6 : utilization > 0.8 ? -2 : utilization < 0.3 ? -2 : 2;
  const t = traitInfo(trait).morale / 5;
  return Math.round(Math.max(-15, Math.min(10, pay + load + t)));
}

/** Kündigungsfrist in Tagen: Probezeit 14 Tage, sonst 4 Wochen (§ 622 BGB, vereinfacht). */
export function noticePeriodDays(inProbation: boolean, yearsEmployed: number) {
  if (inProbation) return 14;
  if (yearsEmployed >= 5) return 60;
  if (yearsEmployed >= 2) return 30;
  return 28;
}
