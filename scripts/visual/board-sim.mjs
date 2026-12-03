// Mengukur papan skor live guru (G4b) lewat simulasi dev (board-sim.html): render, baris dibuat/dipindah, avatar
// dibangun ulang, animasi CSS yang berjalan ulang, dan frame panjang. Butuh `npm run dev` (Vite :5173).
//   node scripts/visual/board-sim.mjs [detik=30] [lebar=1280] [tinggi=800] [n=36]
// Tangkapan layar terakhir ke .shots/board-sim-<lebar>.png. Keluar 1 bila ada baris berkedip (row-in ulang),
// baris/avatar dibangun ulang setelah awal, atau frame > 100 ms.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [secs = '30', w = '1280', h = '800', n = '36'] = process.argv.slice(2);
const APP = process.env.APP_URL ?? 'http://localhost:5173/BeratMana-/';
const OUT = new URL('../../.shots/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const mobile = Number(w) < 700;
const page = await (await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, isMobile: mobile, hasTouch: mobile })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${APP}board-sim.html?n=${n}${process.env.BURST ? '&burst=1' : ''}`);
await page.waitForFunction(() => window.__boardSim);
await page.waitForTimeout(1500); // baris awal masuk
await page.evaluate(() => window.__boardSim.reset());
await page.waitForTimeout(Number(secs) * 1000);
const s = await page.evaluate(() => JSON.parse(JSON.stringify(window.__boardSim.stats)));
await page.screenshot({ path: `${OUT}board-sim-${w}.png` });
await browser.close();

const t = Number(secs);
console.log(`${w}×${h}, ${n} siswa, ${t} dtk`);
console.log(`  render            ${s.renders} (${(s.renders / t).toFixed(1)}/dtk)`);
console.log(`  baris dibuat      ${s.rowsCreated}`);
console.log(`  baris dipindah    ${s.rowsMoved} (${(s.rowsMoved / t).toFixed(1)}/dtk)`);
console.log(`  avatar dibangun   ${s.avatarRebuilt}`);
console.log(`  row-in ulang      ${s.rowInRestart}  ← baris berkedip dari transparan`);
console.log(`  animasi dimulai   ${Object.entries(s.anim).map(([k, v]) => `${k} ${v}`).join(', ') || '-'}`);
console.log(`  frame > 50 ms     ${s.longFrames} (terpanjang ${Math.round(s.maxFrameMs)} ms)`);
if (errors.length) console.log('  ERROR', errors.join(' | '));
const bad = s.rowInRestart > 0 || s.rowsCreated > 0 || s.avatarRebuilt > 0 || s.maxFrameMs > 100 || errors.length;
process.exit(bad ? 1 : 0);
