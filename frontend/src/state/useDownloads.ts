import { useEffect, useState } from 'react';
import { isDesktop } from '../platform';

export interface DownloadInfo {
  file: string;
  label: string;
  description: string;
  sizeBytes: number;
  url: string;
}

/** Vom Spielserver bereitgestellte Windows-Clients (nur im Browser relevant). */
export function useDownloads() {
  const [data, setData] = useState<{ version: string | null; files: DownloadInfo[] } | null>(null);
  useEffect(() => {
    if (isDesktop) return;
    fetch('/api/downloads', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);
  return data;
}

export const fmtSize = (b: number) => `${(b / 1024 / 1024).toFixed(0)} MB`;
