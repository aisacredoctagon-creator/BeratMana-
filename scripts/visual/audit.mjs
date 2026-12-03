// Audit tata letak semua layar di 360 / 768 / 1280 / 1920: overflow, teks terpotong, tumpang tindih, target sentuh,
// dan (di 1280) nilai spacing/radius/font yang keluar dari skala 4px. Butuh `npm run dev:all`.
// Tangkapan layar ke .shots/audit-<lebar>-<layar>.png. Pemakaian: node scripts/visual/audit.mjs [lebar...]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import WebSocket from 'ws';

const APP_URL = process.env.APP_URL ?? 'http://localhost:5173/BeratMana-/';
const ORIGIN = new URL(APP_URL).origin;
const SIZES = { 360: [360, 740], 768: [768, 1024], 1280: [1280, 992], 1920: [1920, 1080] };
const widths = process.argv.slice(2).length ? process.argv.slice(2).map(Number) : [360, 768, 1280, 1920];
mkdirSync('.shots', { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const errors = [];
const issues = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? '', sel);
const onScreen = (p, id, timeout = 9000) => p.waitForSelector(`#${id}:not([hidden])`, { timeout });

async function socket(code) {
  const ws = new WebSocket(`${ORIGIN.replace(/^http/, 'ws')}/ws?room=${code}`);
  await new Promise((ok, bad) => { ws.once('open', ok); ws.once('error', bad); });
  let id = 0;
  const pending = new Map();
  ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.t === 'res') pending.get(m.id)?.(m); });
  const req = (op, data = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, op, data })); });
  return { req, close: () => ws.close() };
}
const NAMES = ['Ani', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fajar', 'Gita', 'Hadi', 'Indah', 'Joko', 'Kiki', 'Lina', 'Maximilian Alexander'];

/** Pemeriksaan DOM di dalam halaman; mengembalikan daftar temuan untuk layar aktif. */
function inPage({ mobile, deep }) {
  const vw = document.documentElement.clientWidth;
  const out = [];
  const screen = [...document.querySelectorAll('#app > [id^="screen-"]')].find((e) => !e.hidden);
  if (!screen) return ['tidak ada layar aktif'];
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('.sr-only, [hidden]'); };
  const desc = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${e.textContent ? ` "${e.textContent.trim().slice(0, 18)}"` : ''}`;
  if (document.documentElement.scrollWidth > vw + 1) out.push(`scroll horizontal dokumen (${document.documentElement.scrollWidth} > ${vw})`);
  if (screen.scrollWidth > screen.clientWidth + 1) out.push(`scroll horizontal layar (${screen.scrollWidth} > ${screen.clientWidth})`);
  const all = [...screen.querySelectorAll('*')].filter(vis);
  for (const e of all) {
    const r = e.getBoundingClientRect();
    const scroller = e.closest('.plist, .pick-grid, .sheet');
    if (!scroller && (r.right > vw + 1 || r.left < -1) && !e.closest('svg')) out.push(`di luar layar: ${desc(e)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
    if (e.children.length === 0 && e.textContent.trim() && !e.closest('svg')) {
      const s = getComputedStyle(e);
      if (r.width > 1 && e.scrollWidth > e.clientWidth + 1 && s.overflowX !== 'visible' && s.textOverflow !== 'ellipsis') out.push(`teks terpotong: ${desc(e)}`);
      if (e.scrollHeight > e.clientHeight + 2 && s.overflowY === 'hidden' && !s.webkitLineClamp && s.display !== '-webkit-box') out.push(`teks terpotong (tinggi): ${desc(e)}`);
    }
  }
  if (mobile) {
    for (const e of all.filter((x) => x.matches('button, a[href], input:not([type="radio"]):not([type="checkbox"]), select, textarea, [role="button"], label'))) {
      const r = e.getBoundingClientRect();
      if (e.matches('label') && !e.querySelector('input')) continue;
      const hit = getComputedStyle(e, '::after'); // area sentuh yang diperluas lewat ::after (mis. tombol ikon)
      const hw = hit.position === 'absolute' ? parseFloat(hit.width) || 0 : 0;
      const hh = hit.position === 'absolute' ? parseFloat(hit.height) || 0 : 0;
      if (Math.min(Math.max(r.width, hw), Math.max(r.height, hh)) < 44 - 0.5) out.push(`target sentuh kecil ${Math.round(r.width)}×${Math.round(r.height)}: ${desc(e)}`);
    }
  }
  // tumpang tindih antar daun teks / avatar / tombol (bukan yang bersarang)
  // bagian yang tersembunyi karena di-scroll/dipotong induknya tidak dihitung
  const clipped = (e, r) => { for (let p = e.parentElement; p && p !== screen.parentElement; p = p.parentElement) { const o = getComputedStyle(p); if (o.overflowY !== 'visible' || o.overflowX !== 'visible') { const q = p.getBoundingClientRect(); if (r.bottom > q.bottom + 1 || r.top < q.top - 1 || r.right > q.right + 1 || r.left < q.left - 1) return true; } } return false; };
  const leaves = all.filter((e) => !e.closest('svg') && !e.closest('.avatar-stack') && !e.matches('input[type="radio"], input[type="checkbox"]') && !clipped(e, e.getBoundingClientRect()) && (e.matches('button, .avatar, input') || (e.children.length === 0 && e.textContent.trim()))).filter((e) => !e.closest('.board__row[data-state="out"]'));
  for (let i = 0; i < leaves.length; i++) {
    const a = leaves[i].getBoundingClientRect();
    for (let j = i + 1; j < leaves.length; j++) {
      if (leaves[i].contains(leaves[j]) || leaves[j].contains(leaves[i])) continue;
      const b = leaves[j].getBoundingClientRect();
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 2 && h > 2) out.push(`tumpang tindih: ${desc(leaves[i])} × ${desc(leaves[j])} (${Math.round(w)}×${Math.round(h)})`);
    }
  }
  const sp = {};
  if (deep) {
    for (const e of all) {
      const s = getComputedStyle(e);
      const add = (k, v) => { const n = parseFloat(v); if (!Number.isFinite(n) || n === 0) return; if (Math.abs(n * 2 - Math.round(n * 2)) > 0.01 || Math.round(n) % 4 !== 0) (sp[`${k}=${Math.round(n * 10) / 10}`] ??= []).push(desc(e)); };
      for (const k of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap', 'borderTopLeftRadius']) add(k, s[k]);
      if (e.children.length === 0 && e.textContent.trim()) add('fontSize', s.fontSize);
    }
  }
  return { out: [...new Set(out)], sp };
}

async function audit(page, w, name, deep = false) {
  await page.evaluate(() => document.fonts.ready);
  await sleep(700);
  await page.screenshot({ path: `.shots/audit-${w}-${name}.png` });
  const mobile = w <= 768;
  const res = await page.evaluate(inPage, { mobile, deep: deep && w === 1280 });
  for (const m of res.out ?? res) issues.push(`[${w}] ${name}: ${m}`);
  if (res.sp && Object.keys(res.sp).length) {
    const summary = Object.entries(res.sp).map(([k, v]) => `${k}×${v.length} (${[...new Set(v)].slice(0, 2).join(' | ')})`);
    issues.push(`[${w}] ${name}: ESKALA ${summary.join('; ')}`);
  }
}

for (const w of widths) {
  const [vw, vh] = SIZES[w];
  const mk = async (tag) => {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: vw < 700, isMobile: vw < 700 });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && errors.push(`${tag}: ${m.text()}`));
    return p;
  };
  const host = await mk(`guru${w}`);
  await host.goto(APP_URL);
  await host.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await host.reload();
  await onScreen(host, 'screen-home');
  await audit(host, w, 'home', true);
  await host.click('#btn-create');
  await onScreen(host, 'screen-lobby');
  await host.click('#btn-lobby-settings');
  await host.waitForSelector('#overlay-settings:not([hidden])');
  await audit(host, w, 'setup', true);
  await host.click('#btn-settings-save');
  await host.waitForSelector('#overlay-settings', { state: 'hidden' });
  await host.waitForFunction(() => /^[A-Z2-9]{6}$/.test(document.querySelector('#lobby-code').textContent.trim()));
  const code = (await text(host, '#lobby-code')).trim();
  await audit(host, w, 'lobby-empty');
  const kids = [];
  for (const n of NAMES) { const s = await socket(code); await s.req('student:join', { code, name: n }); kids.push(s); }
  await sleep(500);
  await audit(host, w, 'lobby', true);

  const st = await mk(`siswa${w}`);
  await st.goto(`${APP_URL}?room=${code}`);
  await onScreen(st, 'screen-join');
  await audit(st, w, 'join', true);
  await st.fill('#join-name', 'Siswa Uji');
  await st.click('#btn-join');
  await onScreen(st, 'screen-wait');
  await audit(st, w, 'wait', true);
  await st.click('#screen-wait label:has(input[value="accessory"])');
  await audit(st, w, 'wait-accessory');

  await host.click('#btn-start');
  await onScreen(st, 'screen-game', 12000);
  await st.waitForFunction(() => { const b = document.querySelector('#btn-left'); return b && !b.disabled; }, null, { timeout: 9000 });
  await audit(st, w, 'game', true);
  await onScreen(host, 'screen-live');
  for (let i = 0; i < kids.length; i++) for (let no = 0; no < 3 + (i % 5); no++) await kids[i].req('student:answer', { no, side: no % 3 ? 'left' : 'right' });
  await sleep(1500);
  await audit(host, w, 'live', true);
  await host.click('#btn-end');
  await onScreen(host, 'screen-result');
  await onScreen(st, 'screen-over');
  await sleep(3800);
  await audit(host, w, 'result', true);
  await audit(st, w, 'over', true);
  kids.forEach((k) => k.close());
  await host.context().close();
  await st.context().close();
}

const real = issues.filter((m) => !m.includes('ESKALA'));
const scale = issues.filter((m) => m.includes('ESKALA'));
console.log(`\n== TEMUAN TATA LETAK (${real.length}) ==`);
real.forEach((m) => console.log(m));
console.log(`\n== NILAI DI LUAR SKALA 4px @1280 (${scale.length} layar) ==`);
scale.forEach((m) => console.log(m));
console.log(`\n== ERROR CONSOLE (${errors.length}) ==`);
errors.slice(0, 10).forEach((m) => console.log(m));
await browser.close();
process.exit(0);
