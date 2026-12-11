import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { getMode, onlineServerUrl } from './serverConfig';

/**
 * Lokale Client-Einstellungen: Fensterposition, gewählter Spielmodus und (verschlüsselt)
 * Sitzungs-Token. Der Offline-Spielstand liegt separat unter offline/spielstand.db.
 */
interface LocalConfig {
  bounds?: { width: number; height: number; x?: number; y?: number; maximized?: boolean };
  mode?: 'online' | 'local';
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

export function loadConfig(): LocalConfig {
  return readJson<LocalConfig>(configFile(), {});
}

export function saveConfig(patch: Partial<LocalConfig>) {
  writeJson(configFile(), { ...loadConfig(), ...patch });
}

// --- Verschlüsselte Ablage (Windows: DPAPI über safeStorage) ---
const memorySecrets = new Map<string, string>();

export function secureGet(key: string, scope = serverScope()): string | null {
  if (!safeStorage.isEncryptionAvailable()) return memorySecrets.get(`${scope}:${key}`) ?? null;
  const data = readJson<Record<string, string>>(secureFile(), {});
  const enc = data[`${scope}:${key}`];
  if (!enc) return null;
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'));
  } catch {
    return null;
  }
}

export function secureSet(key: string, value: string | null, scope = serverScope()) {
  if (!safeStorage.isEncryptionAvailable()) {
    // Ohne Betriebssystem-Verschlüsselung nur im Arbeitsspeicher halten.
    if (value === null) memorySecrets.delete(`${scope}:${key}`);
    else memorySecrets.set(`${scope}:${key}`, value);
    return;
  }
  const data = readJson<Record<string, string>>(secureFile(), {});
  const k = `${scope}:${key}`;
  if (value === null) delete data[k];
  else data[k] = safeStorage.encryptString(value).toString('base64');
  writeJson(secureFile(), data);
}

/** Sitzungen sind pro Server getrennt gespeichert (Offline-Modus: fester Bereich, da der Port wechselt). */
function serverScope() {
  return getMode() === 'local' ? 'local' : onlineServerUrl();
}
