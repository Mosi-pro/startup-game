import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// "web": Auslieferung über Nginx (Basis "/"), "desktop": Einbettung in Electron (relative Pfade)
export default defineConfig(({ mode }) => {
  const desktop = mode === 'desktop';
  return {
    plugins: [react()],
    base: desktop ? './' : '/',
    define: { __DESKTOP_BUILD__: JSON.stringify(desktop) },
    build: {
      outDir: desktop ? path.resolve(__dirname, '../desktop/renderer') : 'dist',
      emptyOutDir: true,
      sourcemap: false,
      chunkSizeWarningLimit: 1200,
    },
    server: {
      port: 5173,
      proxy: {
        '/api': 'http://127.0.0.1:3100',
        '/socket.io': { target: 'http://127.0.0.1:3100', ws: true },
      },
    },
  };
});
