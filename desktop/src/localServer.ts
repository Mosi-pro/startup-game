/**
 * Offline-Modus: startet den mitgelieferten Spielserver als Electron-Hilfsprozess
 * (utilityProcess) auf 127.0.0.1. Der Spielstand liegt als SQLite-Datei unter
 * %APPDATA%\STARTUP SIMULATOR\offline\spielstand.db.
 */
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { app, utilityProcess, type UtilityProcess } from 'electron';
import { secureGet, secureSet } from './store';

let proc: UtilityProcess | null = null;
let starting: Promise<number> | null = null;
let port: number | null = null;
let lastError: string | null = null;

/** Mitgelieferter Server liegt entpackt neben app.asar (asarUnpack), damit Node ihn direkt laden kann. */
function serverDir() {
  return path.join(__dirname, '..', 'local-server').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

export function offlineDataDir() {
  return path.join(app.getPath('userData'), 'offline');
}

/** Dauerhaftes Geheimnis für die Anmelde-Tokens des Offline-Servers (verschlüsselt gespeichert). */
function localSecret(): string {
  let s = secureGet('localSecret', 'local');
  if (!s) {
    s = crypto.randomBytes(48).toString('hex');
    secureSet('localSecret', s, 'local');
  }
  return s;
}

function playerName(): string {
  try {
    const n = os.userInfo().username.trim();
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : 'Gründer';
  } catch {
    return 'Gründer';
  }
}

export function localServerPort(): number | null {
  return port;
}

export function localServerError(): string | null {
  return lastError;
}

export function startLocalServer(): Promise<number> {
  if (port) return Promise.resolve(port);
  if (starting) return starting;
  lastError = null;
  starting = new Promise<number>((resolve, reject) => {
    const dir = serverDir();
    const child = utilityProcess.fork(path.join(dir, 'server.mjs'), [], {
      serviceName: 'STARTUP SIMULATOR Offline-Server',
      stdio: 'pipe',
      env: {
        ...process.env,
        STARTUP_SIM_DATA_DIR: offlineDataDir(),
        STARTUP_SIM_MIGRATIONS_DIR: path.join(dir, 'migrations'),
        JWT_ACCESS_SECRET: localSecret(),
        LOCAL_PLAYER_NAME: playerName(),
        NODE_NO_WARNINGS: '1',
      },
    });
    proc = child;
    const log: string[] = [];
    child.stdout?.on('data', (d) => log.push(String(d)));
    child.stderr?.on('data', (d) => log.push(String(d)));
    const timer = setTimeout(() => {
      fail('Der Offline-Spielserver startet nicht (Zeitüberschreitung).');
      child.kill();
    }, 60_000);
    const fail = (msg: string) => {
      clearTimeout(timer);
      lastError = msg;
      starting = null;
      reject(new Error(msg));
    };
    child.on('message', (m: { type?: string; port?: number; message?: string }) => {
      if (m?.type === 'ready' && m.port) {
        clearTimeout(timer);
        port = m.port;
        starting = null;
        resolve(m.port);
      } else if (m?.type === 'error') {
        fail(`Offline-Spielserver: ${m.message ?? 'unbekannter Fehler'}`);
      }
    });
    child.on('exit', (code) => {
      proc = null;
      port = null;
      if (starting) fail(`Der Offline-Spielserver wurde beendet (Code ${code}). ${log.join('').slice(-400)}`);
    });
  });
  return starting;
}

/** Spielstand sauber sichern und Hilfsprozess beenden. */
export function stopLocalServer(): Promise<void> {
  const child = proc;
  if (!child) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const t = setTimeout(() => {
      child.kill();
      resolve();
    }, 8000);
    child.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
    child.postMessage({ type: 'shutdown' });
  });
}
