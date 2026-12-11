/**
 * Geldbeträge werden im gesamten System als ganze Cent-Beträge geführt
 * (Datenbank: BIGINT, API: number). Gleitkommazahlen sind für Geld verboten.
 */
export type Cents = number;

const formatter = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function formatEuro(cents: Cents | bigint): string {
  const value = typeof cents === 'bigint' ? Number(cents) : cents;
  return formatter.format(value / 100);
}

export function euroToCents(euro: number): Cents {
  return Math.round(euro * 100);
}

export function assertSafeCents(cents: Cents): void {
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Ungültiger Geldbetrag: ${cents}`);
  }
}
