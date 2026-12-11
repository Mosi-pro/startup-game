/**
 * Spielmodus und Serveradresse des Desktop-Clients.
 *  - online:  offizieller Spielserver (Multiplayer)
 *  - local:   mitgelieferter Offline-Server auf diesem PC (Einzelspieler, ohne Internet)
 *
 * Nur für Entwicklung/Tests kann die Online-Adresse über STARTUP_SIM_SERVER
 * überschrieben werden (z. B. http://127.0.0.1:3100).
 */
import { localServerPort } from './localServer';

export const OFFICIAL_SERVER_URL = 'http://62.83.118.174';

export type GameMode = 'online' | 'local';
let mode: GameMode | null = null;

export function getMode(): GameMode | null {
  return mode;
}
export function setModeValue(m: GameMode | null) {
  mode = m;
}

export function onlineServerUrl(): string {
  const override = process.env.STARTUP_SIM_SERVER?.trim();
  return (override || OFFICIAL_SERVER_URL).replace(/\/+$/, '');
}

export function serverUrl(): string {
  if (mode === 'local') {
    const p = localServerPort();
    return p ? `http://127.0.0.1:${p}` : 'http://127.0.0.1';
  }
  return onlineServerUrl();
}
