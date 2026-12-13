/**
 * Website & Onlineshop: Baukasten-Konfiguration, Qualitätsbewertung, Online-Nachfrage,
 * Zahlungsarten, Versand, Retouren, Rechtstexte und Abmahnrisiko.
 */
import { INDUSTRIES } from '../industries.js';
import { capacityPerDay, priceEffect, referencePriceCents } from './market.js';
import { seededRng } from './rng.js';

type Category = (typeof INDUSTRIES)[number]['category'];
const categoryOf = (industryId: string): Category => INDUSTRIES.find((i) => i.id === industryId)?.category ?? 'DIENSTLEISTUNG';

export type TemplateId = 'KLAR' | 'ATELIER' | 'MARKT' | 'TECHNIK' | 'MANUFAKTUR' | 'PRAXIS';
export type FontId = 'SANS' | 'SERIF' | 'ROUNDED' | 'MONO';
export type HostingPlan = 'START' | 'BUSINESS' | 'PREMIUM';
export type PaymentMethod = 'PAYPAL' | 'KREDITKARTE' | 'RECHNUNG' | 'KLARNA' | 'APPLEPAY' | 'VORKASSE';
export type HeroImage = 'BUERO' | 'WERKSTATT' | 'LADEN' | 'NATUR' | 'STADT' | 'PRODUKT' | 'TEAM' | 'ABSTRAKT';

export const TEMPLATES: Record<TemplateId, { label: string; text: string; fits: Category[]; layout: 'split' | 'center' | 'grid' | 'dark' | 'warm' | 'calm' }> = {
  KLAR: { label: 'Klar', text: 'Sachlich und aufgeräumt, große Überschrift, viel Weißraum.', fits: ['DIENSTLEISTUNG', 'TECH', 'ENERGIE'], layout: 'split' },
  ATELIER: { label: 'Atelier', text: 'Bildstark und elegant, für kreative Marken und Mode.', fits: ['KREATIV', 'HANDEL'], layout: 'center' },
  MARKT: { label: 'Markt', text: 'Produkte im Raster, Warenkorb im Fokus – ideal für Shops.', fits: ['HANDEL', 'LEBENSMITTEL'], layout: 'grid' },
  TECHNIK: { label: 'Technik', text: 'Dunkel, präzise, mit Kennzahlen – für Tech und Industrie.', fits: ['TECH', 'PRODUKTION', 'ENERGIE'], layout: 'dark' },
  MANUFAKTUR: { label: 'Manufaktur', text: 'Warm und handwerklich, erzählt die Geschichte hinter dem Produkt.', fits: ['LEBENSMITTEL', 'PRODUKTION', 'KREATIV'], layout: 'warm' },
  PRAXIS: { label: 'Praxis', text: 'Ruhig und vertrauensvoll, Termine und Leistungen im Mittelpunkt.', fits: ['GESUNDHEIT', 'DIENSTLEISTUNG', 'MOBILITAET'], layout: 'calm' },
};

export const FONTS: Record<FontId, { label: string; css: string }> = {
  SANS: { label: 'Modern (Sans)', css: 'Inter, system-ui, sans-serif' },
  SERIF: { label: 'Klassisch (Serif)', css: 'Georgia, "Times New Roman", serif' },
  ROUNDED: { label: 'Freundlich (Rund)', css: '"Trebuchet MS", "Segoe UI", sans-serif' },
  MONO: { label: 'Technisch (Mono)', css: '"JetBrains Mono", Consolas, monospace' },
};

export const HOSTING: Record<HostingPlan, { label: string; monthlyNetCents: number; speed: number; text: string }> = {
  START: { label: 'Start', monthlyNetCents: 499, speed: 8, text: 'Geteilter Server, 2 Sek. Ladezeit, kein Shop-Support' },
  BUSINESS: { label: 'Business', monthlyNetCents: 1_499, speed: 14, text: 'Schneller Server, SSL, tägliche Backups, Shop-Modul' },
  PREMIUM: { label: 'Premium', monthlyNetCents: 3_999, speed: 18, text: 'CDN, 0,6 Sek. Ladezeit, Lastspitzen (z. B. nach TV-Auftritt)' },
};
export const DOMAIN_MONTHLY_NET_CENTS = 149;

export const PAYMENTS: Record<PaymentMethod, { label: string; weight: number; feeBp: number; fixCents: number }> = {
  PAYPAL: { label: 'PayPal', weight: 0.17, feeBp: 249, fixCents: 35 },
  KREDITKARTE: { label: 'Kreditkarte', weight: 0.12, feeBp: 190, fixCents: 25 },
  RECHNUNG: { label: 'Kauf auf Rechnung', weight: 0.12, feeBp: 290, fixCents: 35 },
  KLARNA: { label: 'Klarna / Ratenkauf', weight: 0.08, feeBp: 299, fixCents: 35 },
  APPLEPAY: { label: 'Apple Pay / Google Pay', weight: 0.06, feeBp: 150, fixCents: 10 },
  VORKASSE: { label: 'Vorkasse (Überweisung)', weight: 0.03, feeBp: 0, fixCents: 0 },
};

export const HERO_IMAGES: Record<HeroImage, string> = {
  BUERO: 'Helles Büro',
  WERKSTATT: 'Werkstatt',
  LADEN: 'Ladengeschäft',
  NATUR: 'Natur',
  STADT: 'Stadt',
  PRODUKT: 'Produktfoto',
  TEAM: 'Teamfoto',
  ABSTRAKT: 'Abstrakte Grafik',
};

export interface WebsiteConfig {
  template: TemplateId;
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  font: FontId;
  logoText: string;
  slogan: string;
  heroTitle: string;
  heroText: string;
  ctaLabel: string;
  heroImage: HeroImage;
  aboutText: string;
  sections: { about: boolean; products: boolean; testimonials: boolean; team: boolean; contact: boolean; faq: boolean; blog: boolean };
  contact: { phone: string; email: string; address: string };
  legal: { impressum: boolean; datenschutz: boolean; cookieBanner: boolean; agb: boolean; widerruf: boolean };
  seo: { title: string; description: string; keywords: string };
  shop: { enabled: boolean; payments: PaymentMethod[]; shippingCents: number; freeShippingFromCents: number; deliveryDays: number; products: { name: string; text: string }[] };
}

export function defaultWebsite(companyName: string, industryId: string): WebsiteConfig {
  const cat = categoryOf(industryId);
  const template = (Object.keys(TEMPLATES) as TemplateId[]).find((t) => TEMPLATES[t].fits.includes(cat)) ?? 'KLAR';
  const short = companyName.replace(/\s+(UG.*|GmbH|e\. K\.)$/u, '');
  return {
    template,
    primaryColor: '#1f5eff',
    backgroundColor: '#ffffff',
    textColor: '#14171f',
    font: 'SANS',
    logoText: short,
    slogan: '',
    heroTitle: '',
    heroText: '',
    ctaLabel: 'Jetzt anfragen',
    heroImage: 'BUERO',
    aboutText: '',
    sections: { about: true, products: true, testimonials: false, team: false, contact: true, faq: false, blog: false },
    contact: { phone: '', email: '', address: '' },
    legal: { impressum: false, datenschutz: false, cookieBanner: false, agb: false, widerruf: false },
    seo: { title: '', description: '', keywords: '' },
    shop: { enabled: false, payments: ['PAYPAL'], shippingCents: 490, freeShippingFromCents: 0, deliveryDays: 3, products: [] },
  };
}

/** Wie gut eignet sich die Branche für Online-Verkauf? (0 = nur Visitenkarte) */
export const ONLINE_FIT: Record<string, number> = {
  ecommerce: 1, mode: 0.8, konsumgueter: 0.75, software: 0.9, games: 0.95, hardware: 0.6, bildung: 0.6, lebensmittel: 0.4,
  einzelhandel: 0.5, tourismus: 0.55, wassersport: 0.35, fitness: 0.3, landwirtschaft: 0.25, kunststoff: 0.1, ki: 0.2,
};
export const isPhysicalGoods = (industryId: string) => ['ecommerce', 'mode', 'konsumgueter', 'hardware', 'lebensmittel', 'einzelhandel', 'landwirtschaft', 'kunststoff'].includes(industryId);
export const RETURN_RATE: Record<string, number> = { mode: 0.32, ecommerce: 0.14, konsumgueter: 0.08, hardware: 0.07, einzelhandel: 0.09, lebensmittel: 0.01 };
export const SHIPPING_COST_NET_CENTS = 520;
export const RETURN_SHIPPING_NET_CENTS = 590;

// ---- Farbe: Kontrast nach WCAG ----
function lum(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0.5;
  const v = parseInt(m[1], 16);
  const ch = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export function contrastRatio(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

export interface QualityItem {
  area: 'Design' | 'Inhalt' | 'Technik' | 'Suchmaschinen' | 'Vertrauen';
  label: string;
  points: number;
  max: number;
  tip?: string;
}

const len = (s: string | undefined) => (s ?? '').trim().length;
const inRange = (v: number, lo: number, hi: number) => v >= lo && v <= hi;

/** Bewertung 0–100 mit nachvollziehbarer Aufschlüsselung. */
export function websiteQuality(cfg: WebsiteConfig, industryId: string, hosting: HostingPlan, devBonus = 0) {
  const items: QualityItem[] = [];
  const add = (area: QualityItem['area'], label: string, points: number, max: number, tip?: string) => items.push({ area, label, points: Math.max(0, Math.min(max, Math.round(points))), max, tip: points < max ? tip : undefined });
  const cat = categoryOf(industryId);
  const t = TEMPLATES[cfg.template];
  add('Design', 'Vorlage passt zur Branche', t.fits.includes(cat) ? 9 : 4, 9, 'Wähle eine Vorlage, die zu deiner Branche passt.');
  const textContrast = contrastRatio(cfg.textColor, cfg.backgroundColor);
  add('Design', `Lesbarkeit (Kontrast ${textContrast.toFixed(1)}:1)`, textContrast >= 7 ? 8 : textContrast >= 4.5 ? 6 : textContrast >= 3 ? 2 : 0, 8, 'Text und Hintergrund brauchen mindestens 4,5:1 Kontrast.');
  const accent = contrastRatio(cfg.primaryColor, cfg.backgroundColor);
  add('Design', 'Markenfarbe hebt sich ab', accent >= 3 ? 5 : accent >= 2 ? 2 : 0, 5, 'Die Markenfarbe ist auf dem Hintergrund kaum sichtbar.');
  add('Design', 'Logo und Slogan', (len(cfg.logoText) > 1 ? 2 : 0) + (inRange(len(cfg.slogan), 8, 70) ? 1 : 0), 3, 'Ergänze einen kurzen Slogan.');

  add('Inhalt', 'Überschrift auf der Startseite', inRange(len(cfg.heroTitle), 12, 70) ? 6 : len(cfg.heroTitle) > 0 ? 3 : 0, 6, 'Eine klare Überschrift mit 12–70 Zeichen sagt, was du anbietest.');
  add('Inhalt', 'Einleitungstext', inRange(len(cfg.heroText), 60, 320) ? 5 : len(cfg.heroText) > 20 ? 2 : 0, 5, 'Beschreibe dein Angebot in 60–320 Zeichen.');
  add('Inhalt', '„Über uns“', cfg.sections.about && len(cfg.aboutText) >= 120 ? 5 : cfg.sections.about && len(cfg.aboutText) > 30 ? 2 : 0, 5, 'Erzähle auf „Über uns“ in mindestens 120 Zeichen, wer ihr seid.');
  const contact = cfg.sections.contact ? [cfg.contact.phone, cfg.contact.email, cfg.contact.address].filter((x) => len(x) > 4).length : 0;
  add('Inhalt', 'Kontaktmöglichkeiten', contact * 2, 6, 'Telefon, E-Mail und Adresse schaffen Vertrauen.');
  const sections = Object.values(cfg.sections).filter(Boolean).length;
  add('Inhalt', 'Umfang der Seite', inRange(sections, 3, 6) ? 3 : sections > 6 ? 2 : 1, 3, '3–6 Bereiche sind ideal – nicht zu wenig, nicht überladen.');

  add('Technik', `Hosting „${HOSTING[hosting].label}“`, HOSTING[hosting].speed, 18, 'Schnelleres Hosting verbessert Ladezeit und Conversion.');
  add('Technik', 'Pflege durch Entwickler', Math.min(4, devBonus / 5), 4, 'Eine Web-Entwicklerin im Team hält die Seite aktuell.');

  add('Suchmaschinen', 'Seitentitel', inRange(len(cfg.seo.title), 20, 60) ? 4 : len(cfg.seo.title) > 0 ? 2 : 0, 4, 'Der Seitentitel sollte 20–60 Zeichen haben.');
  add('Suchmaschinen', 'Meta-Beschreibung', inRange(len(cfg.seo.description), 70, 160) ? 5 : len(cfg.seo.description) > 0 ? 2 : 0, 5, 'Die Beschreibung für Google sollte 70–160 Zeichen haben.');
  const kw = cfg.seo.keywords.split(',').map((k) => k.trim()).filter(Boolean).length;
  add('Suchmaschinen', 'Suchbegriffe', inRange(kw, 2, 8) ? 3 : kw > 0 ? 1 : 0, 3, 'Nenne 2–8 Suchbegriffe, getrennt durch Komma.');

  add('Vertrauen', 'Impressum', cfg.legal.impressum ? 4 : 0, 4, 'Ohne Impressum (§ 5 DDG) droht eine Abmahnung.');
  add('Vertrauen', 'Datenschutzerklärung', cfg.legal.datenschutz ? 4 : 0, 4, 'Ohne Datenschutzerklärung (Art. 13 DSGVO) droht eine Abmahnung.');
  add('Vertrauen', 'Cookie-Einwilligung', cfg.legal.cookieBanner ? 2 : 0, 2, 'Für Statistik- und Werbe-Cookies ist eine Einwilligung nötig.');
  add('Vertrauen', 'Kundenstimmen', cfg.sections.testimonials ? 2 : 0, 2, 'Bewertungen echter Kunden erhöhen die Abschlussquote.');
  if (cfg.shop.enabled) add('Vertrauen', 'AGB und Widerrufsbelehrung', (cfg.legal.agb ? 1 : 0) + (cfg.legal.widerruf ? 3 : 0), 4, 'Onlineshops müssen über das Widerrufsrecht belehren.');
  else add('Vertrauen', 'Häufige Fragen', cfg.sections.faq ? 4 : 0, 4, 'Ein FAQ-Bereich beantwortet typische Fragen vorab.');

  const raw = items.reduce((a, i) => a + i.points, 0);
  const max = items.reduce((a, i) => a + i.max, 0);
  const score = Math.round((raw / max) * 100);
  return { score: Math.min(100, score + Math.round(Math.min(10, devBonus / 3))), items };
}

/** Rechtliche Lücken, die abgemahnt werden können. */
export function legalGaps(cfg: WebsiteConfig, usesTracking: boolean) {
  const gaps: string[] = [];
  if (!cfg.legal.impressum) gaps.push('fehlendes Impressum (§ 5 DDG)');
  if (!cfg.legal.datenschutz) gaps.push('fehlende Datenschutzerklärung (Art. 13 DSGVO)');
  if (usesTracking && !cfg.legal.cookieBanner) gaps.push('Tracking ohne Einwilligung (§ 25 TDDDG)');
  if (cfg.shop.enabled && !cfg.legal.widerruf) gaps.push('fehlende Widerrufsbelehrung (§ 312g BGB)');
  return gaps;
}

export const ABMAHNUNG_COST_CENTS = 105_434; // 1,3 Geschäftsgebühr (Gegenstandswert 10.000 €) + Pauschale + USt

export function abmahnungToday(seed: string, gameDay: number, gaps: number, shop: boolean) {
  if (gaps === 0) return false;
  const rng = seededRng('abmahnung', seed, gameDay);
  return rng() < gaps * (shop ? 0.004 : 0.0022);
}

/** Wirkung der Website auf das Geschäft. */
export function websiteEffects(published: boolean, score: number, industryId: string) {
  if (!published) return { awarenessFactor: 1, requestFactor: 1 };
  const q = Math.max(0, Math.min(100, score)) / 100;
  const b2bLike = ONLINE_FIT[industryId] === undefined;
  return { awarenessFactor: 1 + 0.06 + q * 0.16, requestFactor: 1 + (b2bLike ? 0.1 + q * 0.35 : 0.05 + q * 0.1) };
}

export interface ShopDayInput {
  industryId: string;
  score: number;
  cfg: WebsiteConfig;
  priceCents: number;
  purchasingPower: number;
  /** Faktor Bekanntheit (Marketing, TV, Ruf) */
  awareness: number;
  reputation: number;
  boostFactor: number;
  hosting: HostingPlan;
}

export function paymentFactor(methods: PaymentMethod[]) {
  return Math.min(1.1, 0.5 + [...new Set(methods)].reduce((a, m) => a + (PAYMENTS[m]?.weight ?? 0), 0));
}

/** Erwartete Online-Bestellungen je Tag (ohne Zufall). */
export function expectedOnlineOrders(i: ShopDayInput) {
  const fit = ONLINE_FIT[i.industryId] ?? 0;
  if (!i.cfg.shop.enabled || fit === 0) return 0;
  const cap = capacityPerDay(i.industryId);
  const q = Math.pow(Math.max(0, i.score) / 100, 1.4);
  const ticket = referencePriceCents(i.industryId, i.purchasingPower);
  const physical = isPhysicalGoods(i.industryId);
  let shipping = 1;
  if (physical) {
    const charged = i.cfg.shop.freeShippingFromCents > 0 && i.cfg.shop.freeShippingFromCents <= ticket ? 0 : i.cfg.shop.shippingCents;
    shipping = Math.max(0.45, 1.08 - (charged / Math.max(1, ticket)) * 1.6) * (i.cfg.shop.deliveryDays <= 2 ? 1.06 : i.cfg.shop.deliveryDays >= 6 ? 0.85 : 1);
  }
  const rep = 0.6 + Math.max(0, Math.min(1000, i.reputation)) / 1250;
  // Lastspitzen: ohne Premium-Hosting gehen bei starkem Ansturm Bestellungen verloren
  const peak = i.boostFactor > 1.5 && i.hosting !== 'PREMIUM' ? 0.75 : 1;
  return cap * 0.55 * fit * q * i.awareness * rep * priceEffect(i.industryId, i.priceCents, i.purchasingPower) * paymentFactor(i.cfg.shop.payments) * shipping * i.boostFactor * peak;
}

/** Durchschnittliche Zahlungsgebühr je Bestellung (gewichtet nach angebotenen Zahlarten). */
export function paymentFeeCents(methods: PaymentMethod[], grossCents: number) {
  const ms = [...new Set(methods)].filter((m) => PAYMENTS[m]);
  if (ms.length === 0) return 0;
  const w = ms.reduce((a, m) => a + PAYMENTS[m].weight, 0);
  return Math.round(ms.reduce((a, m) => a + (PAYMENTS[m].weight / w) * ((grossCents * PAYMENTS[m].feeBp) / 10000 + PAYMENTS[m].fixCents), 0));
}

export function sanitizeDomain(s: string) {
  return s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

/** Ist eine Domain „frei“? (Deterministisch: kurze, generische Namen sind oft vergeben.) */
export function domainAvailable(label: string, worldTaken: string[]) {
  if (worldTaken.includes(label)) return false;
  if (label.length < 4) return false;
  const generic = ['shop', 'online', 'berlin', 'hamburg', 'muenchen', 'koeln', 'startup', 'service', 'kaffee', 'mode', 'software', 'beratung', 'fitness'];
  if (generic.includes(label)) return false;
  return seededRng('domain', label)() > (label.length < 8 ? 0.45 : 0.08);
}
