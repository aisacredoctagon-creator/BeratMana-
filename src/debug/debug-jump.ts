/*
 * Panel debug (HANYA dev server; tidak ikut build produksi): lompat ke state layar mana pun dengan kode dari
 * daftar nama layar (G1–G5 guru, S1–S6 siswa). Buka dengan `?debug` di URL; tombol ` (backtick) atau tombol
 * "Debug" di pojok membuka/mengecilkan panel. Selama dan setelah lompat, panel mengecil supaya layar tidak tertutup.
 *
 * Cara kerja: halaman dimuat ulang bersih (sesi guru/siswa dihapus), lalu alur ASLI dijalankan otomatis: klik tombol
 * yang sama seperti pengguna, ditambah guru/siswa tiruan lewat WebSocket ke server ruangan (seperti shot.mjs).
 * Jadi yang tampil adalah state sungguhan, bukan tiruan. Butuh `npm run dev:all`.
 */
import '../styles/debug.css';
import { createRoom, serverBase } from '../net/client';
import { hostSession, studentSession } from '../net/session-store';

interface State {
  code: string;
  label: string;
  role: 'host' | 'student';
  /** detik ruangan (60 untuk state yang menunggu waktu habis) */
  duration?: number;
}

const STATES: readonly State[] = [
  { code: 'G1', label: 'Beranda', role: 'host' },
  { code: 'G2', label: 'Atur Permainan', role: 'host' },
  { code: 'G3a', label: 'Lobi guru – kosong', role: 'host' },
  { code: 'G3b', label: 'Lobi guru – terisi', role: 'host' },
  { code: 'G4a', label: 'Papan skor – hitung mundur', role: 'host' },
  { code: 'G4b', label: 'Papan skor – bermain', role: 'host' },
  { code: 'G5', label: 'Hasil akhir guru', role: 'host' },
  { code: 'S1', label: 'Gabung ruangan', role: 'student' },
  { code: 'S1a', label: 'Gabung – pesan error', role: 'student' },
  { code: 'S2a', label: 'Ruang tunggu – tab Hewan', role: 'student' },
  { code: 'S2b', label: 'Ruang tunggu – tab Aksesori', role: 'student' },
  { code: 'S2c', label: 'Ruang tunggu – hitung mundur', role: 'student' },
  { code: 'S5', label: 'Cara Main (pop-up)', role: 'student' },
  { code: 'S3a', label: 'Game – soal aktif', role: 'student' },
  { code: 'S3b', label: 'Game – jawaban benar', role: 'student' },
  { code: 'S3c', label: 'Game – jawaban salah', role: 'student' },
  { code: 'S3d', label: 'Game – notifikasi combo', role: 'student' },
  { code: 'S3e', label: 'Game – waktu ≤ 10 dtk (±50 dtk)', role: 'student', duration: 60 },
  { code: 'S4', label: 'Pause (pop-up)', role: 'student' },
  { code: 'S6b', label: 'Hasil siswa – diakhiri guru', role: 'student' },
  { code: 'S6a', label: 'Hasil siswa – waktu habis (±65 dtk)', role: 'student', duration: 60 },
];

const RUN_KEY = 'bm:debug-run'; // kode yang harus dijalankan setelah muat ulang (sekali)
const ROOM_KEY = 'bm:debug-room'; // ruangan yang dibuat panel untuk state siswa
const OPEN_KEY = 'bm:debug-open';
const FAKE_NAMES = ['Ani', 'Budi', 'Dewi', 'Eko', 'Fajar', 'Gita'];

/* ================= utilitas ================= */
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function until(test: () => boolean, timeoutMs = 15000): Promise<void> {
  const end = performance.now() + timeoutMs;
  while (!test()) {
    if (performance.now() > end) throw new Error('waktu habis menunggu layar');
    await sleep(100);
  }
}

const q = <T extends HTMLElement = HTMLElement>(sel: string): T | null => document.querySelector<T>(sel);
const shown = (id: string): boolean => q(`#${id}`)?.hidden === false;
const onScreen = (id: string, timeoutMs?: number): Promise<void> => until(() => shown(id), timeoutMs);

async function click(sel: string): Promise<void> {
  await until(() => {
    const el = q<HTMLButtonElement>(sel);
    return !!el && !el.disabled;
  });
  q(sel)?.click();
}

function fill(sel: string, value: string): void {
  const el = q<HTMLInputElement>(sel);
  if (!el) return;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Nilai label ekspresi kartu ("3 × 1/2", "0,5 + 2") untuk memilih sisi yang benar. */
function evalLabel(s: string): number {
  const js = s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/(\d+)\/(\d+)/g, '($1/$2)');
  return Number(new Function(`return ${js}`)());
}

const answerReady = (): boolean => shown('screen-game') && q<HTMLButtonElement>('#btn-left')?.disabled === false;

async function answer(correct: boolean): Promise<void> {
  await until(answerReady);
  const l = evalLabel(q('#card-left')?.dataset.expr ?? '0');
  const r = evalLabel(q('#card-right')?.dataset.expr ?? '0');
  q((l > r) === correct ? '#btn-left' : '#btn-right')?.click();
}

/* ================= bekukan state sesaat ================= */
// Umpan balik jawaban dan notifikasi combo hanya tampil ±1,5 dtk. "Bekukan" menahan jam game (rAF) dan menjeda
// animasi CSS supaya state itu bisa diamati; tombol Lanjutkan di panel melepasnya.
let resumeFrozen: (() => void) | null = null;

async function freeze(afterMs: number, onFrozen: () => void): Promise<void> {
  await sleep(afterMs);
  const realRaf = window.requestAnimationFrame.bind(window);
  const queued: FrameRequestCallback[] = [];
  window.requestAnimationFrame = (cb) => {
    queued.push(cb);
    return 0;
  };
  const paused = document.getAnimations().filter((a) => a.playState === 'running');
  paused.forEach((a) => a.pause());
  resumeFrozen = () => {
    window.requestAnimationFrame = realRaf;
    paused.forEach((a) => a.play());
    queued.splice(0).forEach((cb) => realRaf(cb));
    resumeFrozen = null;
  };
  onFrozen();
}

/* ================= peserta tiruan (WebSocket mentah) ================= */
interface Fake {
  req(op: string, data?: unknown): Promise<{ ok: boolean }>;
  next: number;
}

async function socket(code: string): Promise<Fake> {
  const ws = new WebSocket(`${serverBase().replace(/^http/, 'ws')}/ws?room=${code}`);
  await new Promise<void>((ok, bad) => {
    ws.addEventListener('open', () => ok(), { once: true });
    ws.addEventListener('error', () => bad(new Error('WebSocket gagal')), { once: true });
  });
  let id = 0;
  const pending = new Map<number, (m: { ok: boolean }) => void>();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data)) as { t: string; id: number; ok: boolean };
    if (m.t === 'res') pending.get(m.id)?.(m);
  });
  return {
    next: 0,
    req: (op, data = {}) =>
      new Promise((r) => {
        const i = ++id;
        pending.set(i, r);
        ws.send(JSON.stringify({ id: i, op, data }));
      }),
  };
}

async function fakeStudents(code: string, n: number): Promise<Fake[]> {
  const out: Fake[] = [];
  for (const name of FAKE_NAMES.slice(0, n)) {
    const s = await socket(code);
    await s.req('student:join', { code, name });
    out.push(s);
  }
  return out;
}

/** Siswa tiruan menjawab terus (acak, kecepatan berbeda) supaya papan skor dan podium hidup. */
function keepAnswering(kids: Fake[]): void {
  kids.forEach((k, i) => {
    const loop = async (): Promise<void> => {
      for (;;) {
        await sleep(700 + i * 350 + Math.random() * 600);
        const res = await k.req('student:answer', { no: k.next, side: Math.random() < 0.7 - i * 0.08 ? 'left' : 'right' });
        if (!res.ok && k.next > 0) return; // permainan selesai
        k.next++;
      }
    };
    void loop();
  });
}

/* ================= skenario ================= */
const ORDER = (code: string, list: string[]): number => list.indexOf(code);

async function runHost(code: string, status: (t: string) => void, _frozen: () => void): Promise<void> {
  const steps = ['G1', 'G2', 'G3a', 'G3b', 'G4a', 'G4b', 'G5'];
  const at = ORDER(code, steps);
  await onScreen('screen-home');
  if (at < 1) return;
  await click('#btn-create');
  await onScreen('screen-lobby');
  await until(() => /^[A-Z2-9]{6}$/.test(q('#lobby-code')?.textContent?.trim() ?? ''));
  // G2 = pop-up Atur Permainan di lobi (layar pengaturan terpisah sudah dihapus)
  await click('#btn-lobby-settings');
  await onScreen('overlay-settings');
  if (at < 2) return;
  await click('#btn-settings-save');
  await until(() => !shown('overlay-settings'));
  if (at < 3) return;
  const room = q('#lobby-code')?.textContent?.trim() ?? '';
  status('memasukkan siswa tiruan…');
  const kids = await fakeStudents(room, 6);
  await until(() => document.querySelectorAll('#lobby-players li').length >= 6);
  if (at < 4) return;
  await click('#btn-start');
  await onScreen('screen-live');
  if (at < 5) return;
  await sleep(3200);
  keepAnswering(kids);
  if (at < 6) return;
  status('siswa tiruan bermain sebentar…');
  await sleep(6000);
  await click('#btn-end');
  await onScreen('screen-result');
}

async function runStudent(code: string, status: (t: string) => void, frozen: () => void): Promise<void> {
  const saved = JSON.parse(sessionStorage.getItem(ROOM_KEY) ?? 'null') as { code: string; hostToken: string } | null;
  if (!saved) throw new Error('ruangan debug tidak ditemukan');
  const host = await socket(saved.code);
  await host.req('host:restore', { code: saved.code, hostToken: saved.hostToken });
  const kids = await fakeStudents(saved.code, 3);
  await onScreen('screen-join');
  if (code === 'S1') return;
  fill('#join-name', code === 'S1a' ? 'Ani' : 'Citra');
  await click('#btn-join');
  if (code === 'S1a') return;
  await onScreen('screen-wait');
  if (code === 'S2a') return;
  if (code === 'S2b') {
    q<HTMLInputElement>('#screen-wait input[type="radio"][value="accessory"]')?.click();
    return;
  }
  if (code === 'S5') {
    await click('#btn-howto');
    return;
  }
  await host.req('host:start');
  if (code === 'S2c') return;
  await until(answerReady);
  keepAnswering(kids);
  switch (code) {
    case 'S3a':
      return;
    case 'S3b':
    case 'S3c':
      await answer(code === 'S3b');
      await freeze(450, frozen);
      return;
    case 'S3d':
      for (let i = 0; i < 3; i++) {
        await answer(true);
        if (i < 2) await sleep(900);
      }
      await freeze(500, frozen);
      return;
    case 'S4':
      await click('#btn-pause');
      return;
    case 'S3e':
      status('menunggu sisa waktu ≤ 10 dtk…');
      await until(() => {
        const [m = 9, s = 9] = (q('.hud-time__value')?.textContent ?? '9:99').trim().split(':').map(Number);
        return m * 60 + s <= 10;
      }, 70000);
      return;
    case 'S6a':
      status('menunggu waktu habis…');
      await onScreen('screen-over', 75000);
      return;
    case 'S6b':
      for (let i = 0; i < 4; i++) {
        await answer(i !== 2);
        await sleep(1200);
      }
      await host.req('host:end');
      await onScreen('screen-over');
      return;
  }
}

/* ================= state yang sedang tampil ================= */
/** Membaca state layar dari DOM (berlaku juga saat berpindah layar dengan tangan, tanpa panel). */
function detectState(): string | null {
  const has = (sel: string): boolean => !!q(sel);
  if (shown('overlay-howto')) return 'S5';
  if (shown('overlay-pause')) return 'S4';
  if (shown('screen-home')) return 'G1';
  if (shown('overlay-settings')) return 'G2';
  if (shown('screen-lobby')) return has('#lobby-players .avatar') ? 'G3b' : 'G3a';
  if (shown('screen-live')) return has('#screen-live [aria-label="Hitung mundur"]') ? 'G4a' : 'G4b';
  if (shown('screen-result')) return 'G5';
  if (shown('screen-join')) return has('#screen-join .tfield__error:not([hidden])') ? 'S1a' : 'S1';
  if (shown('screen-wait')) {
    if (shown('countdown-overlay')) return 'S2c';
    return q<HTMLInputElement>('#screen-wait input[type="radio"][value="accessory"]')?.checked ? 'S2b' : 'S2a';
  }
  if (shown('screen-game')) {
    if (has('.combo-notice.is-on')) return 'S3d';
    if (has('#screen-game .expr-card[data-result="win"]')) return 'S3b';
    if (has('#screen-game .expr-card[data-result="wrong"]')) return 'S3c';
    if (has('.hud-time.is-low')) return 'S3e';
    return 'S3a';
  }
  if (shown('screen-over')) return /Waktu Habis/.test(q('#over-title')?.textContent ?? '') ? 'S6a' : 'S6b';
  return null;
}

/* ================= lompat + panel ================= */
async function jump(code: string): Promise<void> {
  const st = STATES.find((s) => s.code === code);
  if (!st) return;
  hostSession.save(null);
  studentSession.save(null);
  sessionStorage.setItem(RUN_KEY, code);
  sessionStorage.setItem(OPEN_KEY, '1');
  const base = `${location.origin}${import.meta.env.BASE_URL}`;
  if (st.role === 'host') {
    location.href = `${base}?debug=${code}`;
    return;
  }
  const res = await createRoom({ difficulty: 'medium', types: ['add', 'sub', 'mul', 'div'], duration: st.duration ?? 120 });
  if (!res.ok) throw new Error(res.message);
  sessionStorage.setItem(ROOM_KEY, JSON.stringify(res.data));
  location.href = `${base}?room=${res.data.code}&debug=${code}`;
}

export function installDebug(): void {
  const params = new URLSearchParams(location.search);

  const select = document.createElement('select');
  select.className = 'dbg__select';
  select.setAttribute('aria-label', 'State layar');
  for (const [role, title] of [['host', 'Guru'], ['student', 'Siswa']] as const) {
    const group = document.createElement('optgroup');
    group.label = title;
    for (const s of STATES.filter((x) => x.role === role)) group.append(new Option(`${s.code} · ${s.label}`, s.code));
    select.append(group);
  }
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'dbg__go';
  go.textContent = 'Lompat';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'dbg__close';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Kecilkan panel debug');
  const resume = document.createElement('button');
  resume.type = 'button';
  resume.className = 'dbg__go';
  resume.textContent = 'Lanjutkan';
  resume.hidden = true;
  const info = document.createElement('p');
  info.className = 'dbg__info';
  // bentuk kecil: satu tombol di pojok yang tidak menutupi layar; diklik = panel penuh
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'dbg__pill';
  const panel = document.createElement('div');
  panel.className = 'dbg';
  panel.append(select, go, close, resume, info);
  document.body.append(panel, pill);

  let busy = false; // selama lompat berjalan, baris info menampilkan pesan proses
  let current = '';
  const status = (t: string): void => {
    info.textContent = t;
  };
  const showCurrent = (): void => {
    const code = detectState();
    const st = STATES.find((x) => x.code === code);
    const text = st ? `${st.code} · ${st.label}${resumeFrozen ? ' (dibekukan)' : ''}` : 'state tidak dikenal';
    if (!busy && text !== current) status(text);
    current = text;
    const pillText = `Debug · ${st?.code ?? '?'}${resumeFrozen ? ' · beku' : ''}`;
    if (pill.textContent !== pillText) pill.textContent = pillText;
  };
  /** hidden = tidak tampil sama sekali, pill = tombol kecil, open = panel penuh */
  type Mode = 'hidden' | 'pill' | 'open';
  let mode: Mode = 'hidden';
  const setMode = (m: Mode): void => {
    mode = m;
    panel.hidden = m !== 'open';
    pill.hidden = m !== 'pill';
    sessionStorage.setItem(OPEN_KEY, m === 'hidden' ? '0' : '1');
  };
  setMode(params.has('debug') || sessionStorage.getItem(OPEN_KEY) === '1' ? 'open' : 'hidden');
  showCurrent();
  window.setInterval(showCurrent, 250); // murah, hanya dev; ikut berubah juga saat pindah layar dengan tangan

  go.addEventListener('click', () => {
    busy = true;
    status('memuat ulang…');
    jump(select.value).catch((e: Error) => {
      busy = false;
      status(`gagal: ${e.message}`);
    });
  });
  close.addEventListener('click', () => setMode('pill'));
  pill.addEventListener('click', () => setMode('open'));
  resume.addEventListener('click', () => {
    resumeFrozen?.();
    resume.hidden = true;
    current = '';
    setMode('pill');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== '`' || (e.target as HTMLElement).closest('input, textarea')) return;
    setMode(mode === 'open' ? 'pill' : 'open');
  });

  // setelah muat ulang: jalankan skenario sekali
  const code = sessionStorage.getItem(RUN_KEY);
  const st = STATES.find((s) => s.code === code);
  if (!st || params.get('debug') !== st.code) return;
  sessionStorage.removeItem(RUN_KEY);
  select.value = st.code;
  busy = true;
  status(`menuju ${st.code}…`);
  setMode('pill');
  const run = st.role === 'host' ? runHost : runStudent;
  const frozen = (): void => {
    resume.hidden = false;
  };
  run(st.code, status, frozen)
    .then(() => {
      busy = false;
      current = '';
      showCurrent();
      setMode('pill');
    })
    .catch((e: Error) => {
      busy = false;
      status(`gagal: ${e.message}`);
      setMode('open');
    });
}
