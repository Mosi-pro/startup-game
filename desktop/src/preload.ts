import { contextBridge, ipcRenderer } from 'electron';

/** Minimale, explizite Brücke zwischen Oberfläche und Hauptprozess (kein Node-Zugriff im Renderer). */
contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getServerUrl: () => ipcRenderer.invoke('server:get'),
  setServerUrl: (url: string) => ipcRenderer.invoke('server:set', url),
  getRecentServers: () => ipcRenderer.invoke('server:recent'),
  testConnection: (url: string) => ipcRenderer.invoke('server:test', url),
  secureGet: (key: string) => ipcRenderer.invoke('secure:get', key),
  secureSet: (key: string, value: string | null) => ipcRenderer.invoke('secure:set', key, value),
  openExternal: (url: string) => ipcRenderer.invoke('shell:open', url),
});
