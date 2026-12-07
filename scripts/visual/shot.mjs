// Menangkap screenshot piksel-akurat dari dev server memakai Chrome yang terpasang. Butuh `npm run dev:all`.
// Hasil ke .shots/ (diabaikan git). CHROME_PATH=... untuk Chrome/Edge di lokasi lain; REDUCED=1 untuk reduced-motion.
// Pemakaian: node shot.mjs <nama> <lebar> <tinggi> [skenario]   (AUDIT=1 = cetak temuan tampilan, lihat audit-page.mjs)
//   guru : home | setup (pop-up Atur Permainan di lobi) | lobby | live | result
//   siswa: join | wait | game | game-correct | game-wrong | menu | howto | over
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import WebSocket from 'ws';
import { auditPage } from './audit-page.mjs';

const APP_URL = process.env.APP_URL ?? 'http://localhost:5173/BeratMana-/';
const ORIGIN = new URL(APP_URL).origin;
const [name = 'shot', w = '1280', h = '992', scenario = 'game'] = process.argv.slice(2);
const OUT = new URL('../../.shots/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});
const ctx = await browser.newContext({
  viewport: { width: Number(w), height: Number(h) },
  deviceScaleFactor: 1,
  hasTouch: Number(w) < 700,
  isMobile: Number(w) < 700,
  reducedMotion: process.env.REDUCED === '1' ? 'reduce' : 'no-preference',
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));

/** Koneksi WebSocket mentah (guru atau siswa tiruan). */
async function socket(code) {
  const ws = new WebSocket(`${ORIGIN.replace(/^http/, 'ws')}/ws?room=${code}`);
  await new Promise((ok, bad) => { ws.once('open', ok); ws.once('error', bad); });
  let id = 0;
  const pending = new Map();
  ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.t === 'res') pending.get(m.id)?.(m); });
  const req = (op, data = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, op, data })); });
  return { req, close: () => ws.close() };
}
async function apiRoom(settings = { difficulty: 'medium', types: ['add', 'sub', 'mul', 'div'], duration: 120 }) {
  const res = await fetch(`${ORIGIN}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ settings }) });
  return res.json();
}
/** Siswa tiruan: masuk lalu (opsional) menjawab beberapa soal agar papan skor berisi. */
async function fakeStudents(code, names) {
  const out = [];
  for (const n of names) {
    const s = await socket(code);
    await s.req('student:join', { code, name: n });
    out.push(s);
  }
  return out;
}

const evalLabel = (s) => Function('return ' + s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/(\d+)\/(\d+)/g, '($1/$2)'))();
async function answer(wrong = false) {
  const [l, r] = await page.evaluate(() => ['#card-left', '#card-right'].map((s) => document.querySelector(s).dataset.expr));
  const left = (evalLabel(l) > evalLabel(r)) !== wrong;
  await page.click(left ? '#btn-left' : '#btn-right');
}
const ready = () => page.waitForFunction(() => { const b = document.querySelector('#btn-left'); return b && !b.disabled && !document.querySelector('#screen-game').hidden; }, null, { timeout: 9000 });

await page.goto(APP_URL);
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });

const HOST = ['home', 'setup', 'lobby', 'live', 'result'];
if (HOST.includes(scenario)) {
  await page.reload();
  await page.waitForSelector('#screen-home:not([hidden])');
  if (scenario !== 'home') {
    await page.click('#btn-create');
    await page.waitForSelector('#screen-lobby:not([hidden])');
    await page.click('#btn-lobby-settings');
    await page.waitForSelector('#overlay-settings:not([hidden])');
  }
  if (scenario !== 'home' && scenario !== 'setup') {
    await page.click('#btn-settings-save');
    await page.waitForSelector('#overlay-settings', { state: 'hidden' });
    await page.waitForFunction(() => /^[A-Z2-9]{6}$/.test(document.querySelector('#lobby-code').textContent.trim()));
    const code = (await page.textContent('#lobby-code')).trim();
    const kids = await fakeStudents(code, ['Ani', 'Budi', 'Citra', 'Dewi', 'Eko']);
    await page.waitForTimeout(600);
    if (scenario !== 'lobby') {
      await page.click('#btn-start');
      await page.waitForSelector('#screen-live:not([hidden])');
      await page.waitForTimeout(3300);
      // jawaban acak (tidak harus benar) supaya papan berisi skor berbeda
      for (let i = 0; i < kids.length; i++) for (let no = 0; no < (5 - i) * 2; no++) { await kids[i].req('student:answer', { no, side: no % 3 ? 'left' : 'right' }); await new Promise((r) => setTimeout(r, 160)); }
      await page.waitForTimeout(1200);
      if (scenario === 'result') {
        await page.click('#btn-end');
        await page.waitForSelector('#screen-result:not([hidden])');
      }
    }
  }
} else {
  const { code, hostToken } = await apiRoom();
  const host = await socket(code);
  await host.req('host:restore', { code, hostToken });
  await fakeStudents(code, ['Ani', 'Budi']);
  await page.goto(`${APP_URL}?room=${code}`);
  await page.waitForSelector('#screen-join:not([hidden])');
  if (scenario !== 'join') {
    await page.fill('#join-name', 'Citra');
    await page.click('#btn-join');
    await page.waitForSelector('#screen-wait:not([hidden])');
    if (scenario === 'howto') await page.click('#btn-howto');
  }
  if (!['join', 'wait', 'howto'].includes(scenario)) {
    await host.req('host:start');
    await ready();
    if (scenario === 'game-correct' || scenario === 'game-wrong') {
      await answer(scenario === 'game-wrong');
      await page.waitForTimeout(500);
    } else if (scenario === 'menu') {
      await page.keyboard.press('p');
      await page.waitForTimeout(400);
    } else if (scenario === 'over') {
      for (let i = 0; i < 4; i++) {
        await ready();
        await answer(i === 2);
        await page.waitForTimeout(1500);
      }
      await host.req('host:end');
      await page.waitForSelector('#screen-over:not([hidden])');
      await page.waitForTimeout(700);
    }
  }
}
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(Number(process.env.SETTLE ?? 500));
// AUDIT=1: cetak temuan tampilan (scroll horizontal, terpotong, tumpang tindih, area sentuh < 44px) sebagai JSON
if (process.env.AUDIT === '1') console.log('AUDIT', JSON.stringify(await page.evaluate(`(${auditPage.toString()})()`)));
await page.screenshot({ path: `${OUT}${name}.png` });
console.log('ok', `${OUT}${name}.png`);
await browser.close();
process.exit(0);
