import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// GitHub Pages (project page) melayani situs di https://<user>.github.io/<repo>/, jadi base harus '/<repo>/'.
// Semua path aset di kode memakai import.meta.env.BASE_URL (bukan path tetap). Untuk hosting di root domain
// (Cloudflare, server internal, lokal) pakai base '/': `npm run build:root`.
const REPO = 'BeratMana-';

// Server ruangan saat pengembangan (npm run server). Vite meneruskan /ws dan /api ke sana, jadi klien cukup
// memakai alamat halaman yang sama (juga saat dibuka dari HP di WiFi yang sama).
const DEV_SERVER = 'http://localhost:8787';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    base: env.BASE_PATH || `/${REPO}/`,
    build: { target: 'es2022', sourcemap: false },
    server: {
      host: true,
      proxy: {
        '/api': DEV_SERVER,
        '/ws': { target: DEV_SERVER, ws: true },
      },
    },
    test: { environment: 'node', include: ['src/**/*.test.ts', 'server/**/*.test.ts'] },
  };
});
