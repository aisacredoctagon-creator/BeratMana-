// Uji ketahanan: siswa refresh / tab baru dengan nama sama, guru refresh saat bermain, dan pesan error (kode salah, nama kembar,
// sudah dimulai). Butuh `npm run dev:all` + Chrome. Mencetak PASS/FAIL; keluar dengan kode 1 bila ada yang gagal.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const APP_URL = process.env.APP_URL ?? 'http://localhost:5173/BeratMana-/';
const SERVER = process.env.SERVER_URL ?? 'http://localhost:8787';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`);
  if (!ok) fails++;
};
const section = (t) => console.log(`\n— ${t} —`);
const newPage = async (tag) => {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 992 } })).newPage();
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_|Failed to load resource/.test(m.text()) && errors.push(`${tag}: ${m.text()}`));
  return p;
};
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? '', sel);
const onScreen = (p, id, timeout = 9000) => p.waitForSelector(`#${id}:not([hidden])`, { timeout });
const lobbyCount = (p) => p.evaluate(() => document.querySelectorAll('#lobby-players li').length);
const evalLabel = (s) => Function('return ' + s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/(\d+)\/(\d+)/g, '($1/$2)'))();
async function answerRight(p) {
  await p.waitForFunction(() => { const b = document.querySelector('#btn-left'); return b && !b.disabled; }, null, { timeout: 9000 });
  const [l, r] = await p.evaluate(() => ['#card-left', '#card-right'].map((s) => document.querySelector(s).dataset.expr));
  await p.click(evalLabel(l) > evalLabel(r) ? '#btn-left' : '#btn-right');
  await sleep(1500);
}
const score = async (p) => Number((await text(p, '#hud-score')).replace(/\./g, ''));
const bots = [];
const startBots = (code, n, extra = []) => bots.push(spawn(process.execPath, ['--import', 'tsx', 'server/tools/bots.ts', code, '-n', String(n), '-u', SERVER, ...extra], { stdio: 'ignore' }));
process.on('exit', () => bots.forEach((b) => b.kill()));

async function join(p, code, name) {
  await p.goto(`${APP_URL}?room=${code}`);
  await onScreen(p, 'screen-join');
  await p.fill('#join-name', name);
  await p.click('#btn-join');
}
const fieldError = async (p) => p.evaluate(() => [...document.querySelectorAll('#screen-join .tfield__error, #screen-join [role="alert"], .toast')].map((e) => e.textContent.trim()).filter(Boolean).join(' | '));

/* ================= lobi ================= */
section('siswa di lobi: refresh, tab baru, nama kembar, kode salah');
const host = await newPage('guru');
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

let a = await newPage('siswa-A');
await join(a, code, 'Ani');
await onScreen(a, 'screen-wait');
await host.waitForFunction(() => document.querySelectorAll('#lobby-players li').length === 1);
await a.reload();
await onScreen(a, 'screen-wait');
await sleep(800);
check('refresh di lobi: kembali ke ruang tunggu dengan nama sama', /Ani/.test(await text(a, '#wait-title')));
check('refresh di lobi: guru tetap melihat 1 siswa (tanpa kembar)', (await lobbyCount(host)) === 1, String(await lobbyCount(host)));

await a.context().close(); // tab ditutup: token hilang
await sleep(500);
const b = await newPage('siswa-B');
await join(b, code, 'Ani');
await onScreen(b, 'screen-wait');
await sleep(800);
check('tab baru, nama sama, siswa lama terputus: masuk lagi', /Ani/.test(await text(b, '#wait-title')));
check('guru tetap melihat 1 siswa', (await lobbyCount(host)) === 1, String(await lobbyCount(host)));

const c = await newPage('siswa-C');
await join(c, code, 'ani');
await sleep(800);
const dupMsg = await fieldError(c);
check('nama kembar (siswa lama online): ditolak dengan pesan singkat', (await c.evaluate(() => !document.querySelector('#screen-join').hidden)) && /sudah dipakai/.test(dupMsg) && dupMsg.length <= 60, dupMsg);
const d = await newPage('siswa-D');
await join(d, 'ZZZZZZ', 'Budi');
await sleep(800);
const badMsg = await fieldError(d);
check('kode salah: pesan singkat', /tidak ditemukan/.test(badMsg) && badMsg.length <= 60, badMsg);
await c.context().close();
await d.context().close();

/* ================= bermain ================= */
section('siswa saat bermain: refresh dan ambil alih dengan nama');
startBots(code, 3, ['--min', '0.5', '--max', '1.2', '-a', '0.8', '--prefix', 'B']);
await host.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 4, null, { timeout: 15000 });
await host.click('#btn-start');
await onScreen(b, 'screen-game', 12000);
await answerRight(b);
await answerRight(b);
const before = await score(b);
check('siswa B sudah punya skor', before > 0, String(before));
await b.reload();
await onScreen(b, 'screen-game', 12000);
await sleep(800);
check('refresh saat bermain: skor tetap', (await score(b)) === before, `${before} → ${await score(b)}`);

await b.context().close(); // token hilang saat bermain
await sleep(600);
const e = await newPage('siswa-E');
await join(e, code, 'ANI');
await onScreen(e, 'screen-game', 12000);
await sleep(800);
check('tab baru + nama sama saat bermain: kembali ke game dengan skor sama', (await score(e)) === before, `${before} → ${await score(e)}`);
const f = await newPage('siswa-F');
await join(f, code, 'Zed');
await sleep(800);
const lockMsg = await fieldError(f);
check('siswa baru saat bermain: "sudah dimulai", pesan singkat', /sudah dimulai/.test(lockMsg) && lockMsg.length <= 60, lockMsg);
await f.context().close();

/* ================= guru refresh ================= */
section('guru refresh saat bermain');
await onScreen(host, 'screen-live');
await sleep(2500);
const timeBefore = await text(host, '#live-time');
const rowsBefore = await host.evaluate(() => document.querySelectorAll('#live-players li').length);
await host.reload();
await onScreen(host, 'screen-live', 12000);
await sleep(1200);
const timeAfter = await text(host, '#live-time');
const toSec = (t) => { const [m, s] = t.split(':').map(Number); return m * 60 + s; };
check('refresh guru: kembali ke papan skor dengan baris peringkat', (await host.evaluate(() => document.querySelectorAll('#live-players li').length)) >= Math.min(rowsBefore, 1), `${rowsBefore} baris sebelum`);
check('refresh guru: waktu tidak diulang (terus berjalan)', toSec(timeAfter) <= toSec(timeBefore) && toSec(timeBefore) - toSec(timeAfter)<= 3, `${timeBefore} → ${timeAfter}`);
await answerRight(e);
await sleep(1200);
const aniScore = () => Number([...document.querySelectorAll('#live-players li')].find((li) => /Ani/.test(li.textContent))?.querySelector('.board__score')?.textContent.replace(/\./g, '') ?? -1);
check('setelah refresh guru, skor siswa tetap masuk papan', (await host.evaluate(aniScore)) > before - 1, String(await host.evaluate(aniScore)));
check('siswa tidak terganggu saat guru refresh (masih di game)', await e.evaluate(() => !document.querySelector('#screen-game').hidden));

section('guru refresh di layar hasil dan lobi (Main Lagi)');
await host.click('#btn-end');
await onScreen(host, 'screen-result');
await host.reload();
await onScreen(host, 'screen-result', 12000);
await sleep(1500);
check('refresh guru di layar hasil: podium kembali', (await host.$$eval('#result-players .podium__slot:not([data-empty="true"])', (x) => x.length)) >= 3);
await host.click('#btn-again-room');
await onScreen(host, 'screen-lobby');
await host.reload();
await onScreen(host, 'screen-lobby', 12000);
await sleep(800);
check('refresh guru di lobi: kode sama + siswa tetap', (await text(host, '#lobby-code')) === code && (await lobbyCount(host)) >= 1, `${await lobbyCount(host)} siswa`);

bots.forEach((x) => x.kill());
check('nol error console', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(fails ? `\n${fails} PEMERIKSAAN GAGAL` : '\nSEMUA LULUS');
process.exit(fails ? 1 : 0);
