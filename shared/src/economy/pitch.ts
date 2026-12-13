/**
 * TV-Pitch-Show „Kapitalrunde“ (eigenes, fiktives Format auf dem fiktiven Sender Kanal 8).
 *
 * Ablauf: Bewerbung → Casting → Drehtag (Fragen der Investoren, Angebote, ein Gegenangebot
 * je Investor) → Due Diligence → Notartermin/Kapitalerhöhung. Unabhängig vom Deal bringt die
 * Ausstrahlung einen zeitlich begrenzten Nachfrageschub („TV-Effekt“).
 * Alle Personen sind frei erfunden. Funktionen sind rein und deterministisch.
 */
import { INDUSTRIES } from '../industries.js';
import { seededRng } from './rng.js';

export const SHOW_NAME = 'Kapitalrunde';
export const SHOW_CHANNEL = 'Kanal 8';
export const SHOW_PRODUCER = 'Lichtblick TV-Produktion GmbH';

export type Category = (typeof INDUSTRIES)[number]['category'];

export interface InvestorDef {
  key: string;
  name: string;
  title: string;
  bio: string;
  focus: Category[];
  /** Gewichtung: harte Zahlen, Vision, Marke/Ruf (0–1) */
  numbers: number;
  vision: number;
  brand: number;
  /** Wahrscheinlichkeit, eine Übertreibung sofort zu durchschauen */
  detectLies: number;
  /** Bewertungsfreude (1 = fair, < 1 = hart) */
  valuationFactor: number;
  minTicketCents: number;
  maxTicketCents: number;
  /** Bonus nach Abschluss: dauerhafter Nachfrageeffekt (Basispunkte) und Ruf */
  perkDemandBp: number;
  perkReputation: number;
  perkText: string;
  /** Verlangt typischerweise das x- bis y-fache des angebotenen Anteils */
  greed: [number, number];
  /** Angebotssatz; {amount}, {stake} werden ersetzt */
  offerLine: string;
}

export const INVESTORS: InvestorDef[] = [
  {
    key: 'voss',
    name: 'Dr. Helene Voss',
    title: 'Industrieunternehmerin',
    bio: 'Hat einen Zulieferbetrieb zum Weltmarktführer gemacht. Liest jede Bilanz bis zur letzten Zeile.',
    focus: ['PRODUKTION', 'ENERGIE', 'TECH'],
    numbers: 0.9,
    vision: 0.2,
    brand: 0.3,
    detectLies: 0.55,
    valuationFactor: 0.85,
    minTicketCents: 5_000_000,
    maxTicketCents: 60_000_000,
    perkDemandBp: 800,
    perkReputation: 40,
    perkText: 'Zugang zu ihrem Netzwerk aus Industriekunden',
    greed: [1.4, 2.0],
    offerLine: 'Die Zahlen sind ordentlich, Ihre Bewertung ist Wunschdenken. Ich biete {amount} für {stake}.',
  },
  {
    key: 'albrecht',
    name: 'Marco Albrecht',
    title: 'Handelsprofi',
    bio: 'Bringt Produkte in tausende Filialen. Entscheidet aus dem Bauch – und meistens richtig.',
    focus: ['HANDEL', 'LEBENSMITTEL', 'KREATIV'],
    numbers: 0.5,
    vision: 0.4,
    brand: 0.7,
    detectLies: 0.25,
    valuationFactor: 0.95,
    minTicketCents: 3_000_000,
    maxTicketCents: 40_000_000,
    perkDemandBp: 2000,
    perkReputation: 20,
    perkText: 'Listung bei Handelspartnern: dauerhaft mehr Nachfrage',
    greed: [1.3, 1.9],
    offerLine: 'Ich seh das schon in den Regalen! {amount} für {stake} – und ich mach euch groß.',
  },
  {
    key: 'okafor',
    name: 'Sina Okafor',
    title: 'Tech-Investorin',
    bio: 'Hat zwei Software-Firmen verkauft. Sucht Geschäftsmodelle, die skalieren.',
    focus: ['TECH', 'DIENSTLEISTUNG', 'MOBILITAET'],
    numbers: 0.6,
    vision: 0.9,
    brand: 0.3,
    detectLies: 0.4,
    valuationFactor: 1.1,
    minTicketCents: 5_000_000,
    maxTicketCents: 80_000_000,
    perkDemandBp: 1000,
    perkReputation: 30,
    perkText: 'Hilfe bei Digitalisierung und Online-Vertrieb',
    greed: [1.0, 1.5],
    offerLine: 'Das kann skalieren. Ich bin dabei: {amount} für {stake}.',
  },
  {
    key: 'lorenz',
    name: 'Friedrich Lorenz',
    title: 'Mittelständler',
    bio: 'Familienunternehmer in dritter Generation. Investiert in Menschen, nicht in Folien.',
    focus: ['DIENSTLEISTUNG', 'GESUNDHEIT', 'MOBILITAET', 'PRODUKTION'],
    numbers: 0.5,
    vision: 0.3,
    brand: 0.5,
    detectLies: 0.7,
    valuationFactor: 0.9,
    minTicketCents: 2_000_000,
    maxTicketCents: 30_000_000,
    perkDemandBp: 600,
    perkReputation: 60,
    perkText: 'Sein Name öffnet Türen bei Banken und Kunden',
    greed: [1.2, 1.7],
    offerLine: 'Mir gefällt, wie Sie das anpacken. {amount} für {stake} – per Handschlag.',
  },
  {
    key: 'wittmann',
    name: 'Jana Wittmann',
    title: 'Markenaufbauerin',
    bio: 'Hat eine Lifestyle-Marke mit Millionen Followern aufgebaut. Liebt Geschichten, die berühren.',
    focus: ['LEBENSMITTEL', 'GESUNDHEIT', 'KREATIV', 'HANDEL'],
    numbers: 0.3,
    vision: 0.6,
    brand: 0.9,
    detectLies: 0.2,
    valuationFactor: 1,
    minTicketCents: 2_000_000,
    maxTicketCents: 35_000_000,
    perkDemandBp: 1500,
    perkReputation: 50,
    perkText: 'Reichweite über ihre Social-Media-Kanäle',
    greed: [1.1, 1.6],
    offerLine: 'Ich liebe die Geschichte dahinter! {amount} für {stake}.',
  },
];

export const investorByKey = (key: string) => INVESTORS.find((i) => i.key === key);

export interface PitchMetrics {
  industryId: string;
  revenue3mCents: number;
  profit3mCents: number;
  /** Umsatzwachstum letzter Monat gegenüber Vormonat (-1 … +∞) */
  growth: number;
  reputation: number;
  monthsActive: number;
  bankBalanceCents: number;
}

const CATEGORY_MULTIPLE: Record<string, number> = {
  TECH: 3,
  GESUNDHEIT: 1.6,
  ENERGIE: 1.5,
  KREATIV: 1.5,
  LEBENSMITTEL: 1.2,
  PRODUKTION: 1.2,
  MOBILITAET: 1.2,
  DIENSTLEISTUNG: 1,
  HANDEL: 0.8,
};

export const categoryOf = (industryId: string): Category => INDUSTRIES.find((i) => i.id === industryId)?.category ?? 'DIENSTLEISTUNG';

/** Faire Unternehmensbewertung (Pre-Money) aus Sicht eines neutralen Investors. */
export function fairValuationCents(m: PitchMetrics) {
  const annualRevenue = Math.max(0, m.revenue3mCents) * 4;
  const multiple = CATEGORY_MULTIPLE[categoryOf(m.industryId)] ?? 1;
  const rep = 0.7 + (Math.max(0, Math.min(1000, m.reputation)) / 1000) * 0.6;
  const growth = 1 + Math.max(-0.5, Math.min(1, m.growth)) * 0.5;
  const profit = m.profit3mCents > 0 ? m.profit3mCents * 4 * 2 : 0;
  const v = annualRevenue * multiple * rep * growth + profit;
  return Math.max(5_000_000, Math.round(v / 100_000) * 100_000);
}

// ---------------- Fragen ----------------
export type AnswerKind = 'HONEST' | 'EXAGGERATE' | 'EVADE' | 'STRATEGY';

export interface AnswerOption {
  id: string;
  text: string;
  kind: AnswerKind;
  /** Wirkung auf alle Investoren */
  all: number;
  /** Zusätzliche Wirkung nach Investorentyp */
  numbers?: number;
  vision?: number;
  brand?: number;
}

export interface PitchQuestion {
  id: string;
  investorKey: string;
  text: string;
  options: AnswerOption[];
  answerId?: string;
}

const eurShort = (cents: number) => `${Math.round(cents / 100).toLocaleString('de-DE')} €`;
const pct = (bp: number) => `${(bp / 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;

export interface PitchAsk {
  askCents: number;
  askStakeBp: number;
}

export function askValuationCents(a: PitchAsk) {
  // Post-Money = Betrag / Anteil; Pre-Money = Post-Money - Betrag
  const post = Math.round((a.askCents * 10000) / Math.max(1, a.askStakeBp));
  return post - a.askCents;
}

/** Stellt drei Fragen zusammen; die Bewertungsfrage kommt immer. */
export function buildQuestions(m: PitchMetrics, a: PitchAsk, seedKey: string): PitchQuestion[] {
  const rng = seededRng('questions', seedKey);
  const val = askValuationCents(a);
  const fair = fairValuationCents(m);
  const reasonable = val <= fair * 1.5;
  const pool: Omit<PitchQuestion, 'investorKey'>[] = [];

  pool.push({
    id: 'umsatz',
    text: 'Bevor wir über Geld reden: Wie viel Umsatz habt ihr in den letzten drei Monaten gemacht?',
    options: [
      { id: 'h', kind: 'HONEST', text: `Ehrlich gesagt: ${eurShort(m.revenue3mCents)} netto.`, all: 0.02, numbers: m.revenue3mCents >= 3_000_000 ? 0.12 : 0.02 },
      { id: 'x', kind: 'EXAGGERATE', text: `Gut ${eurShort(Math.max(2_000_000, m.revenue3mCents * 1.8))} – Tendenz stark steigend.`, all: 0.06, numbers: 0.1 },
      { id: 'e', kind: 'EVADE', text: 'Die Zahlen sind noch nicht aussagekräftig, aber die Nachfrage wächst jede Woche.', all: -0.03, numbers: -0.12, vision: 0.03 },
    ],
  });
  pool.push({
    id: 'gewinn',
    text: 'Verdient ihr schon Geld – oder verbrennt ihr es?',
    options:
      m.profit3mCents > 0
        ? [
            { id: 'h', kind: 'HONEST', text: `Wir sind profitabel: ${eurShort(m.profit3mCents)} Gewinn in drei Monaten.`, all: 0.08, numbers: 0.12 },
            { id: 'e', kind: 'EVADE', text: 'Wir investieren gerade alles ins Wachstum.', all: -0.02, numbers: -0.05, vision: 0.05 },
          ]
        : [
            { id: 'h', kind: 'HONEST', text: `Noch nicht: Wir haben ${eurShort(-m.profit3mCents)} Verlust gemacht – vor allem durch Anlaufkosten.`, all: 0.02, numbers: -0.04 },
            { id: 'x', kind: 'EXAGGERATE', text: 'Seit diesem Monat schreiben wir schwarze Zahlen.', all: 0.05, numbers: 0.1 },
            { id: 'e', kind: 'EVADE', text: 'Profitabilität ist für uns gerade nicht das Ziel – es geht um Marktanteile.', all: -0.03, numbers: -0.1, vision: 0.06 },
          ],
  });
  pool.push({
    id: 'geld',
    text: 'Was genau machst du mit meinem Geld?',
    options: [
      { id: 'm', kind: 'STRATEGY', text: 'Marketing und Vertrieb – wir müssen bekannter werden.', all: 0.02, brand: 0.1 },
      { id: 'k', kind: 'STRATEGY', text: 'Kapazität ausbauen: Wir können die Nachfrage schon heute kaum bedienen.', all: 0.03, numbers: 0.08 },
      { id: 'l', kind: 'HONEST', text: 'Ehrlich: Wir brauchen es, um die laufenden Kosten zu decken.', all: m.bankBalanceCents < 500_000 ? -0.04 : -0.08, numbers: -0.05 },
    ],
  });
  pool.push({
    id: 'konkurrenz',
    text: 'Warum sollte ich nicht einfach in deine Konkurrenz investieren?',
    options: [
      { id: 'r', kind: m.reputation >= 450 ? 'HONEST' : 'EXAGGERATE', text: 'Unsere Kunden lieben uns – das zeigen die Bewertungen.', all: m.reputation >= 450 ? 0.06 : 0.03, brand: 0.1 },
      { id: 'p', kind: 'STRATEGY', text: 'Wir sind schlicht günstiger als alle anderen.', all: -0.02, brand: -0.08, numbers: 0.03 },
      { id: 't', kind: 'STRATEGY', text: 'Weil niemand so hart arbeitet wie wir. Ich gebe hier alles.', all: 0.02, vision: 0.08 },
    ],
  });
  const valQ: Omit<PitchQuestion, 'investorKey'> = {
    id: 'bewertung',
    text: `Du willst ${eurShort(a.askCents)} für ${pct(a.askStakeBp)}. Das heißt, deine Firma soll ${eurShort(val)} wert sein. Wie kommst du darauf?`,
    options: [
      { id: 'u', kind: reasonable ? 'HONEST' : 'EXAGGERATE', text: 'Das ergibt sich aus unserem Umsatz und dem Branchen-Multiple.', all: reasonable ? 0.08 : -0.06, numbers: reasonable ? 0.08 : -0.1 },
      { id: 'v', kind: 'STRATEGY', text: 'Es geht um das Potenzial: Der Markt ist riesig und wir stehen erst am Anfang.', all: reasonable ? 0.02 : -0.03, vision: 0.12, numbers: -0.06 },
      { id: 'o', kind: 'HONEST', text: 'Die Zahl ist ein Startpunkt – ich bin offen für eure Einschätzung.', all: 0.04, numbers: 0.03 },
    ],
  };

  // Mische die Zusatzfragen und ordne jede einem passenden Investor zu
  const extra = pool.map((q) => ({ q, r: rng() })).sort((x, y) => x.r - y.r).slice(0, 2).map((x) => x.q);
  const asker = (id: string) => {
    const byTopic: Record<string, string[]> = { umsatz: ['voss', 'lorenz'], gewinn: ['voss', 'albrecht'], geld: ['lorenz', 'okafor'], konkurrenz: ['wittmann', 'albrecht'], bewertung: ['okafor', 'voss', 'albrecht'] };
    const list = byTopic[id] ?? ['lorenz'];
    return list[Math.floor(rng() * list.length)];
  };
  return [...extra, valQ].map((q) => ({ ...q, investorKey: asker(q.id) }));
}

// ---------------- Angebote ----------------
export type OfferStatus = 'OFFER' | 'OUT' | 'COUNTERED' | 'ACCEPTED' | 'DECLINED';

export interface InvestorOfferState {
  investorKey: string;
  status: OfferStatus;
  amountCents: number;
  stakeBp: number;
  message: string;
  /** Interesse 0–1 (verdeckt) */
  score: number;
  /** Ob bereits ein Gegenangebot verhandelt wurde */
  countered: boolean;
  /** Hat eine Übertreibung durchschaut */
  caughtLie?: boolean;
}

const roundStake = (bp: number) => Math.round(bp / 50) * 50;

function investorValuation(inv: InvestorDef, fair: number, score: number) {
  return fair * inv.valuationFactor * (0.8 + Math.max(0, Math.min(1, score)) * 0.4);
}

/** Wertet den Pitch aus: Jeder Investor steigt aus oder macht ein Angebot. */
export function evaluatePitch(m: PitchMetrics, a: PitchAsk, questions: PitchQuestion[], seedKey: string): { offers: InvestorOfferState[]; hype: number; honesty: number } {
  const rng = seededRng('offers', seedKey);
  const fair = fairValuationCents(m);
  const val = askValuationCents(a);
  const cat = categoryOf(m.industryId);
  const revScore = m.revenue3mCents > 0 ? Math.max(-0.1, Math.min(0.22, (Math.log10(m.revenue3mCents / 100) - 3.6) * 0.1)) : -0.12;
  const growthScore = Math.max(-0.08, Math.min(0.1, m.growth * 0.15));
  const repScore = (Math.max(0, Math.min(1000, m.reputation)) / 1000 - 0.35) * 0.3;
  const answers = questions.map((q) => q.options.find((o) => o.id === q.answerId)).filter((o): o is AnswerOption => !!o);
  const lies = answers.filter((o) => o.kind === 'EXAGGERATE').length;
  const honesty = answers.filter((o) => o.kind === 'HONEST').length;

  // Wer durchschaut Übertreibungen?
  const caught = new Set<string>();
  for (let i = 0; i < lies; i++) for (const inv of INVESTORS) if (rng() < inv.detectLies * 0.6) caught.add(inv.key);

  const offers = INVESTORS.map((inv): InvestorOfferState => {
    let score = 0.3 + (inv.focus.includes(cat) ? 0.16 : -0.1);
    score += inv.numbers * (revScore + growthScore + (m.profit3mCents > 0 ? 0.08 : -0.03));
    score += inv.brand * repScore;
    score += inv.vision * 0.05;
    for (const o of answers) score += o.all + (o.numbers ?? 0) * inv.numbers + (o.vision ?? 0) * inv.vision + (o.brand ?? 0) * inv.brand;
    const ratio = val / (fair * inv.valuationFactor);
    if (ratio > 1) score -= Math.min(0.35, (ratio - 1) * 0.18);
    score += (rng() - 0.5) * 0.1;
    score = Math.round(Math.max(0, Math.min(1, score)) * 1000) / 1000;

    if (caught.has(inv.key)) {
      return { investorKey: inv.key, status: 'OUT', amountCents: 0, stakeBp: 0, score, countered: false, caughtLie: true, message: 'Das passt nicht zu dem, was ich in euren Unterlagen sehe. Wer hier schon flunkert, flunkert später auch bei mir. Ich bin raus.' };
    }
    if (score < 0.5) {
      const reason =
        ratio > 1.6
          ? `Deine Bewertung ist mir viel zu hoch. Für ${eurShort(val)} bekommt man bei mir ein ganz anderes Unternehmen.`
          : !inv.focus.includes(cat) && rng() < 0.6
            ? 'Das ist nicht meine Branche. Da kann ich dir außer Geld nichts geben – deshalb bin ich raus.'
            : m.revenue3mCents < 1_000_000
              ? 'Mir fehlt der Beweis, dass Kunden dafür wirklich bezahlen. Komm wieder, wenn du Umsätze hast.'
              : 'Ich sehe das Potenzial noch nicht. Ich bin raus.';
      return { investorKey: inv.key, status: 'OUT', amountCents: 0, stakeBp: 0, score, countered: false, message: reason };
    }
    const amount = Math.max(Math.min(a.askCents, inv.maxTicketCents), Math.min(a.askCents, inv.minTicketCents));
    const iv = investorValuation(inv, fair, score);
    // Investoren verhandeln hart: meist mehr Anteile als angeboten – je nach Typ und Interesse
    const greed = inv.greed[0] + (inv.greed[1] - inv.greed[0]) * rng() * (1.2 - score);
    let stake = roundStake(Math.max((amount / (iv + amount)) * 10000, a.askStakeBp * greed));
    stake = Math.max(stake, a.askStakeBp);
    if (stake > 5100) {
      return { investorKey: inv.key, status: 'OUT', amountCents: 0, stakeBp: 0, score, countered: false, message: `Für ${eurShort(amount)} müsste ich die Mehrheit bekommen. Das wäre nicht fair dir gegenüber – ich bin raus.` };
    }
    const partial = amount < a.askCents ? ` Mehr als ${eurShort(amount)} gebe ich aber nicht.` : '';
    const msg =
      stake === a.askStakeBp
        ? `Ich mache dir genau dein Angebot: ${eurShort(amount)} für ${pct(stake)}. Du hast mich überzeugt.${partial}`
        : `${inv.offerLine.replace('{amount}', eurShort(amount)).replace('{stake}', pct(stake))}${partial}`;
    return { investorKey: inv.key, status: 'OFFER', amountCents: amount, stakeBp: stake, score, countered: false, message: msg };
  });
  return { offers, hype: lies, honesty };
}

/** Gegenangebot des Gründers an einen Investor (je Investor nur einmal). */
export function respondToCounter(m: PitchMetrics, offer: InvestorOfferState, counter: PitchAsk, seedKey: string): InvestorOfferState {
  const inv = investorByKey(offer.investorKey);
  if (!inv || offer.status !== 'OFFER' || offer.countered) return offer;
  const rng = seededRng('counter', seedKey, offer.investorKey);
  const fair = fairValuationCents(m);
  const flex = 1 + (offer.score - 0.5) * 0.3;
  const iv = investorValuation(inv, fair, offer.score) * flex;
  const amount = Math.min(counter.askCents, inv.maxTicketCents);
  const minStake = roundStake((amount / (iv + amount)) * 10000);
  if (counter.askStakeBp >= minStake) {
    return { ...offer, countered: true, amountCents: amount, stakeBp: counter.askStakeBp, message: `Du verhandelst gut. Einverstanden: ${eurShort(amount)} für ${pct(counter.askStakeBp)}. Schlag ein!` };
  }
  if (counter.askStakeBp >= minStake * 0.75 && rng() < 0.85) {
    const middle = roundStake((counter.askStakeBp + Math.max(offer.stakeBp, minStake)) / 2);
    return { ...offer, countered: true, amountCents: amount, stakeBp: middle, message: `Lass uns in der Mitte treffen: ${eurShort(amount)} für ${pct(middle)}. Das ist mein letztes Wort.` };
  }
  return { ...offer, countered: true, status: 'OUT', message: 'Da liegen wir zu weit auseinander. Dann bin ich raus.' };
}

/** Wahrscheinlichkeit, dass der Deal in der Due Diligence platzt. */
export function dueDiligenceFailChance(undetectedLies: number, revenueDrop: number) {
  return Math.min(0.9, undetectedLies * 0.3 + (revenueDrop > 0.3 ? 0.25 : 0) + 0.05);
}

/** TV-Effekt nach Ausstrahlung: Nachfrageschub (Basispunkte) und Dauer. */
export function tvEffect(avgScore: number, deal: boolean) {
  return {
    boostBp: Math.round(5000 + avgScore * 8000 + (deal ? 4000 : 0)),
    days: 28,
    reputation: Math.round(30 + avgScore * 50 + (deal ? 20 : 0)),
  };
}

/** Chance, beim Casting genommen zu werden. */
export function castingChance(m: PitchMetrics) {
  return Math.min(0.9, 0.3 + (m.reputation / 1000) * 0.3 + (m.revenue3mCents > 0 ? 0.15 : 0) + Math.min(0.15, m.monthsActive * 0.03));
}

/** Aktueller Nachfragefaktor aus TV-Effekt (linear abklingend) und Investoren-Netzwerk. */
export function demandBoostFactor(boostBp: number, boostStartDay: number | null, boostDays: number, permanentBp: number, gameDay: number) {
  let f = 1 + permanentBp / 10000;
  if (boostStartDay != null && boostBp > 0 && gameDay >= boostStartDay && gameDay < boostStartDay + boostDays) {
    const left = 1 - (gameDay - boostStartDay) / boostDays;
    f += (boostBp / 10000) * left;
  }
  return f;
}
