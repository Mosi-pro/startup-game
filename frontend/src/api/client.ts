import { GAME_VERSION, type AuthResponse } from '@startup-sim/shared';
import { isDesktop, tokenStore } from '../platform';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

let baseUrl = '';
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
const authListeners = new Set<(auth: AuthResponse | null) => void>();

export function setBaseUrl(url: string) {
  baseUrl = url.replace(/\/+$/, '');
}
export function getBaseUrl() {
  return baseUrl;
}
export function getAccessToken() {
  return accessToken;
}
export function onAuthChange(fn: (auth: AuthResponse | null) => void) {
  authListeners.add(fn);
  return () => authListeners.delete(fn);
}

export async function applyAuth(auth: AuthResponse | null) {
  accessToken = auth?.accessToken ?? null;
  await tokenStore.set('refreshToken', auth?.refreshToken ?? null);
  authListeners.forEach((fn) => fn(auth));
}

/** Tauscht das gespeicherte Refresh-Token gegen ein neues Token-Paar (rotierend). */
export function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const rt = await tokenStore.get('refreshToken');
    if (!rt) return false;
    try {
      const res = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client-Type': isDesktop ? 'DESKTOP' : 'WEB' },
        body: JSON.stringify({ refreshToken: rt }),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) await applyAuth(null);
        return false;
      }
      await applyAuth((await res.json()) as AuthResponse);
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function rawRequest(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {
    'X-Client-Type': isDesktop ? 'DESKTOP' : 'WEB',
    'X-Client-Version': GAME_VERSION,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return fetch(`${baseUrl}/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
}

export async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await rawRequest(method, path, body);
    if (res.status === 401 && accessToken !== null && !path.startsWith('/auth/login')) {
      if (await refreshSession()) res = await rawRequest(method, path, body);
    }
  } catch {
    throw new ApiError(0, 'NETWORK', 'Der Server ist nicht erreichbar. Bitte Verbindung prüfen.');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const err = data?.error ?? {};
    throw new ApiError(res.status, err.code ?? 'ERROR', err.message ?? `Fehler ${res.status}`, err.details);
  }
  return data as T;
}
