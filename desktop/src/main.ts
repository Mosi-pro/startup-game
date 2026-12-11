import path from 'node:path';
import fs from 'node:fs';
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell, screen } from 'electron';
import { loadConfig, saveConfig, secureGet, secureSet } from './store';
import { getMode, serverUrl, setModeValue, type GameMode } from './serverConfig';
import { localServerError, offlineDataDir, startLocalServer, stopLocalServer } from './localServer';

const APP_SCHEME = 'app';
const APP_HOST = 'startup-simulator';
const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
const DEV_URL = process.env.STARTUP_SIM_DEV_URL; // nur Entwicklung: Vite-Dev-Server
const ALLOWED_SECURE_KEYS = new Set(['refreshToken']);

app.setAppUserModelId('de.startupsimulator.desktop');

// Eigenes Protokoll für die Oberfläche (statt file://), damit Origin und CSP sauber sind.
// Bewusst nicht "secure": der Spielserver wird per HTTP (IP-Adresse) angesprochen, sonst greift die Mixed-Content-Sperre.
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, supportFetchAPI: true, corsEnabled: true } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let splash: BrowserWindow | null = null;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

function registerAppProtocol() {
  protocol.handle(APP_SCHEME, async (req) => {
    const url = new URL(req.url);
    if (url.host !== APP_HOST) return new Response('Not found', { status: 404 });
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(RENDERER_DIR, rel));
    // Schutz gegen Pfad-Traversal
    if (!file.startsWith(RENDERER_DIR)) return new Response('Forbidden', { status: 403 });
    try {
      const data = await fs.promises.readFile(file);
      return new Response(data, { headers: { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

function createSplash() {
  splash = new BrowserWindow({
    width: 460,
    height: 260,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    show: true,
    skipTaskbar: true,
    icon: path.join(__dirname, '..', 'build-resources', 'icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  void splash.loadFile(path.join(__dirname, '..', 'splash.html'));
}

function createMainWindow() {
  const cfg = loadConfig();
  const area = screen.getPrimaryDisplay().workAreaSize;
  const bounds = cfg.bounds ?? { width: Math.min(1440, area.width), height: Math.min(900, area.height) };
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: 'STARTUP SIMULATOR',
    backgroundColor: '#f6f7f9',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build-resources', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });
  if (cfg.bounds?.maximized) mainWindow.maximize();

  // Navigation nur innerhalb der App; externe Links im Standardbrowser öffnen.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e, url) => {
    const allowed = url.startsWith(`${APP_SCHEME}://${APP_HOST}`) || (DEV_URL && url.startsWith(DEV_URL));
    if (!allowed) e.preventDefault();
  });

  mainWindow.once('ready-to-show', () => {
    setTimeout(() => {
      splash?.close();
      splash = null;
      mainWindow?.show();
    }, 600);
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc) => {
    void dialog.showMessageBox({ type: 'error', title: 'STARTUP SIMULATOR', message: 'Die Oberfläche konnte nicht geladen werden.', detail: `${desc} (${code})` });
  });

  mainWindow.on('close', () => {
    if (!mainWindow) return;
    const b = mainWindow.getNormalBounds();
    saveConfig({ bounds: { ...b, maximized: mainWindow.isMaximized() } });
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (DEV_URL) void mainWindow.loadURL(DEV_URL);
  else void mainWindow.loadURL(`${APP_SCHEME}://${APP_HOST}/index.html`);
}

/** Verbindungstest aus dem Hauptprozess (kein CORS, mit Zeitlimit). */
async function testConnection() {
  if (getMode() === 'local') {
    try {
      await startLocalServer();
    } catch (e) {
      return { ok: false, error: (e as Error).message || localServerError() || 'Der Offline-Spielserver konnte nicht gestartet werden.' };
    }
  }
  const url = serverUrl();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  const t0 = Date.now();
  try {
    const res = await net.fetch(`${url}/api/health`, { signal: ctrl.signal, cache: 'no-store' } as RequestInit);
    const latencyMs = Date.now() - t0;
    let health: { name?: string; database?: string } | undefined;
    try {
      health = JSON.parse(await res.text());
    } catch {
      health = undefined;
    }
    if (!health || health.name !== 'STARTUP SIMULATOR') return { ok: false, error: 'Der Spielserver antwortet nicht korrekt. Bitte später erneut versuchen.' };
    if (!res.ok) return { ok: false, health, latencyMs, error: health.database === 'error' ? 'Der Spielserver ist erreichbar, aber seine Datenbank antwortet nicht.' : `Serverfehler (${res.status}).` };
    return { ok: true, health, latencyMs };
  } catch (e) {
    const msg = (e as Error).name === 'AbortError' ? 'Zeitüberschreitung – der Spielserver antwortet nicht.' : 'Der Spielserver ist nicht erreichbar. Bitte Internetverbindung prüfen.';
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  }));
  ipcMain.handle('server:get', async () => {
    if (getMode() === 'local') await startLocalServer().catch(() => undefined);
    return serverUrl();
  });
  ipcMain.handle('mode:get', () => ({ mode: getMode(), offlineDir: offlineDataDir() }));
  ipcMain.handle('mode:set', async (_e, m: unknown) => {
    if (m !== 'local' && m !== 'online') return { ok: false, error: 'Ungültiger Modus.' };
    const next = m as GameMode;
    if (next === getMode()) return { ok: true };
    if (next === 'online') await stopLocalServer();
    setModeValue(next);
    saveConfig({ mode: next });
    if (next === 'local') {
      try {
        await startLocalServer();
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    }
    return { ok: true };
  });
  ipcMain.handle('server:test', () => testConnection());
  ipcMain.handle('secure:get', (_e, key: unknown) => (typeof key === 'string' && ALLOWED_SECURE_KEYS.has(key) ? secureGet(key) : null));
  ipcMain.handle('secure:set', (_e, key: unknown, value: unknown) => {
    if (typeof key !== 'string' || !ALLOWED_SECURE_KEYS.has(key)) return;
    if (value !== null && typeof value !== 'string') return;
    secureSet(key, value);
  });
  ipcMain.handle('shell:open', (_e, url: unknown) => {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) return shell.openExternal(url);
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  setModeValue(loadConfig().mode ?? null);
  // Offline-Modus: Spielserver schon parallel zum Fensteraufbau starten
  if (getMode() === 'local') void startLocalServer().catch(() => undefined);
  registerAppProtocol();
  registerIpc();
  createSplash();
  createMainWindow();
});

app.on('window-all-closed', () => app.quit());

// Beim Beenden den Offline-Spielstand sauber sichern, bevor die App schließt.
let quitting = false;
app.on('before-quit', (e) => {
  if (quitting || getMode() !== 'local') return;
  e.preventDefault();
  quitting = true;
  void stopLocalServer().finally(() => app.quit());
});
