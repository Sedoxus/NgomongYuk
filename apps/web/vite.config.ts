import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const envDir = resolve(import.meta.dirname, '../..');
  const env = loadEnv(mode, envDir, 'VITE_');

  return {
    plugins: [react(), tailwindcss()],
    // Baca file .env dari root monorepo (dua level naik dari apps/web),
    // sehingga cukup satu .env terpusat untuk seluruh project.
    // import.meta.dirname (bukan __dirname) sesuai config loader native Vite terbaru.
    envDir,
    optimizeDeps: {
      // Paket workspace di-link, jadi Vite tidak otomatis pre-bundle-nya.
      // dist-nya CommonJS → harus lewat esbuild agar named export bisa dibaca browser.
      include: ['@ngomongyuk/contracts'],
    },
    build: {
      commonjsOptions: { include: [/packages\/contracts/, /node_modules/] },
    },
    server: {
      port: 3000,
      strictPort: true,
      proxy: {
        // Semua request /api/* diteruskan ke NestJS saat dev.
        '/api': {
          target: env.VITE_API_URL ?? 'http://localhost:3001',
          changeOrigin: true,
          ws: true,
        },
      },
    },
  };
});
