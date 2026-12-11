import type { HealthResponse } from '@startup-sim/shared';

export interface ConnectionTestResult {
  ok: boolean;
  health?: HealthResponse;
  error?: string;
  latencyMs?: number;
}

/** Vom Electron-Preload bereitgestellte, eng begrenzte Schnittstelle. */
export interface DesktopBridge {
  isDesktop: true;
  getAppInfo(): Promise<{ version: string; platform: string; electron: string; chrome: string }>;
  getServerUrl(): Promise<string | null>;
  setServerUrl(url: string): Promise<void>;
  getRecentServers(): Promise<string[]>;
  testConnection(url: string): Promise<ConnectionTestResult>;
  secureGet(key: string): Promise<string | null>;
  secureSet(key: string, value: string | null): Promise<void>;
  openExternal(url: string): Promise<void>;
}

declare global {
  interface Window {
    desktop?: DesktopBridge;
  }
}

export const desktop: DesktopBridge | undefined = typeof window !== 'undefined' ? window.desktop : undefined;
export const isDesktop = !!desktop;

/** Speicher für das Refresh-Token: Desktop -> verschlüsselt (OS-Schlüsselbund), Web -> localStorage. */
export const tokenStore = {
  async get(key: string): Promise<string | null> {
    if (desktop) return desktop.secureGet(key);
    try {
      return localStorage.getItem(`ss.${key}`);
    } catch {
      return null;
    }
  },
  async set(key: string, value: string | null): Promise<void> {
    if (desktop) return desktop.secureSet(key, value);
    try {
      if (value === null) localStorage.removeItem(`ss.${key}`);
      else localStorage.setItem(`ss.${key}`, value);
    } catch {
      /* Speicher nicht verfügbar */
    }
  },
};

export function normalizeServerUrl(input: string): string {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/\/+$/, '');
}
