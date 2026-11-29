import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Dev: Vite (5173) arayüzü sunar, /api ve /media isteklerini Express'e (3000) yönlendirir.
// Prod: `vite build` çıktısı dist/client'a yazılır ve Express tarafından tek porttan sunulur.
export default defineConfig(({ mode }) => {
  assertReleaseOrigin(mode);
  return {
    plugins: [react(), tailwindcss()],
    build: {
      outDir: 'dist/client',
      emptyOutDir: true,
    },
    server: {
      port: 5173,
      proxy: {
        '/api': 'http://localhost:3000',
        '/media': 'http://localhost:3000',
        '/thumbs': 'http://localhost:3000',
      },
    },
  };
});

/**
 * `npm run build:ios:release` (TestFlight / App Store) paketi yalnızca HTTPS bir sunucuya bağlanabilir;
 * .env.ios'taki simülatör adresiyle (localhost) yayına çıkan bir paket açılır açılmaz çalışmaz.
 */
function assertReleaseOrigin(mode: string): void {
  if (!process.env.IOS_RELEASE) return;
  const origin = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_ORIGIN ?? '';
  if (!origin.startsWith('https://')) {
    throw new Error(`iOS release build needs VITE_API_ORIGIN=https://..., got "${origin}"`);
  }
}
