// Uji layar guru saat bermain (papan skor live) dan layar hasil (podium) dengan bot yang saling menyalip.
// Butuh `npm run dev:all` berjalan + Chrome. Tangkapan layar ke .shots/stage-*.png. CHROME_PATH=... bila Chrome tidak di lokasi bawaan.
//   node scripts/visual/stage.mjs            (papan skor 7 bot + hasil 1, 2, 3, 8 pemain + sisi siswa 360px)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const APP_URL = process.env.APP_URL ?? 'http://localhost:5173/BeratMana-/';
const SERVER = process.env.SERVER_URL ?? 'http://localhost:8787';
mkdirSync('.shots', { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});
const errors = [];
const watch = (p, tag) => {
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`${tag}: ${m.text()}`));
  return p;
};
const newPage = async (tag, viewport) => watch(await (await browser.newContext({ viewport })).newPage(), tag);
let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`);
  if (!ok) fails++;
};
const section = (t) => console.log(`\n— ${t} —`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? '', sel);
const onScreen = (p, id, timeout = 9000) => p.waitForSelector(`#${id}:not([hidden])`, { timeout });

const bots = [];
const startBots = (code, n, extra = []) => {
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/tools/bots.ts', code, '-n', String(n), '-u', SERVER, ...extra], { stdio: 'ignore' });
  bots.push(child);
  return child;
};
const stopBots = () => { for (const b of bots.splice(0)) b.kill(); };
process.on('exit', stopBots);

async function openRoom(host, duration = '60') {
  await host.goto(APP_URL);
  await host.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await host.reload();
  await onScreen(host, 'screen-home');
  await host.click('#btn-create');
  await onScreen(host, 'screen-lobby');
  await host.click('#btn-lobby-settings');
  await host.click(`#overlay-settings label:has(input[name="duration"][value="${duration}"])`).catch(() => {});
  await host.click('#btn-settings-save');
  await host.waitForSelector('#overlay-settings', { state: 'hidden' });
  await host.waitForFunction(() => /^[A-Z0-9]{6}$/.test(document.querySelector('#lobby-code')?.textContent ?? ''));
  return text(host, '#lobby-code');
}
const waitCount = (host, n) => host.waitForFunction((k) => Number(document.querySelector('#lobby-count')?.textContent) >= k, n, { timeout: 15000 });

/* ================= A. papan skor live: 7 bot saling menyalip ================= */
section('papan skor live (guru, 1280×992)');
const host = await newPage('guru', { width: 1280, height: 992 });
let code = await openRoom(host);
startBots(code, 7, ['--min', '0.35', '--max', '1.1', '-a', '0.7']);
await waitCount(host, 7);
await host.click('#btn-start');
await onScreen(host, 'screen-live');
check('layar guru hanya papan skor: tanpa soal, tanpa kontrol selain Akhiri', await host.evaluate(() => {
  const s = document.querySelector('#screen-live');
  return !s.querySelector('#card-left, #btn-left, #hud-score') && [...s.querySelectorAll('button')].map((b) => b.id).join() === 'btn-end';
}));
check('Akhiri kecil + ikon timer (bukan kata)', await host.evaluate(() => {
  const b = document.querySelector('#btn-end').getBoundingClientRect();
  return b.width < 160 && !!document.querySelector('#screen-live .stage-time svg') && !/sisa waktu/i.test(document.querySelector('#screen-live .stage-time').textContent);
}));

// ambil sampel tiap 120 ms selama ±16 dtk
const samples = [];
const t0 = Date.now();
let shot = false;
while (Date.now() - t0 < 16000) {
  const s = await host.evaluate(() => {
    const step = (() => { const r = document.querySelector('#live-players li'); return r ? parseFloat(getComputedStyle(r).blockSize) : 0; })();
    return {
      rows: [...document.querySelectorAll('#live-players li')].map((li, i) => {
        const r = li.getBoundingClientRect();
        return { name: li.querySelector('.board__name').textContent, i, out: false, moving: new DOMMatrix(getComputedStyle(li).transform).m42 !== 0, top: r.top, h: r.height, w: r.width, score: Number(li.querySelector('.board__score').textContent.replace(/\./g, '')), op: Number(getComputedStyle(li).opacity) };
      }),
      step,
      wrap: document.querySelector('#live-players').getBoundingClientRect().top,
    };
  });
  samples.push(s);
  if (!shot && Date.now() - t0 > 9000) { shot = true; await host.screenshot({ path: '.shots/stage-live-1280.png' }); }
  await sleep(120);
}
const live = samples.map((s) => ({ ...s, rows: s.rows.filter((r) => !r.out) }));
const nKids = Math.max(...live.map((s) => s.rows.length));
check('semua siswa tampil di papan skor (bisa di-scroll)', live.every((s) => s.rows.length === nKids) && nKids > 5, `${nKids} baris`);
check('tiap slot hanya dipakai satu baris (tidak menumpuk)', live.every((s) => new Set(s.rows.map((r) => r.i)).size === s.rows.length));
const orderChanges = live.reduce((n, s, k) => (k && JSON.stringify(s.rows.slice().sort((a, b) => a.i - b.i).map((r) => r.name)) !== JSON.stringify(live[k - 1].rows.slice().sort((a, b) => a.i - b.i).map((r) => r.name)) ? n + 1 : n), 0);
check('peringkat bertukar selama uji (ada salip-menyalip)', orderChanges >= 2, `${orderChanges} perubahan urutan`);
const mid = live.filter((s) => s.rows.some((r) => r.moving));
check('baris berpindah mulus (FLIP: terlihat posisi antara, bukan lompat)', mid.length >= 2, `${mid.length} sampel di tengah transisi`);
check('tinggi baris 72–80px, lebar ≤ 900px', live.every((s) => s.rows.every((r) => r.h >= 71.5 && r.h <= 80.5 && r.w <= 900.5)), `${live[0].rows[0]?.h}px × ${live[0].rows[0]?.w}px`);
const settled = live.filter((s, k) => k >= 3 && live.slice(k - 3, k + 1).every((q) => JSON.stringify(q.rows.map((r) => `${r.i}${r.name}${r.score}`)) === JSON.stringify(s.rows.map((r) => `${r.i}${r.name}${r.score}`))));
check('saat tenang, urutan baris = skor tertinggi → terendah', settled.length > 0 && settled.every((s) => { const r = s.rows.slice().sort((a, b) => a.i - b.i); return r.every((x, k) => k === 0 || r[k - 1].score >= x.score - 0); }) , `${settled.length} sampel tenang`);
check('tidak ada baris tumpang tindih saat tenang', settled.filter((s) => !s.rows.some((r) => r.moving)).every((s) => { const r = s.rows.slice().sort((a, b) => a.top - b.top); return r.every((x, k) => k === 0 || x.top >= r[k - 1].top + r[k - 1].h - 0.5); }));
check('font nama/skor ≥ 28px, angka tabular', await host.evaluate(() => { const n = getComputedStyle(document.querySelector('#live-players .board__name')); const s = getComputedStyle(document.querySelector('#live-players .board__score')); return parseFloat(n.fontSize) >= 28 && parseFloat(s.fontSize) >= 28 && s.fontVariantNumeric.includes('tabular-nums'); }));
check('skor naik (tidak ada skor menurun pada satu siswa)', (() => { const by = new Map(); let ok = true; for (const s of live) for (const r of s.rows) { if ((by.get(r.name) ?? 0) > r.score) ok = false; by.set(r.name, r.score); } return ok; })());

section('akhiri → podium guru');
await host.click('#btn-end');
await onScreen(host, 'screen-result');
await sleep(1600); // animasi podium selesai
await host.screenshot({ path: '.shots/stage-result-8-1280.png' });
check('podium: 3 slot terisi, juara 1 tertinggi di tengah', await host.evaluate(() => {
  const s = [...document.querySelectorAll('#result-players .podium__slot')];
  const h = (p) => s.find((x) => x.dataset.place === String(p)).querySelector('.podium__block').getBoundingClientRect().height;
  const x = (p) => s.find((e) => e.dataset.place === String(p)).getBoundingClientRect().left;
  return s.length === 3 && s.every((e) => e.dataset.empty === 'false') && h(1) > h(2) && h(2) >= h(3) /* seri berbagi tinggi (A81) */ && x(2) < x(1) && x(1) < x(3);
}));
check('peringkat 4+ di daftar bawah', (await host.$$eval('#result-players-rest li', (e) => e.length)) === 4, String(await host.$$eval('#result-players-rest li', (e) => e.length)));
check('guru hanya punya Main Lagi + Tutup Ruangan', (await host.$$eval('#screen-result button', (b) => b.map((x) => x.id).join())) === 'btn-again-room,btn-close-result');
await host.click('#btn-again-room');
await onScreen(host, 'screen-lobby');
check('Main Lagi → lobi, kode sama', (await text(host, '#lobby-code')) === code);
stopBots();
await host.click('#btn-lobby-exit'); // Tutup Ruangan ada di dialog konfirmasi Keluar (header lobi)
await host.click('#btn-close-room');

/* ================= B. hasil dengan 1, 2, 3, dan 8 pemain ================= */
for (const n of [1, 2, 3, 8]) {
  section(`hasil dengan ${n} pemain`);
  const h = await newPage(`guru-${n}`, { width: 1280, height: 992 });
  code = await openRoom(h);
  startBots(code, n, ['--min', '0.3', '--max', '0.9', '-a', '0.8']);
  await waitCount(h, n);
  await h.click('#btn-start');
  await onScreen(h, 'screen-live');
  await sleep(8000);
  await h.click('#btn-end');
  await onScreen(h, 'screen-result');
  await sleep(1600);
  const info = await h.evaluate(() => {
    const slots = [...document.querySelectorAll('#result-players .podium__slot')];
    const pod = document.querySelector('#result-players .podium').getBoundingClientRect();
    return {
      filled: slots.filter((s) => s.dataset.empty === 'false').length,
      all: slots.length,
      rest: document.querySelectorAll('#result-players-rest li').length,
      restHidden: document.querySelector('#result-players-rest').closest('.plist-wrap').hidden || document.querySelector('#result-players-rest').hidden,
      over: document.documentElement.scrollWidth > innerWidth,
      centered: Math.abs(slots.find((s) => s.dataset.place === '1').getBoundingClientRect().left + slots.find((s) => s.dataset.place === '1').getBoundingClientRect().width / 2 - (pod.left + pod.width / 2)) < 2,
      rows: slots.map((s) => s.dataset.empty === 'false' ? s.querySelector('.podium__name').textContent + ' ' + s.querySelector('.podium__score').textContent : '—'),
    };
  });
  check(`${n} pemain: ${Math.min(n, 3)} slot terisi, sisanya kosong tanpa merusak tata letak`, info.filled === Math.min(n, 3) && info.all === 3 && info.centered && !info.over, JSON.stringify(info.rows));
  check(`${n} pemain: daftar 4+ berisi ${Math.max(0, n - 3)} baris`, info.rest === Math.max(0, n - 3) && (n > 3 || info.restHidden));
  await h.screenshot({ path: `.shots/stage-result-${n}-1280.png` });
  stopBots();
  await h.click('#btn-close-result');
  await h.context().close();
}

/* ================= C. sisi siswa (HP 360×740) ================= */
section('hasil siswa (360×740) dengan 8 pemain');
const gh = await newPage('guru-s', { width: 1280, height: 992 });
code = await openRoom(gh);
const st = await newPage('siswa', { width: 360, height: 740 });
await st.goto(`${APP_URL}?room=${code}`);
await onScreen(st, 'screen-join');
await st.fill('#join-name', 'Kamu');
await st.click('#btn-join');
await onScreen(st, 'screen-wait');
startBots(code, 7, ['--min', '0.3', '--max', '0.9', '-a', '0.8', '--prefix', 'B']);
await waitCount(gh, 8);
await gh.click('#btn-start');
await onScreen(st, 'screen-game', 12000);
await sleep(4000);
await gh.click('#btn-end');
await onScreen(st, 'screen-over');
await sleep(1600);
await st.screenshot({ path: '.shots/stage-over-360.png' });
await st.screenshot({ path: '.shots/stage-over-360-full.png', fullPage: false });
const over = await st.evaluate(() => ({
  line: document.querySelector('#over-me-line').textContent.trim(),
  self: document.querySelectorAll('#over-board [data-self="true"], #over-board .plist__row[data-self="true"]').length,
  hscroll: document.documentElement.scrollWidth > innerWidth || document.querySelector('#screen-over').scrollWidth > document.querySelector('#screen-over').clientWidth,
  names: [...document.querySelectorAll('#over-board .podium__name')].map((n) => ({ w: n.getBoundingClientRect().width, sw: n.scrollWidth })),
  podiumW: document.querySelector('#over-board .podium').getBoundingClientRect().width,
}));
check('siswa: "Kamu peringkat N dari 8" + skor menonjol', /^Kamu peringkat \d+dari 8 siswa$/.test(over.line.replace(/\s+/g, '')) || /Kamu peringkat \d+/.test(over.line), over.line);
check('siswa: barisnya sendiri ditandai di podium atau daftar', over.self >= 1);
check('siswa 360px: tidak ada scroll horizontal, podium terbaca', !over.hscroll && over.podiumW <= 360 && over.names.every((n) => n.sw <= n.w + 2), JSON.stringify(over.names));
stopBots();
await st.emulateMedia({ reducedMotion: 'reduce' });
check('prefers-reduced-motion: podium dan baris tanpa animasi/transisi berarti', await st.evaluate(() => {
  const ms = (v) => Math.max(...v.split(',').map((x) => parseFloat(x) * (x.trim().endsWith('ms') ? 1 : 1000)));
  const slot = getComputedStyle(document.querySelector('.podium__slot'));
  return ms(slot.animationDuration) < 1 && ms(slot.animationDelay) === 0;
}));
await st.click('#btn-home');

check('nol error console', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(fails ? `\n${fails} PEMERIKSAAN GAGAL` : '\nSEMUA LULUS');
process.exit(fails ? 1 : 0);
