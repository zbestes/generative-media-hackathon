import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Dev: Vite (5173) arayüzü sunar, /api ve /media isteklerini Express'e (3000) yönlendirir.
// Prod: `vite build` çıktısı dist/client'a yazılır ve Express tarafından tek porttan sunulur.
export default defineConfig({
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
    },
  },
});
