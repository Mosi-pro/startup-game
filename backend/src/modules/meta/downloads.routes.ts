import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { config } from '../../config.js';

/**
 * Der Spielbetreiber stellt den Windows-Client auf dem eigenen Server bereit
 * (scripts/fetch-client.sh legt die Dateien in DOWNLOADS_DIR ab).
 * Spieler laden ihn über die Startseite herunter; der Client verbindet sich
 * beim Start automatisch mit diesem Server.
 */
const KNOWN_FILES = [
  { file: 'STARTUP-SIMULATOR-Setup.exe', label: 'Windows-Installer', description: 'Empfohlen. Installiert das Spiel mit Desktop-Verknüpfung.' },
  { file: 'STARTUP-SIMULATOR-Portable.exe', label: 'Portable Version', description: 'Ohne Installation, z. B. für USB-Sticks.' },
];

const dir = () => path.resolve(config.DOWNLOADS_DIR);

export const downloadsRouter = Router();

downloadsRouter.get('/', (_req, res) => {
  const files = KNOWN_FILES.flatMap((f) => {
    try {
      const st = fs.statSync(path.join(dir(), f.file));
      return st.isFile() ? [{ ...f, sizeBytes: st.size, url: `/downloads/${encodeURIComponent(f.file)}` }] : [];
    } catch {
      return [];
    }
  });
  let version: string | null = null;
  try {
    version = JSON.parse(fs.readFileSync(path.join(dir(), 'version.json'), 'utf8')).version ?? null;
  } catch {
    version = null;
  }
  res.json({ version, files });
});

export function downloadsStatic() {
  const allowed = new Set(KNOWN_FILES.map((f) => f.file));
  const r = Router();
  r.use((req, res, next) => {
    // Nur die freigegebenen Dateien ausliefern – kein Verzeichnislisting, keine anderen Dateien.
    const name = decodeURIComponent(req.path.replace(/^\//, ''));
    if (!allowed.has(name)) return res.status(404).end();
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    next();
  });
  r.use(express.static(dir(), { index: false, dotfiles: 'deny', maxAge: '1h' }));
  return r;
}
