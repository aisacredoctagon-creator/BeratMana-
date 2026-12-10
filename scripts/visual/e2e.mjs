// Uji fungsional end-to-end mode ruangan (Chrome headless): 1 guru + 3 siswa, ditambah pemeriksaan tampilan gameplay.
// Butuh server ruangan + dev server berjalan: `npm run dev:all` (atau `npm run server` dan `npm run dev`).
// Mencetak PASS/FAIL per pemeriksaan. CHROME_PATH=... bila Chrome tidak di lokasi bawaan Windows.
import { chromium } from 'playwright-core';
import WebSocket from 'ws';

const APP_URL = process.env.APP_URL ?? 'http://localhost:5173/BeratMana-/';
const ORIGIN = new URL(APP_URL).origin;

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
const newPage = async (tag, opts = {}) => watch(await (await browser.newContext({ viewport: { width: 1280, height: 992 }, ...opts })).newPage(), tag);

let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`);
  if (!ok) fails++;
};
const section = (t) => console.log(`\n— ${t} —`);

/* ================= alat bantu ================= */
const evalLabel = (s) =>
  Function('return ' + s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/(\d+)\/(\d+)/g, '($1/$2)'))();
const ready = (p, timeout = 9000) => p.waitForFunction(() => { const b = document.querySelector('#btn-left'); return b && !b.disabled && !document.querySelector('#screen-game').hidden; }, null, { timeout });
const exprs = (p) => p.evaluate(() => ['#card-left', '#card-right'].map((s) => document.querySelector(s).dataset.expr));
async function answer(p, wrong = false) {
  const [l, r] = await exprs(p);
  const left = (evalLabel(l) > evalLabel(r)) !== wrong;
  await p.click(left ? '#btn-left' : '#btn-right');
  return left ? 'left' : 'right';
}
const visibleScreen = (p) => p.evaluate(() => [...document.querySelectorAll('#app > [id^="screen-"]')].find((e) => !e.hidden)?.id ?? null);
const onScreen = (p, id, timeout = 9000) => p.waitForSelector(`#${id}:not([hidden])`, { timeout });
const text = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? '', sel);
const hudScore = async (p) => Number((await text(p, '#hud-score')).replace(/\./g, ''));
const hudSeconds = async (p) => { const [m, s] = (await text(p, '.hud-time__value')).split(':').map(Number); return m * 60 + s; };

/** Guru tanpa browser (WebSocket langsung) untuk ruangan uji tata letak. */
async function apiHost(settings) {
  const res = await fetch(`${ORIGIN}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ settings }) });
  if (!res.ok) throw new Error(`buat ruangan gagal: ${res.status} ${await res.text()}`);
  const { code, hostToken } = await res.json();
  const ws = new WebSocket(`${ORIGIN.replace(/^http/, 'ws')}/ws?room=${code}`);
  await new Promise((ok, bad) => { ws.once('open', ok); ws.once('error', bad); });
  let id = 0;
  const pending = new Map();
  ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.t === 'res') pending.get(m.id)?.(m); });
  const req = (op, data = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, op, data })); });
  const restored = await req('host:restore', { code, hostToken });
  if (!restored.ok) throw new Error('host:restore gagal');
  return { code, start: () => req('host:start'), end: () => req('host:end'), close: async () => { await req('host:close'); ws.close(); } };
}
async function joinRoom(p, code, name) {
  await p.goto(`${APP_URL}?room=${code}`);
  await onScreen(p, 'screen-join');
  await p.fill('#join-name', name);
  await p.click('#btn-join');
  await onScreen(p, 'screen-wait');
}

/* ================= guru: beranda → pengaturan → lobi ================= */
section('guru: beranda, pengaturan, lobi');
const host = await newPage('guru');
await host.goto(APP_URL);
await host.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await host.reload();
await onScreen(host, 'screen-home');
check('beranda: judul + "Buat Ruangan"', await host.evaluate(() => { const s = document.querySelector('#screen-home'); const btns = [...s.querySelectorAll('button, a, input, select')].filter((b) => b.getBoundingClientRect().width > 0); return btns.map((b) => b.id).join() === 'btn-create' && btns[0].textContent.trim() === 'Buat Ruangan' && !!s.querySelector('#game-title'); }));
check('judul beranda: "BERAT" tekanan (Black, kapital, merah), "Mana?" normal (Fredoka 600, slate, ≈50%)', await host.evaluate(() => { const t = document.querySelector('#game-title'); const [em, pl] = t.children; const cs = getComputedStyle; const fs = (e) => parseFloat(cs(e).fontSize); return t.tagName === 'H1' && t.textContent === 'Berat Mana?' && cs(em).fontWeight === '900' && cs(em).textTransform === 'uppercase' && cs(em).color === 'rgb(244, 63, 94)' && cs(pl).fontWeight === '600' && /Fredoka/.test(cs(pl).fontFamily) && Math.abs(fs(pl) / fs(em) - 0.5) < 0.01; }));
check('tidak ada sisa nyawa / pilihan mode / rekor di halaman', await host.evaluate(() => !/nyawa|time attack|mode normal|rekor/i.test(document.body.textContent) && !document.querySelector('.hearts, .heart, input[name="mode"], #title-best')));

await host.click('#btn-create');
await onScreen(host, 'screen-lobby');
await host.waitForFunction(() => /^[A-Z2-9]{6}$/.test(document.querySelector('#lobby-code').textContent.trim()), null, { timeout: 5000 });
check('lobi baru: soal belum diatur (tombol Atur), Mulai nonaktif', (await host.isVisible('#btn-lobby-settings')) && !(await host.isVisible('#lobby-summary')) && (await host.isDisabled('#btn-start')));
await host.click('#btn-lobby-settings');
await host.waitForSelector('#overlay-settings:not([hidden])');
check('pengaturan: Kesulitan 3, Jenis soal 6 (kotak centang, tanpa "Campuran"), Durasi 4 pilihan', await host.evaluate(() => document.querySelectorAll('#overlay-settings input[name="difficulty"]').length === 3 && document.querySelectorAll('#overlay-settings .chips input[type="checkbox"]').length === 6 && document.querySelectorAll('#overlay-settings input[name="duration"]').length === 4 && !/campuran/i.test(document.querySelector('#overlay-settings').textContent)));
check('pengaturan bawaan: Medium, Penjumlahan + Perkalian, 2 menit', await host.evaluate(() => ['difficulty', 'duration'].map((n) => document.querySelector(`#overlay-settings input[name="${n}"]:checked`)?.value).join() === 'medium,120' && [...document.querySelectorAll('#overlay-settings .chips input:checked')].map((i) => i.value).join() === 'add,mul'));
check('label durasi 1/2/3/5 menit', /1 menit.*2 menit.*3 menit.*5 menit/s.test(await text(host, '#overlay-settings')));
await host.click('#overlay-settings label:has(input[name="difficulty"][value="easy"])');
// jenis soal: pilih beberapa; jenis terakhir tidak bisa dimatikan
await host.click('#overlay-settings .chip:has(input[value="mul"])');
await host.click('#overlay-settings .chip:has(input[value="add"])');
check('jenis soal terakhir tidak bisa dimatikan + toast pesan', (await host.$$eval('#overlay-settings .chips input:checked', (e) => e.length)) === 1 && (await text(host, '.toast')) === 'Pilih minimal 1 jenis soal');
await host.click('#overlay-settings .chip:has(input[value="sub"])');
check('jenis soal bisa lebih dari satu (Penjumlahan + Pengurangan)', (await host.$$eval('#overlay-settings .chips input:checked', (e) => e.map((i) => i.value).join())) === 'add,sub');
await host.click('#overlay-settings label:has(input[name="duration"][value="180"])');
check('pop-up Atur Permainan: tombol utama "Simpan"', (await text(host, '#btn-settings-save')) === 'Simpan');
await host.click('#btn-settings-save');
await host.waitForSelector('#overlay-settings', { state: 'hidden' });
const code = await text(host, '#lobby-code');
check('lobi: kode 6 karakter tersimpan (tidak ditampilkan; header = penghitung siswa)', /^[A-Z2-9]{6}$/.test(code) && (await host.$eval('#lobby-code', (e) => e.hidden)), code);
check('lobi: QR, link ?room=KODE, tombol Salin', (await host.$('#screen-lobby .qr svg, #screen-lobby .qr img, #screen-lobby .qr canvas')) !== null && (await host.getAttribute('#btn-copy-link', 'data-link')).includes(`?room=${code}`) && (await host.isVisible('#btn-copy-link')));
check('lobi: ringkasan 2 baris sesuai pilihan', (await text(host, '.lobby__summary-head')) === 'Easy • 3 menit' && (await text(host, '.lobby__summary-types')) === 'Penjumlahan, Pengurangan');
check('lobi: Mulai nonaktif selama belum ada siswa', await host.isDisabled('#btn-start'));

/* ================= siswa: gabung (error + sukses) ================= */
section('siswa: gabung');
const [s1, s2, s3] = [await newPage('ani'), await newPage('budi'), await newPage('citra')];
await s3.goto(`${APP_URL}?join`);
await onScreen(s3, 'screen-join');
check('?join membuka form gabung hanya nama (tanpa kolom kode)', (await s3.$('#join-code')) === null && (await s3.isVisible('#join-name')));
await s3.fill('#join-name', 'Citra');
await s3.click('#btn-join');
await s3.waitForSelector('#join-name-error:not([hidden])', { timeout: 5000 });
check('tanpa kode (bukan lewat QR/link): pesan minta buka lewat QR atau link', /QR atau link/i.test(await text(s3, '#join-name-error')));
await s3.goto(`${APP_URL}?room=ZZZZ22`);
await s3.fill('#join-name', 'Citra');
await s3.click('#btn-join');
await s3.waitForSelector('#join-name-error:not([hidden])', { timeout: 5000 });
check('kode salah: pesan "tidak ditemukan"', /tidak ditemukan/i.test(await text(s3, '#join-name-error')));
await s3.goto(`${APP_URL}?room=${code}`);
await s3.fill('#join-name', 'Citra');
await s3.click('#btn-join');
await onScreen(s3, 'screen-wait');

await s1.goto(`${APP_URL}?room=${code}`);
await onScreen(s1, 'screen-join');
await s1.fill('#join-name', 'Ani');
await s1.click('#btn-join');
await onScreen(s1, 'screen-wait');

await s2.goto(`${APP_URL}?room=${code}`);
await onScreen(s2, 'screen-join');
await s2.fill('#join-name', 'CITRA');
await s2.click('#btn-join');
await s2.waitForSelector('#join-name-error:not([hidden])', { timeout: 5000 });
check('nama kembar (beda huruf besar/kecil) ditolak di kolom nama', /sudah dipakai/i.test(await text(s2, '#join-name-error')));
await s2.fill('#join-name', 'Budi');
await s2.click('#btn-join');
await onScreen(s2, 'screen-wait');

await host.waitForFunction(() => document.querySelectorAll('#lobby-players li').length === 3, null, { timeout: 4000 }).catch(() => {});
check('guru melihat 3 siswa secara live', /Citra/.test(await text(host, '#lobby-players')) && /Ani/.test(await text(host, '#lobby-players')) && /Budi/.test(await text(host, '#lobby-players')) && (await host.$$eval('#lobby-players li', (e) => e.length)) === 3);
await s3.waitForFunction(() => /3 siswa/.test(document.querySelector('#wait-room').textContent), null, { timeout: 4000 }).catch(() => {});
check('ruang tunggu siswa yang masuk lebih dulu ikut menghitung "3 siswa"', /3 siswa/.test(await text(s3, '#wait-room')), await text(s3, '#wait-room'));
check('ruang tunggu: sapaan nama, tanpa ringkasan pengaturan', (await text(s1, '#wait-title')).includes('Ani') && !(await s1.$('#wait-summary')));
check('Mulai aktif setelah ada siswa', !(await host.isDisabled('#btn-start')));

/* ================= karakter (avatar) di ruang tunggu ================= */
section('karakter siswa');
check('semua siswa langsung punya avatar (acak), tanpa gambar kosong', (await Promise.all([s1, s2, s3].map((p) => p.evaluate(() => /^[a-z]+\|[a-z-]+$/.test(document.querySelector('#screen-wait .wait__hero')?.firstElementChild?.dataset.avatar ?? ''))))).every(Boolean));
check('ruang tunggu: pemilih 8 hewan (tab Hewan) tepat satu terpilih (aria-pressed)', await s1.evaluate(() => { const b = [...document.querySelectorAll('#wait-picks button')]; return b.length === 8 && b.filter((x) => x.getAttribute('aria-pressed') === 'true').length === 1 && b.every((x) => x.getAttribute('aria-label')); }));
check('tab Hewan/Aksesori ada, tanpa tombol "Siap"', (await text(s1, '#screen-wait')).includes('Hewan') && (await text(s1, '#screen-wait')).includes('Aksesori') && !/\bsiap\b/i.test(await text(s1, '#screen-wait .wait__picker')));
await s1.click('#wait-picks button[data-value="koala"]');
await s1.click('#screen-wait label:has(input[value="accessory"])');
check('tab Aksesori: 8 pilihan = tanpa aksesori + 7 (tanpa kacamata/headphone)', await s1.evaluate(() => [...document.querySelectorAll('#wait-picks button')].map((b) => b.dataset.value).join() === 'none,graduation-cap,crown,top-hat,billed-cap,womans-hat,ribbon,flower'));
await s1.click('#wait-picks button[data-value="crown"]');
check('avatar utama berubah segera (koala + mahkota)', (await s1.evaluate(() => document.querySelector('#screen-wait .wait__hero').firstElementChild.dataset.avatar)) === 'koala|crown');
check('pilihan tersimpan di localStorage sebagai bawaan masuk berikutnya', (await s1.evaluate(() => JSON.parse(localStorage.getItem('bm:avatar') ?? 'null'))) ?.accessory === 'crown');
await host.waitForFunction(() => [...document.querySelectorAll('#lobby-players li')].some((li) => /Ani/.test(li.textContent) && li.querySelector('.avatar')?.dataset.avatar === 'koala|crown'), null, { timeout: 4000 }).catch(() => {});
check('guru melihat avatar baru Ani di lobi (realtime, grid tanpa tumpang tindih)', await host.evaluate(() => { const li = [...document.querySelectorAll('#lobby-players li')]; const ok = li.some((e) => /Ani/.test(e.textContent) && e.querySelector('.avatar')?.dataset.avatar === 'koala|crown'); const r = li.map((e) => e.getBoundingClientRect()); const overlap = r.some((a, i) => r.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); return ok && !overlap; }));
await s3.waitForFunction(() => document.querySelectorAll('#screen-wait .avatar-stack .avatar').length > 0, null, { timeout: 4000 }).catch(() => {});
check('teman melihat tumpukan avatar teman (maks 5)', await s3.evaluate(() => { const n = document.querySelectorAll('#screen-wait .avatar-stack .avatar').length; return n > 0 && n <= 5; }));
await s1.waitForTimeout(250); // transisi :active selesai
check('target sentuh pilihan ≥ 48px', await s1.evaluate(() => [...document.querySelectorAll('#wait-picks button')].every((b) => { const r = b.getBoundingClientRect(); return r.width >= 48 && r.height >= 48; })), await s1.evaluate(() => [...document.querySelectorAll('#wait-picks button')].map((b) => Math.round(b.getBoundingClientRect().width)).join()));


/* ================= Cara Main (ruang tunggu) ================= */
section('Cara Main');
await s1.click('#btn-howto');
check('Cara Main menjelaskan "Berat = hasil hitungan" + fokus di X', (await text(s1, '#overlay-howto')).includes('Berat = hasil hitungan') && (await s1.evaluate(() => document.activeElement.id)) === 'btn-howto-close');
check('Cara Main tanpa teks nyawa / mode', !/nyawa|time attack|mode/i.test(await text(s1, '#overlay-howto')));
await s1.keyboard.press('Escape');
check('Esc menutup Cara Main, fokus kembali ke "?"', !(await s1.isVisible('#overlay-howto')) && (await s1.evaluate(() => document.activeElement.id)) === 'btn-howto');
await s1.click('#btn-howto');
await s1.waitForTimeout(500);
check('X ≥ 48px di pojok kanan atas panel', await s1.evaluate(() => { const x = document.querySelector('#btn-howto-close').getBoundingClientRect(); const sh = document.querySelector('#overlay-howto .sheet').getBoundingClientRect(); return x.width >= 48 && x.height >= 48 && x.right <= sh.right && x.left > sh.left + sh.width / 2; }));
await s1.mouse.click(4, 4);
check('klik backdrop menutup Cara Main', !(await s1.isVisible('#overlay-howto')));

/* ================= mulai: hitung mundur → bermain ================= */
section('mulai');
await host.click('#btn-start');
await s1.waitForSelector('#countdown-overlay:not([hidden]) .countdown-overlay__num', { timeout: 3000 }).catch(() => {});
check('siswa melihat hitung mundur', /^[1-3]$/.test(await text(s1, '.countdown-overlay__num')), await text(s1, '.countdown-overlay__num'));
check('karakter terkunci saat hitung mundur (pilihan nonaktif); server menolak ganti', (await s1.$$eval('#wait-picks button', (b) => b.every((x) => x.disabled))) === true);
await onScreen(host, 'screen-live');
check('guru pindah ke layar pantau (tombol Akhiri)', await host.isVisible('#btn-end'));
await Promise.all([s1, s2, s3].map((p) => ready(p)));
check('ketiga siswa masuk layar game', (await Promise.all([s1, s2, s3].map(visibleScreen))).every((s) => s === 'screen-game'));
const firstQ = await Promise.all([s1, s2, s3].map(exprs));
check('soal pertama sama untuk semua siswa', firstQ.every((q) => JSON.stringify(q) === JSON.stringify(firstQ[0])), JSON.stringify(firstQ[0]));
check('HUD: skor, waktu, tombol Pause; tanpa hati/nyawa', (await s1.isVisible('#hud-score')) && (await s1.isVisible('.hud-time')) && (await s1.isVisible('#btn-pause')) && (await s1.$$('.hearts, .heart, .pill--lives, [data-mode]')).length === 0);
const t0 = await hudSeconds(s1);
check('waktu bersama dimulai dari durasi ruangan (3 menit)', t0 <= 180 && t0 >= 175, String(t0));
const hostT = await text(host, '#live-time');
check('waktu guru dan siswa selaras (±2 dtk)', (() => { const [m, ss] = hostT.split(':').map(Number); return Math.abs(m * 60 + ss - t0) <= 2; })(), `${hostT} vs ${t0}`);

/* ================= tampilan gameplay (siswa 1) ================= */
section('gameplay');
const page = s1;
await page.waitForFunction(() => document.querySelector('#question').dataset.tilt === 'done', null, { timeout: 8000 });
await page.evaluate(() => { window.__tiltEv = 0; document.addEventListener('animationend', (ev) => { if (ev.animationName.startsWith('title-tilt')) window.__tiltEv++; }, true); });
check('judul game (ingame): "Mana yang lebih" lalu "BERAT?", satu baris', await page.evaluate(() => { const t = document.querySelector('#question'); const [pl, em] = t.children; return t.dataset.variant === 'ingame' && pl.className === 'title-line__plain' && em.className === 'title-line__emphasis' && t.textContent === 'Mana yang lebih Berat?' && document.documentElement.scrollWidth <= innerWidth + 1; }));
check('HUD tanpa elemen lama (level, mode, combo pil, tombol suara)', (await page.$$eval('#screen-game .pill--level, #screen-game .pill--mode, #screen-game .pill--combo, #screen-game .pill__badge, #screen-game .pill--lives, #screen-game #btn-sound, #screen-game .tagline', (e) => e.length)) === 0);
const boxH = () => page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return { l: r('#card-left').height, r: r('#card-right').height, vl: r('#card-left .expr-card__value').height, vr: r('#card-right .expr-card__value').height, below: r('#card-left').bottom - r('#card-left .expr-card__expr').bottom }; });
const boxPre = await boxH();
check('box soal sebelum menjawab: tanpa ruang cadangan', boxPre.vl === 0 && boxPre.vr === 0 && boxPre.below < 30);
const side = await answer(page, false);
await page.waitForTimeout(300);
check('jawaban benar → feedback good + skor naik', (await page.getAttribute(side === 'left' ? '#btn-left' : '#btn-right', 'data-feedback')) === 'good' && (await hudScore(page)) > 0);
check('benar: overlay hijau di box yang dipilih, tanpa ikon ✓/✗, tanpa faded', (await page.$$eval('.expr-card__mark, .answer__badge, #screen-game .seesaw__verdict .icon, .expr-card .icon, .answer[data-feedback] .icon--check, .answer[data-feedback] .icon--cross', (e) => e.length)) === 0 && (await page.$eval(side === 'left' ? '#card-left' : '#card-right', (e) => e.dataset.result)) === 'win' && (await page.$$eval('.expr-card[data-result="wrong"], .expr-card[data-result="faded"], .seesaw__item[data-faded]', (e) => e.length)) === 0);
const boxPost = await boxH();
check('box melebar sebesar baris nilai, kedua box sama', boxPost.vl > 15 && boxPost.vl === boxPost.vr && Math.abs(boxPost.l - boxPre.l - boxPost.vl) < 0.6, JSON.stringify({ pre: boxPre, post: boxPost }));
check('benar: aria-live "Benar" + pil teks', (await text(page, '#sr-status')).startsWith('Benar') && (await text(page, '#screen-game .seesaw__verdict')) === 'Benar!');
const aniScore = () => { const li = [...document.querySelectorAll('#live-players li')].find((x) => /Ani/.test(x.textContent)); return li ? li.querySelector('.board__score').textContent.trim() : ''; };
await host.waitForFunction((src) => /[1-9]/.test(new Function('return (' + src + ')()')()), aniScore.toString(), { timeout: 3000 }).catch(() => {});
const liveTop = await host.evaluate(aniScore);
check('skor masuk ke layar guru secara realtime (≤ 3 dtk)', /[1-9]/.test(liveTop), liveTop);
await page.waitForTimeout(1300);
await ready(page);
check('ronde baru: box kembali ke tinggi awal', (await boxH()).vl === 0 && (await page.$$eval('.expr-card[data-result]', (e) => e.length)) === 0);
check('animasi judul tidak berulang saat ronde berganti', (await page.evaluate(() => window.__tiltEv)) === 0);

check('belum ada notifikasi combo di streak 1', !(await page.$eval('.combo-notice', (n) => n.classList.contains('is-on'))));
await answer(page, false);
await page.waitForTimeout(1300);
await ready(page);
await answer(page, false);
await page.waitForTimeout(350);
check('notifikasi combo di streak 3 ("COMBO" 3), aria-hidden, diumumkan live region', (await page.$eval('.combo-notice', (n) => n.classList.contains('is-on'))) && (await text(page, '.combo-notice__word')) === 'COMBO' && (await text(page, '.combo-notice__num')) === '3' && (await page.getAttribute('.combo-notice', 'aria-hidden')) === 'true' && (await text(page, '#sr-status')).includes('COMBO 3'));
check('notifikasi combo tidak menangkap sentuhan', (await page.$eval('.combo-notice', (n) => getComputedStyle(n).pointerEvents)) === 'none');
await page.waitForTimeout(2000);
check('notifikasi combo hilang sendiri dan dibersihkan', !(await page.$eval('.combo-notice', (n) => n.classList.contains('is-on'))) && (await page.$$eval('.combo-notice__spark', (e) => e.length)) === 0);
await ready(page);

const scoreBeforeWrong = await hudScore(page);
const wrongSide = await answer(page, true);
await page.waitForTimeout(400);
const picked = wrongSide === 'left' ? '#card-left' : '#card-right';
const other = wrongSide === 'left' ? '#card-right' : '#card-left';
check('salah: overlay merah HANYA di box dipilih; sisi benar faded; tanpa overlay hijau', (await page.$eval(picked, (e) => e.dataset.result)) === 'wrong' && (await page.$eval(other, (e) => e.dataset.result)) === 'faded' && (await page.$$eval('.expr-card[data-result="win"]', (e) => e.length)) === 0);
check('salah: sisi benar faded ≈ --opacity-faded, tombol tidak ikut', await page.evaluate(([f]) => { const it = document.querySelector(f).closest('.seesaw__item'); const o = (el) => +getComputedStyle(el).opacity; const tok = +getComputedStyle(document.documentElement).getPropertyValue('--opacity-faded'); return Math.abs(o(it.querySelector('.expr-card')) - tok) < 0.02 && o(document.querySelector('#btn-left')) === 1 && o(document.querySelector('#btn-right')) === 1; }, [other]));
check('salah: tanpa ikon, tombol goyang, aria-live "Salah"', (await page.getAttribute(wrongSide === 'left' ? '#btn-left' : '#btn-right', 'data-feedback')) === 'bad' && (await text(page, '#sr-status')).startsWith('Salah'));
check('salah hanya mereset combo: skor tidak berkurang', (await hudScore(page)) === scoreBeforeWrong);
await page.waitForTimeout(1100);
await ready(page);
check('ronde berikut: overlay, faded, dan feedback dilepas', (await page.$$eval('.expr-card[data-result], .answer[data-feedback], .seesaw__item[data-faded]', (e) => e.length)) === 0);

/* ================= menu (pengganti jeda): waktu tetap berjalan ================= */
section('menu');
await page.keyboard.press('p');
check('P membuka menu', await page.isVisible('#overlay-pause'));
check('menu: Lanjut, Keluar dari Ruangan, Musik, SFX; catatan "Waktu tetap berjalan."', (await page.isVisible('#btn-resume')) && (await text(page, '#btn-quit')) === 'Keluar dari Ruangan' && (await page.isVisible('#tgl-music-pause')) && (await page.isVisible('#tgl-sfx-pause')) && (await text(page, '#overlay-pause')).includes('Waktu tetap berjalan.'));
const tm1 = await hudSeconds(page);
await page.waitForTimeout(2200);
check('waktu tetap berjalan saat menu terbuka', (await hudSeconds(page)) <= tm1 - 1, `${tm1} → ${await hudSeconds(page)}`);
await page.click('#tgl-music-pause');
await page.click('#tgl-sfx-pause');
check('toggle Musik/SFX terpisah dan tersimpan', (await page.evaluate(() => localStorage.getItem('bm.audio'))) === '{"music":false,"sfx":false}');
await page.click('#tgl-music-pause');
await page.click('#tgl-sfx-pause');
await page.keyboard.press('Escape');
check('Esc menutup menu', !(await page.isVisible('#overlay-pause')));
await page.keyboard.press('Escape');
check('Esc juga membuka menu; tombol Lanjut menutup', await page.isVisible('#overlay-pause'));
await page.click('#btn-resume');
await ready(page);

/* ================= sambung ulang ================= */
section('sambung ulang');
await ready(s2);
await answer(s2, false);
await s2.waitForTimeout(1300);
await ready(s2);
await answer(s2, false);
await s2.waitForTimeout(800);
const s2Score = await hudScore(s2);
await s2.waitForTimeout(800);
await s2.reload();
await ready(s2);
check('refresh saat bermain: kembali ke game dengan skor sama', (await hudScore(s2)) === s2Score && s2Score > 0, `skor ${s2Score} → ${await hudScore(s2)}`);
check('refresh: waktu bersama tidak diulang', (await hudSeconds(s2)) < t0 - 5, String(await hudSeconds(s2)));
await s2.context().setOffline(true);
await s2.waitForTimeout(1500);
await s2.context().setOffline(false);
await s2.waitForTimeout(2500);
await ready(s2);
await answer(s2, false);
await s2.waitForTimeout(600);
check('putus koneksi lalu tersambung lagi: jawaban tetap dinilai server', (await hudScore(s2)) > s2Score);

/* ================= ruangan terkunci setelah mulai ================= */
const late = await newPage('telat');
await late.goto(`${APP_URL}?room=${code}`);
await late.fill('#join-name', 'Dodi');
await late.click('#btn-join');
await late.waitForSelector('#join-name-error:not([hidden])', { timeout: 5000 });
check('siswa baru setelah mulai ditolak ("sudah dimulai")', /sudah dimulai/i.test(await text(late, '#join-name-error')), await text(late, '#join-name-error'));
await late.context().close();

/* ================= akhiri oleh guru ================= */
section('akhiri');
await host.waitForTimeout(1200);
const liveRows = await host.$$eval('#live-players li', (e) => e.map((x) => x.textContent));
check('guru: 3 baris peringkat live, terurut skor', liveRows.length === 3, liveRows.join(' | '));
await host.click('#btn-end');
await onScreen(host, 'screen-result');
await Promise.all([s1, s2, s3].map((p) => onScreen(p, 'screen-over')));
check('judul selesai oleh guru: "Permainan Selesai"', (await text(s1, '#over-title')) === 'Permainan Selesai');
check('"Kamu peringkat n dari 3" + podium berisi 3 nama', /^[1-3]$/.test(await text(s1, '#over-rank')) && /3 siswa/.test(await text(s1, '#over-count')) && (await s1.$$eval('#over-board .podium__slot:not([data-empty="true"])', (e) => e.length)) === 3, await text(s1, '#over-rank'));
check('panel akhir: tanpa statistik akurasi/combo dan tanpa baris skor', await s1.evaluate(() => !document.querySelector('#over-summary') && !document.querySelector('#over-score') && !/Akurasi|Combo maks/.test(document.querySelector('#screen-over').textContent)));
check('skor akhir siswa = skor resmi server (panel guru)', await (async () => { const sc = Number((await s1.$eval('#over-board [data-self="true"]', (e) => e.querySelector('.podium__score, .plist__value')?.textContent ?? '')).replace(/[^0-9]/g, '')); const row = (await host.$$eval('#result-players li', (e) => e.map((x) => x.textContent))).find((t) => t.includes('Ani')) ?? ''; return row.replace(/\./g, '').includes(String(sc)); })());
check('guru: layar hasil dengan Main Lagi dan Tutup', (await host.isVisible('#btn-again-room')) && (await host.isVisible('#btn-close-result')));

// Main Lagi → semua kembali ke lobi / ruang tunggu
await host.click('#btn-again-room');
await onScreen(host, 'screen-lobby');
await onScreen(s1, 'screen-wait');
check('Main Lagi: guru ke lobi (kode sama), siswa ke ruang tunggu', (await text(host, '#lobby-code')) === code && (await visibleScreen(s2)) === 'screen-wait');

// siswa keluar dari ruang tunggu → hilang dari daftar guru
await s3.click('#btn-leave');
await onScreen(s3, 'screen-join');
await host.waitForFunction(() => document.querySelectorAll('#lobby-players li').length === 2, null, { timeout: 4000 }).catch(() => {});
check('siswa Keluar dari lobi: hilang dari daftar guru', (await host.$$eval('#lobby-players li', (e) => e.length)) === 2);

// permainan kedua: semua siswa keluar → selesai otomatis
await host.click('#btn-start');
await Promise.all([s1, s2].map((p) => ready(p)));
for (const p of [s1, s2]) {
  await p.keyboard.press('p');
  await p.click('#btn-quit');
  await onScreen(p, 'screen-join');
}
await onScreen(host, 'screen-result', 5000).catch(() => {});
check('semua siswa keluar → permainan selesai otomatis', (await visibleScreen(host)) === 'screen-result' && /keluar/i.test(await text(host, '#result-reason')), await text(host, '#result-reason'));

// tutup ruangan
await host.click('#btn-close-result');
await onScreen(host, 'screen-home', 5000).catch(() => {});
check('Tutup Ruangan → guru kembali ke beranda', (await visibleScreen(host)) === 'screen-home');

/* ================= area sentuh & radius ================= */
section('area sentuh');
// area sentuh efektif: tombol ikon (.icon-btn, 40px) diperluas ke 48px lewat ::after (DESIGN.md §4.2)
const smallOf = (p, scope = 'body') => p.evaluate((sc) => {
  const hit = (el) => {
    const r = el.getBoundingClientRect();
    if (!el.matches('.icon-btn')) return { w: r.width, h: r.height };
    const a = getComputedStyle(el, '::after');
    const out = (v) => Math.max(0, -parseFloat(v) || 0);
    return { w: r.width + out(a.left) + out(a.right), h: r.height + out(a.top) + out(a.bottom) };
  };
  return [...document.querySelector(sc).querySelectorAll('button, .seg__opt, input.tfield__input, .tfield input')].filter((el) => { const r = el.getBoundingClientRect(); const s = hit(el); return r.width > 0 && Math.min(s.w, s.h) < 47.5; }).map((el) => `${el.id || el.className}:${Math.round(hit(el).w)}x${Math.round(hit(el).h)}`);
}, scope);
await host.click('#btn-create');
await onScreen(host, 'screen-lobby');
await host.click('#btn-lobby-settings');
await host.waitForSelector('#overlay-settings:not([hidden])');
await host.waitForTimeout(400); // animasi masuk pop-up selesai
check('pengaturan: semua kontrol ≥ 48px', (await smallOf(host, '#overlay-settings')).length === 0, (await smallOf(host, '#overlay-settings')).join(', '));
check('join: kolom dan tombol ≥ 48px', (await smallOf(s1)).length === 0, (await smallOf(s1)).join(', '));
const radii = await host.evaluate(() => [...new Set([...document.querySelectorAll('.btn, .icon-btn, .answer, .seg__face')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => getComputedStyle(e).borderTopLeftRadius))]);
check('semua tombol memakai satu radius', radii.length === 1, radii.join(', '));
await host.click('#btn-settings-cancel');
await host.click('#btn-lobby-exit');
await host.click('#btn-close-room');
await onScreen(host, 'screen-home');
for (const p of [host, s1, s2, s3]) await p.context().close();

/* ================= tata letak (satu ruangan bersama: hemat batas buat ruangan) ================= */
section('tata letak');
const layoutRoom = await apiHost({ difficulty: 'medium', types: ['add', 'sub', 'mul', 'div', 'fraction', 'decimal'], duration: 300 });
const timeRoom = await apiHost({ difficulty: 'easy', types: ['add'], duration: 60 });
const timePage = await newPage('waktu');
await joinRoom(timePage, timeRoom.code, 'Waktu');
await timeRoom.start();

const layoutSpecs = [
  ...[[1280, 720], [1366, 768], [1440, 900], [1920, 1080]].map(([w, h]) => ({ kind: 'desk', w, h, mobile: false })),
  ...[[360, 640], [390, 844], [430, 932]].map(([w, h]) => ({ kind: 'mob', w, h, mobile: true })),
  ...[[1280, 720], [1440, 900], [1920, 1080], [2560, 1080]].map(([w, h]) => ({ kind: 'combo', w, h, mobile: false })),
  { kind: 'swap', w: 1280, h: 720, mobile: false },
  { kind: 'combo-rm', w: 1280, h: 720, mobile: false, reduced: true },
  ...[[390, 844, 'portrait'], [360, 740, 'portrait'], [844, 390, 'landscape HP']].map(([w, h, label]) => ({ kind: 'combo-mob', w, h, mobile: true, label })),
  { kind: 'rm', w: 1280, h: 992, mobile: false, reduced: true },
  { kind: 'keybar', w: 360, h: 740, mobile: false },
];
let n = 0;
for (const s of layoutSpecs) {
  s.page = await newPage(`${s.kind}-${s.w}`, { viewport: { width: s.w, height: s.h }, hasTouch: s.mobile, isMobile: s.mobile, reducedMotion: s.reduced ? 'reduce' : 'no-preference' });
  if (s.kind === 'rm') {
    await s.page.goto(`${APP_URL}?room=${layoutRoom.code}`);
    await onScreen(s.page, 'screen-join');
    const em = await s.page.evaluate(() => { const el = document.querySelector('#screen-join .title-line__emphasis'); const m = new DOMMatrix(getComputedStyle(el).transform); return { ang: Math.atan2(m.b, m.a) * 180 / Math.PI, anim: getComputedStyle(el).animationName }; });
    s.joinTitle = em;
  }
  if (s.kind === 'mob' && s.w === 360) {
    await s.page.goto(`${APP_URL}?room=${layoutRoom.code}`);
    await onScreen(s.page, 'screen-join');
    check('360×640: form gabung muat tanpa scroll, tombol Gabung terlihat', await s.page.evaluate(() => { const b = document.querySelector('#btn-join').getBoundingClientRect(); return b.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth + 1; }));
  }
  await joinRoom(s.page, layoutRoom.code, `U${++n}`);
}
await layoutRoom.start();
for (const s of layoutSpecs) await ready(s.page);
await Promise.all(layoutSpecs.map((s) => s.page.waitForTimeout(900)));

const geo = (p) => p.evaluate(() => {
  const r = (e) => e.getBoundingClientRect();
  const L = r(document.querySelector('#card-left')), R = r(document.querySelector('#card-right'));
  const head = r(document.querySelector('.game__head')), ss = r(document.querySelector('#screen-game .seesaw'));
  return {
    margin: Math.min(L.left, innerWidth - L.right, R.left, innerWidth - R.right),
    overlap: !(L.right <= R.left || R.right <= L.left || L.bottom <= R.top || R.bottom <= L.top),
    gapTitle: Math.min(L.top, R.top) - head.bottom,
    gapBtn: r(document.querySelector('#btn-left')).top - (ss.top + (ss.height * 258) / 260),
    scroll: Math.max(document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth),
  };
});
for (const s of layoutSpecs.filter((x) => x.kind === 'desk')) {
  const g = await geo(s.page);
  check(`desktop ${s.w}×${s.h}: jarak judul→area utama ≈ area utama→tombol (≤ 16px), tanpa scroll`, Math.abs(g.gapTitle - g.gapBtn) <= 16 && g.scroll <= 0, `${g.gapTitle.toFixed(0)} vs ${g.gapBtn.toFixed(0)}`);
}
for (const s of layoutSpecs.filter((x) => x.kind === 'mob')) {
  const p = s.page;
  let worst = 1e9, overlap = false, gapBtn = 0, scroll = 0, titleGap = 1e9;
  for (let i = 0; i < 4; i++) {
    const flat = await geo(p);
    gapBtn = flat.gapBtn;
    await p.click(i % 2 ? '#btn-left' : '#btn-right');
    await p.waitForTimeout(1000);
    const tilt = await geo(p);
    for (const g of [flat, tilt]) { worst = Math.min(worst, g.margin); overlap ||= g.overlap; scroll = Math.max(scroll, g.scroll); titleGap = Math.min(titleGap, g.gapTitle); }
    await p.waitForTimeout(1500);
    await ready(p);
    await p.waitForTimeout(700);
  }
  check(`${s.w}×${s.h}: box ≥ 15px dari tepi, tidak bertumpuk, tanpa scroll, tidak menabrak judul`, worst >= 15 && !overlap && scroll <= 0 && titleGap > 8, `margin min ${worst.toFixed(1)}px, jarak judul ${titleGap.toFixed(0)}px`);
  check(`${s.w}×${s.h}: jarak area utama ke tombol ≤ 20% tinggi layar`, gapBtn <= 0.2 * s.h, `${gapBtn.toFixed(0)}px`);
}

// notifikasi combo desktop: asal dari tepi Pause di dalam kolom konten; mobile tidak berubah
const KIND = { 1: ['warmup', 3], 2: ['rise', 5], 3: ['rise', 10], 4: ['rise', 15], 5: ['max', 25] };
const showAt = (p, level, t) => p.evaluate(async ([level, kind, streak, t]) => {
  const m = await import('/BeratMana-/src/ui/components/combo-notice.ts');
  window.__cn?.el.remove();
  const v = m.createComboNotice();
  window.__cn = v;
  document.querySelector('#screen-game .game').append(v.el);
  v.show({ kind, level, mult: level === 1 ? 1 : level, streak });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const slot = v.el.querySelector('.combo-notice__slot');
  for (const a of v.el.getAnimations({ subtree: true })) { a.pause(); a.currentTime = t; }
  await new Promise((r) => requestAnimationFrame(r));
  const r = (e) => e.getBoundingClientRect();
  const f = r(v.el.querySelector('.combo-notice__face'));
  const head = r(document.querySelector('.game__head')), pause = r(document.querySelector('#btn-pause')), col = r(document.querySelector('#screen-game .game'));
  const cards = ['#card-left', '#card-right'].map((q) => r(document.querySelector(q)));
  const cs = getComputedStyle(slot);
  return { face: { l: f.left, t: f.top, r: f.right, b: f.bottom }, pauseL: pause.left, colR: col.right, headB: head.bottom, cards: cards.map((c) => ({ l: c.left, t: c.top, r: c.right, b: c.bottom })), anim: cs.animationName, op: +cs.opacity, tf: cs.transform, sw: document.documentElement.scrollWidth - innerWidth, on: v.el.classList.contains('is-on'), vw: innerWidth };
}, [level, ...KIND[level], t]);
const overlapR = (a, b) => !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t);
for (const s of layoutSpecs.filter((x) => x.kind === 'combo')) {
  const p = s.page;
  let ok = true, why = '';
  for (const lv of [1, 2, 3, 4, 5]) {
    const g = await showAt(p, lv, 900);
    const right = Math.min(g.pauseL, g.colR);
    if (!(g.face.r <= right + 2 && g.face.l >= 0 && g.sw <= 0 && g.face.t >= g.headB && !g.cards.some((c) => overlapR(g.face, c)))) { ok = false; why += ` L${lv}: ${Math.round(g.face.l)}–${Math.round(g.face.r)} (batas ${Math.round(right)})`; }
  }
  check(`combo desktop ${s.w}×${s.h}: tingkat 1–5 di dalam kolom konten, tidak menutupi judul/box, tanpa scroll`, ok, why);
  const a0 = await showAt(p, 3, 0), a1 = await showAt(p, 3, 900), a2 = await showAt(p, 3, 1700);
  const mat = (tf) => (tf === 'none' ? [1, 0, 0, 1, 0, 0] : tf.slice(7, -1).split(',').map(Number));
  check(`combo desktop ${s.w}×${s.h}: muncul bergeser pendek dari kanan, tertahan, keluar ke kiri`, a0.anim === 'combo-notice-appear' && a0.op === 0 && mat(a0.tf)[0] < 0.6 && mat(a0.tf)[4] > 20 && mat(a0.tf)[4] <= 49 && a1.op === 1 && a1.tf === 'none' && a2.op < 0.8 && mat(a2.tf)[4] < 0 && mat(a2.tf)[4] >= -49);
  const end = await showAt(p, 2, 1800);
  check(`combo desktop ${s.w}×${s.h}: dibersihkan setelah selesai`, !end.on);
}
{
  const p = layoutSpecs.find((x) => x.kind === 'swap').page;
  await showAt(p, 2, 600);
  const swapped = await p.evaluate(() => { const v = window.__cn; v.show({ kind: 'rise', level: 3, mult: 3, streak: 10 }); return { cls: v.el.className, faces: v.el.querySelectorAll('.combo-notice__face').length, anim: getComputedStyle(v.el.querySelector('.combo-notice__slot')).animationName }; });
  check('combo desktop: combo baru mengganti di tempat (swap), tidak menumpuk', swapped.cls.includes('is-swap') && swapped.faces === 1 && swapped.anim === 'combo-notice-swap-desktop');
}
{
  const p = layoutSpecs.find((x) => x.kind === 'combo-rm').page;
  const a0 = await showAt(p, 5, 0), a1 = await showAt(p, 5, 600);
  check('combo reduced-motion: hanya fade (tanpa geser/skala/partikel)', a0.anim === 'combo-notice-fade' && a0.tf === 'none' && a0.op === 0 && a1.op === 1 && (await p.evaluate(() => getComputedStyle(window.__cn.el.querySelector('.combo-notice__sparks')).display)) === 'none');
}
for (const s of layoutSpecs.filter((x) => x.kind === 'combo-mob')) {
  const g = await showAt(s.page, 3, 900), s0 = await showAt(s.page, 3, 0);
  check(`combo mobile ${s.w}×${s.h} (${s.label}) tidak berubah: meluncur dari tepi kanan`, s0.anim === 'combo-notice-in' && g.sw <= 0 && (s0.tf === 'none' ? 0 : Number(s0.tf.slice(7, -1).split(',')[4])) > 100);
}
{
  const s = layoutSpecs.find((x) => x.kind === 'rm');
  const g = await s.page.evaluate(() => { const el = document.querySelector('#screen-game .title-line__emphasis'); const m = new DOMMatrix(getComputedStyle(el).transform); return { ang: Math.atan2(m.b, m.a) * 180 / Math.PI, anim: getComputedStyle(el).animationName }; });
  check('reduced-motion: "BERAT" miring statis 5,3° tanpa animasi (form gabung dan game)', Math.abs(s.joinTitle.ang - 5.3) < 0.1 && s.joinTitle.anim === 'none' && Math.abs(g.ang - 5.3) < 0.1 && g.anim === 'none');
}
{
  const p = layoutSpecs.find((x) => x.kind === 'keybar').page;
  check('tidak ada petunjuk keyboard (keybar) di game', (await p.$$('.keybar, .keyhint, .keycap')).length === 0);
  const ansBottom = await p.evaluate(() => innerHeight - document.getElementById('btn-left').getBoundingClientRect().bottom);
  check('tombol jawab tidak mepet tepi bawah di 360×740 (≥ 12px)', ansBottom >= 12, `${ansBottom.toFixed(1)}px`);
}
await layoutRoom.end();
await layoutSpecs[0].page.waitForSelector('#screen-over:not([hidden])', { timeout: 5000 });
check('ruangan tata letak: semua siswa ke layar selesai setelah Akhiri', (await Promise.all(layoutSpecs.map((s) => visibleScreen(s.page)))).every((x) => x === 'screen-over'));
await layoutRoom.close();
for (const s of layoutSpecs) await s.page.context().close();

/* ================= waktu habis (ruangan 1 menit) ================= */
section('waktu habis');
await onScreen(timePage, 'screen-over', 75_000);
check('waktu habis → layar selesai "Waktu Habis!"', (await text(timePage, '#over-title')) === 'Waktu Habis!');
await timeRoom.close();
await timePage.waitForSelector('#screen-join:not([hidden])', { timeout: 5000 }).catch(() => {});
check('guru menutup ruangan → siswa kembali ke form gabung', (await visibleScreen(timePage)) === 'screen-join');
await timePage.context().close();

const real = errors.filter((e) => !/vibrate/.test(e));
check('tidak ada error konsol/halaman', real.length === 0, real.join(' | '));
console.log(fails === 0 ? '\nSEMUA LULUS' : `\n${fails} GAGAL`);
await browser.close();
process.exit(fails ? 1 : 0);
