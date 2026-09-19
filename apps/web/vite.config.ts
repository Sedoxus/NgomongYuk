import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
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
        target: process.env.VITE_API_URL ?? 'http://localhost:3001',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
