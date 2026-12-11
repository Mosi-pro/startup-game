/**
 * Offizieller Spielserver von STARTUP SIMULATOR.
 * Der Desktop-Client verbindet sich ausschließlich mit diesem Server.
 * Spielstände und Wirtschaft liegen nur dort – der Client speichert nichts davon lokal.
 *
 * Nur für Entwicklung/Tests kann die Adresse über die Umgebungsvariable
 * STARTUP_SIM_SERVER überschrieben werden (z. B. http://127.0.0.1:3100).
 */
export const OFFICIAL_SERVER_URL = 'http://62.83.118.174';

export function serverUrl(): string {
  const override = process.env.STARTUP_SIM_SERVER?.trim();
  return (override || OFFICIAL_SERVER_URL).replace(/\/+$/, '');
}
