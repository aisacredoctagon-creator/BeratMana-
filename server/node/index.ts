/*
 * Menjalankan server Node:  npm run server  (dev, port 8787)   ·   npm start  (server internal, melayani dist/)
 * Variabel lingkungan: PORT (bawaan 8787), HOST, STATIC_DIR (bawaan dist/ bila ada; "none" = tanpa berkas statis).
 */
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { startServer } from './server';

const port = Number(process.env.PORT) || 8787;
const dist = resolve(process.env.STATIC_DIR ?? 'dist');
const staticDir = process.env.STATIC_DIR === 'none' || !existsSync(dist) ? null : dist;

process.on('uncaughtException', (e) => console.error('Kesalahan tak terduga:', e));
process.on('unhandledRejection', (e) => console.error('Kesalahan tak terduga:', e));

startServer({ port, host: process.env.HOST, staticDir })
  .then(({ port: p }) => {
    console.log('');
    console.log('  ⚖️  BERAT MANA? server ruangan berjalan');
    console.log(`  Realtime     : ws://localhost:${p}/ws`);
    if (staticDir) {
      console.log(`  Halaman guru : http://localhost:${p}/`);
      for (const list of Object.values(networkInterfaces())) {
        for (const n of list ?? []) {
          if (n.family === 'IPv4' && !n.internal) console.log(`  WiFi sama    : http://${n.address}:${p}/`);
        }
      }
    } else {
      console.log('  (tanpa berkas statis: buka halaman lewat `npm run dev`)');
    }
    console.log('');
  })
  .catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') console.error(`Port ${port} sudah dipakai. Jalankan dengan port lain, mis. PORT=8788 npm run server`);
    else console.error(e);
    process.exit(1);
  });
