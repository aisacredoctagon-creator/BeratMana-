// Simulasi kelas penuh: 1 guru (browser) + 1 siswa (browser) + 29 bot = 30 siswa. Mengukur frekuensi dan ukuran pesan ke guru,
// mulus tidaknya layar guru/siswa (rAF, tugas panjang), tata letak 30 kartu di lobi pada 4 lebar, dan hasil akhir.
// Butuh `npm run dev:all` + Chrome. Argumen: `node scripts/visual/load.mjs [jumlahSiswaTotal=30] [detikMain=40]`.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const TOTAL = Number(process.argv[2] ?? 30);
const PLAY_S = Number(process.argv[3] ?? 40);
const APP_URL = process.env.APP_URL ?? 'http://localhost:5173/BeratMana-/';
const SERVER = process.env.SERVER_URL ?? 'http://localhost:8787';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`);
  if (!ok) fails++;
};
const errors = [];
const newPage = async (tag, w = 1280, h = 992) => {
  const p = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_|Failed to load resource/.test(m.text()) && errors.push(`${tag}: ${m.text()}`));
  return p;
};
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? '', sel);
const onScreen = (p, id, timeout = 12000) => p.waitForSelector(`#${id}:not([hidden])`, { timeout });
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };

/** Pasang pengukur di halaman: selisih antar frame (rAF) dan tugas panjang (>50 md). */
const probe = (p) => p.evaluate(() => {
  const w = window;
  w.__m = { d: [], long: 0, longMs: 0, last: performance.now(), on: true };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { w.__m.long++; w.__m.longMs += e.duration; })).observe({ entryTypes: ['longtask'] });
  const tick = (t) => { if (!w.__m.on) return; w.__m.d.push(t - w.__m.last); w.__m.last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
const collect = (p) => p.evaluate(() => { window.__m.on = false; const m = window.__m; return { d: m.d.slice(2), long: m.long, longMs: Math.round(m.longMs) }; });

/** Hitung pesan host:state dari frame WebSocket yang diterima halaman guru. */
function countHostFrames(p) {
  const st = { n: 0, bytes: 0, max: 0, rows: 0, all: 0, at: [] };
  p.on('websocket', (ws) => ws.on('framereceived', (f) => {
    const s = typeof f.payload === 'string' ? f.payload : f.payload.toString();
    st.all++;
    if (!s.includes('"host:state"')) return;
    st.n++; st.bytes += s.length; st.max = Math.max(st.max, s.length); st.at.push(Date.now());
    try { st.rows = Math.max(st.rows, JSON.parse(s).data.players.length); } catch { /* abaikan */ }
  }));
  return st;
}

const bots = [];
process.on('exit', () => bots.forEach((b) => b.kill()));

/* ---------- ruangan + lobi 30 siswa ---------- */
const host = await newPage('guru');
const hostFrames = countHostFrames(host);
await host.goto(APP_URL);
await host.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await host.reload();
await onScreen(host, 'screen-home');
await host.click('#btn-create');
await onScreen(host, 'screen-lobby');
await host.click('#btn-lobby-settings');
await host.click('#btn-settings-save');
await host.waitForSelector('#overlay-settings', { state: 'hidden' });
await host.waitForFunction(() => /^[A-Z2-9]{6}$/.test(document.querySelector('#lobby-code').textContent.trim()));
const code = await text(host, '#lobby-code');
console.log(`Ruangan ${code}: ${TOTAL} siswa (1 browser + ${TOTAL - 1} bot), main ${PLAY_S} dtk\n`);

const stu = await newPage('siswa', 390, 780);
await stu.goto(`${APP_URL}?room=${code}`);
await onScreen(stu, 'screen-join');
await stu.fill('#join-name', 'Siswa Browser');
await stu.click('#btn-join');
await onScreen(stu, 'screen-wait');

const botProc = spawn(process.execPath, ['--import', 'tsx', 'server/tools/bots.ts', code, '-n', String(TOTAL - 1), '-u', SERVER, '--min', '1.2', '--max', '4.5', '-a', '0.75'], { stdio: 'ignore' });
bots.push(botProc);
const tJoin = Date.now();
await host.waitForFunction((n) => document.querySelectorAll('#lobby-players li').length >= n, TOTAL, { timeout: 30000 });
check(`${TOTAL} siswa masuk lobi`, true, `${((Date.now() - tJoin) / 1000).toFixed(1)} dtk`);
await sleep(800);

/* ---------- tata letak lobi 30 kartu di 4 lebar ---------- */
for (const [w, h] of [[360, 740], [768, 1024], [1280, 992], [1920, 1080]]) {
  await host.setViewportSize({ width: w, height: h });
  await sleep(350);
  const r = await host.evaluate(() => {
    const doc = document.documentElement;
    const cards = [...document.querySelectorAll('#lobby-players li')];
    const rects = cards.map((c) => c.getBoundingClientRect());
    let overlap = 0;
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap++;
    }
    const startBtn = document.querySelector('#btn-start')?.getBoundingClientRect();
    return { n: cards.length, hOver: doc.scrollWidth > doc.clientWidth + 1, overlap, clipX: rects.filter((r) => r.right > doc.clientWidth + 1 || r.left < -1).length, startH: Math.round(startBtn?.height ?? 0) };
  });
  check(`lobi guru ${w}px: ${r.n} kartu, tanpa overflow/tumpang tindih`, !r.hOver && r.overlap === 0 && r.clipX === 0 && r.startH >= 44, JSON.stringify(r));
}
await host.setViewportSize({ width: 1280, height: 992 });

/* ---------- main ---------- */
await probe(host);
await probe(stu);
const t0 = Date.now();
await host.click('#btn-start');
await onScreen(stu, 'screen-game', 15000);
await onScreen(host, 'screen-live', 15000);
const tStartPlay = Date.now();
const stuLoop = (async () => {
  const sleepN = sleep;
  const lab = (s) => Function('return ' + s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/(\d+)\/(\d+)/g, '($1/$2)'))();
  while (Date.now() - tStartPlay < PLAY_S * 1000) {
    try {
      await stu.waitForFunction(() => { const b = document.querySelector('#btn-left'); return b && !b.disabled; }, null, { timeout: 4000 });
      const [l, r] = await stu.evaluate(() => ['#card-left', '#card-right'].map((s) => document.querySelector(s).dataset.expr));
      await stu.click(lab(l) > lab(r) ? '#btn-left' : '#btn-right');
    } catch { /* soal belum siap */ }
    await sleepN(1300);
  }
})();
const n0 = hostFrames.n;
hostFrames.rows = 0; // hitung baris hanya selama permainan (di lobi guru memang menerima semua)
const b0 = hostFrames.bytes;
await sleep(PLAY_S * 1000);
await stuLoop;
const secs = (Date.now() - tStartPlay) / 1000;
const hm = await collect(host);
const sm = await collect(stu);

const nFrames = hostFrames.n - n0;
const gaps = hostFrames.at.slice(-nFrames).map((t, i, a) => (i ? t - a[i - 1] : 0)).slice(1);
const perSec = nFrames / secs;
const avgBytes = Math.round((hostFrames.bytes - b0) / Math.max(1, nFrames));
console.log('\n— pesan ke guru —');
check('host:state ≤ 5 pesan/detik', perSec <= 5, `${perSec.toFixed(2)}/dtk (${nFrames} pesan dalam ${secs.toFixed(0)} dtk), jeda min ${Math.min(...gaps)} md`);
check('host:state membawa seluruh kelas dengan muatan wajar (≤ 64 KB/dtk)', avgBytes * perSec <= 64 * 1024, `${hostFrames.rows} baris maks, rata-rata ${avgBytes} B/pesan, terbesar ${hostFrames.max} B, ≈ ${(avgBytes * perSec / 1024).toFixed(1)} KB/dtk`);

const rep = (name, m) => {
  const d = m.d, slow = d.filter((x) => x > 33.4).length, jank = d.filter((x) => x > 100).length;
  console.log(`  ${name}: ${d.length} frame, p50 ${pct(d, 0.5).toFixed(1)} md, p95 ${pct(d, 0.95).toFixed(1)} md, maks ${Math.max(...d).toFixed(0)} md, >33 md: ${slow} (${((slow / d.length) * 100).toFixed(1)}%), >100 md: ${jank}, tugas panjang: ${m.long} (${m.longMs} md)`);
  return { slow: slow / d.length, jank };
};
console.log('\n— kelancaran (headless, tanpa GPU: batas bawah) —');
const hr = rep('layar guru', hm);
const sr = rep('layar siswa', sm);
check('layar guru: <5% frame lambat, tanpa frame >100 md berulang', hr.slow < 0.05 && hr.jank <= 3);
check('layar siswa: <5% frame lambat, tanpa frame >100 md berulang', sr.slow < 0.05 && sr.jank <= 3);

/* ---------- papan skor: semua siswa, urut ---------- */
const rows = await host.evaluate(() => [...document.querySelectorAll('#live-players li')].map((li) => ({ name: li.querySelector('.board__name')?.textContent.trim(), score: Number(li.querySelector('.board__score')?.textContent.replace(/\./g, '')) })));
check('papan skor guru: semua siswa, urut skor menurun', rows.length === hostFrames.rows && rows.every((r, i) => !i || rows[i - 1].score >= r.score), `${rows.length} baris; ${rows.slice(0, 5).map((r) => `${r.name} ${r.score}`).join(' | ')}`);

/* ---------- akhir ---------- */
await host.click('#btn-end');
await onScreen(host, 'screen-result', 12000);
await onScreen(stu, 'screen-over', 12000);
await sleep(1500);
const podium = await host.$$eval('#result-players .podium__slot:not([data-empty="true"])', (x) => x.length);
const listed = await host.evaluate(() => document.querySelectorAll('#result-players .board li, #result-players .result-list li').length);
check('layar hasil guru: podium 3 teratas', podium === 3, `${podium} slot, ${listed} baris daftar`);
check('layar hasil siswa muncul', await stu.evaluate(() => !document.querySelector('#screen-over').hidden), await text(stu, '.over-me__rank'));
check('nol error console', errors.length === 0, errors.slice(0, 3).join(' | '));

botProc.kill();
await browser.close();
console.log(fails ? `\n${fails} PEMERIKSAAN GAGAL` : '\nSEMUA LULUS');
process.exit(fails ? 1 : 0);
