import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';

/**
 * Lokale Client-Einstellungen. Es werden KEINE Spielstände lokal gespeichert –
 * nur Serveradresse, Fensterposition und (verschlüsselt) das Sitzungs-Token.
 */
interface LocalConfig {
  serverUrl: string | null;
  recentServers: string[];
  bounds?: { width: number; height: number; x?: number; y?: number; maximized?: boolean };
}

const configFile = () => path.join(app.getPath('userData'), 'config.json');
const secureFile = () => path.join(app.getPath('userData'), 'secure.json');

function readJson<T>(file: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    return fallback;
  }
}

function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file); // atomar ersetzen
}

function defaultServerUrl(): string | null {
  if (process.env.STARTUP_SIM_SERVER) return process.env.STARTUP_SIM_SERVER;
  try {
    const f = path.join(__dirname, '..', 'config', 'default-server.json');
    const v = JSON.parse(fs.readFileSync(f, 'utf8')).serverUrl;
    return typeof v === 'string' && v ? v : null;
  } catch {
    return null;
  }
}

export function loadConfig(): LocalConfig {
  const cfg = readJson<LocalConfig>(configFile(), { serverUrl: null, recentServers: [] });
  if (!cfg.serverUrl) {
    const def = defaultServerUrl();
    if (def) cfg.serverUrl = def;
  }
  return cfg;
}

export function saveConfig(patch: Partial<LocalConfig>) {
  const cfg = { ...readJson<LocalConfig>(configFile(), { serverUrl: null, recentServers: [] }), ...patch };
  writeJson(configFile(), cfg);
}

export function setServerUrl(url: string) {
  const cfg = loadConfig();
  const recent = [url, ...cfg.recentServers.filter((r) => r !== url)].slice(0, 5);
  saveConfig({ serverUrl: url, recentServers: recent });
}

// --- Verschlüsselte Ablage (Windows: DPAPI über safeStorage) ---
const memorySecrets = new Map<string, string>();

export function secureGet(key: string): string | null {
  if (!safeStorage.isEncryptionAvailable()) return memorySecrets.get(key) ?? null;
  const data = readJson<Record<string, string>>(secureFile(), {});
  const enc = data[`${serverScope()}:${key}`];
  if (!enc) return null;
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'));
  } catch {
    return null;
  }
}

export function secureSet(key: string, value: string | null) {
  if (!safeStorage.isEncryptionAvailable()) {
    // Ohne Betriebssystem-Verschlüsselung nur im Arbeitsspeicher halten.
    if (value === null) memorySecrets.delete(key);
    else memorySecrets.set(key, value);
    return;
  }
  const data = readJson<Record<string, string>>(secureFile(), {});
  const k = `${serverScope()}:${key}`;
  if (value === null) delete data[k];
  else data[k] = safeStorage.encryptString(value).toString('base64');
  writeJson(secureFile(), data);
}

/** Sitzungen sind pro Server getrennt gespeichert. */
function serverScope() {
  return loadConfig().serverUrl ?? 'none';
}
