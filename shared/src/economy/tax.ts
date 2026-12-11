/**
 * Deutsches Steuerrecht (vereinfacht, Werte Veranlagungszeitraum 2025).
 * Alle Beträge in Cent. Wird auf dem Server (Bescheide) und in der App (Vorschau) verwendet.
 */

/** Einkommensteuer nach § 32a EStG (Grundtarif 2025). */
export function incomeTax(zvECents: number): number {
  const x = Math.floor(Math.max(0, zvECents) / 100); // auf volle Euro abrunden
  let est: number;
  if (x <= 12096) est = 0;
  else if (x <= 17443) {
    const y = (x - 12096) / 10000;
    est = (932.3 * y + 1400) * y;
  } else if (x <= 68480) {
    const z = (x - 17443) / 10000;
    est = (176.64 * z + 2397) * z + 1015.13;
  } else if (x <= 277825) est = 0.42 * x - 10911.92;
  else est = 0.45 * x - 19246.67;
  return Math.floor(est) * 100;
}

/** Solidaritätszuschlag auf die Einkommensteuer (Freigrenze 19.950 €, Milderungszone). */
export function soliOnIncomeTax(estCents: number): number {
  const freigrenze = 1_995_000;
  if (estCents <= freigrenze) return 0;
  return Math.floor(Math.min(estCents * 0.055, (estCents - freigrenze) * 0.119));
}

/** Körperschaftsteuer 15 % + Solidaritätszuschlag 5,5 % darauf. */
export function corporateTax(profitCents: number) {
  const base = Math.floor(Math.max(0, profitCents) / 100) * 100;
  const kst = Math.floor(base * 0.15);
  const soli = Math.floor(kst * 0.055);
  return { kst, soli, total: kst + soli };
}

/** Gewerbesteuer: Freibetrag 24.500 € (nur natürliche Personen/Personengesellschaften), Messzahl 3,5 %. */
export function tradeTax(profitCents: number, hebesatzPercent: number, naturalPerson: boolean) {
  let ertrag = Math.floor(Math.max(0, profitCents) / 10000) * 10000; // auf volle 100 € abrunden
  if (naturalPerson) ertrag = Math.max(0, ertrag - 2_450_000);
  const messbetrag = Math.floor(ertrag * 0.035);
  const gewst = Math.floor((messbetrag * hebesatzPercent) / 100);
  return { ertrag, messbetrag, gewst };
}

/** Einkommensteuer eines Einzelunternehmers inkl. Gewerbesteuer-Anrechnung (§ 35 EStG) und Soli. */
export function soleProprietorIncomeTax(profitCents: number, hebesatzPercent: number) {
  const gew = tradeTax(profitCents, hebesatzPercent, true);
  const tarif = incomeTax(profitCents);
  const anrechnung = Math.min(tarif, Math.min(gew.messbetrag * 4, gew.gewst));
  const est = tarif - anrechnung;
  const soli = soliOnIncomeTax(est);
  return { tarif, anrechnung, est, soli, total: est + soli, gewst: gew.gewst, messbetrag: gew.messbetrag };
}

/** Säumniszuschlag § 240 AO: 1 % des auf 50 € abgerundeten Betrags je angefangenem Monat. */
export function lateSurchargePerMonth(openCents: number): number {
  const rounded = Math.floor(Math.max(0, openCents) / 5000) * 5000;
  return Math.floor(rounded / 100);
}

/** Kleinunternehmergrenzen § 19 UStG (ab 2025). */
export const KLEINUNTERNEHMER_VORJAHR_CENTS = 2_500_000;
export const KLEINUNTERNEHMER_LAUFEND_CENTS = 10_000_000;

/** Voranmeldungszeitraum nach Vorjahressteuer (§ 18 UStG). */
export function vatPeriodForPriorYearTax(vatCents: number): 'MONTHLY' | 'QUARTERLY' | 'YEARLY' {
  if (vatCents > 900_000) return 'MONTHLY';
  if (vatCents > 200_000) return 'QUARTERLY';
  return 'YEARLY';
}

/** Freiwillige gesetzliche Krankenversicherung inkl. Pflege (vereinfacht 2025). */
export const HEALTH_INSURANCE = {
  minBaseCents: 124_833,
  maxBaseCents: 551_250,
  rateBp: 1710 + 360, // 14,6 % + 2,5 % Zusatzbeitrag + 3,6 % Pflege (kinderlos vereinfacht)
};
export function healthInsuranceMonthly(baseCents: number): number {
  const b = Math.min(HEALTH_INSURANCE.maxBaseCents, Math.max(HEALTH_INSURANCE.minBaseCents, baseCents));
  return Math.round((b * HEALTH_INSURANCE.rateBp) / 10000);
}
