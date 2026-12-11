import type { HealthResponse } from '@startup-sim/shared';

export interface ConnectionTestResult {
  ok: boolean;
  health?: HealthResponse;
  error?: string;
  latencyMs?: number;
}

/** online = offizieller Spielserver (Multiplayer), local = Offline-Server auf diesem PC. */
export type GameMode = 'online' | 'local';

/** Vom Electron-Preload bereitgestellte, eng begrenzte Schnittstelle. */
export interface DesktopBridge {
  isDesktop: true;
  getAppInfo(): Promise<{ version: string; platform: string; electron: string; chrome: string }>;
  /** Fest eingebaute Adresse des offiziellen Spielservers. */
  getServerUrl(): Promise<string>;
  testConnection(): Promise<ConnectionTestResult>;
  /** Gewählter Spielmodus (null = noch nicht gewählt). */
  getMode(): Promise<{ mode: GameMode | null; offlineDir: string }>;
  setMode(mode: GameMode): Promise<{ ok: boolean; error?: string }>;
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
