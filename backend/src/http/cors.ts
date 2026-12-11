import { config } from '../config.js';

/** Desktop-Client lädt die Oberfläche über das eigene Protokoll app://startup-simulator */
const DESKTOP_ORIGINS = ['app://startup-simulator'];

export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // Nicht-Browser-Clients (curl, Healthchecks)
  if (DESKTOP_ORIGINS.includes(origin)) return true;
  if (config.corsOrigins.includes('*')) return true;
  return config.corsOrigins.includes(origin);
}
