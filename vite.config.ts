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
    plugins: [
      {
        // dev saja: /<base>/sound-test → halaman tes suara sound-test.html (tidak ikut build produksi)
        name: 'dev-sound-test-route',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use((req, _res, next) => {
            if (req.url && /\/sound-test\/?(\?.*)?$/.test(req.url)) req.url = req.url.replace(/\/sound-test\/?/, '/sound-test.html');
            next();
          });
        },
      },
    ],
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
