/*
 * Bot siswa untuk uji beban dan demo:  npm run bots -- LINK|KODE       (bot masuk ke ruangan guru yang sudah ada;
 *                                       LINK = hasil tombol "Salin Link" di lobi guru, berisi ?room=KODE)
 *                                       npm run bots -- --create --start  (bot membuat ruangan sendiri, jadi guru juga)
 *
 * Tiap bot membuka WebSocket sendiri, masuk dengan nama unik, lalu menjawab dengan kemampuan dan kecepatan acak.
 * Jawaban benar = sisi `heavier` dari urutan soal ber-seed yang sama dengan server (QuestionSequence).
 */
import WebSocket from 'ws';
import { QuestionSequence } from '../../src/generator/sequence';
import type { Side } from '../../src/generator';
import { DIFFICULTIES, QTYPES } from '../../src/config/difficulty';
import type { Difficulty, QType } from '../../src/config/difficulty';
import { ROOM } from '../../src/config/difficulty';
import { canonicalSettings, settingsSummaryLines } from '../../src/game/settings';
import type { RoomSettings } from '../../src/game/settings';
import type { CreateRoomResponse, HostState, ServerMessage, StudentState } from '../../src/net/protocol';

/* ================= argumen ================= */
const HELP = `
Pemakaian:
  npm run bots -- LINK [opsi]          masuk ke ruangan guru: tempel link dari tombol "Salin Link" di lobi guru
  npm run bots -- KODE [opsi]          (atau kode 6 karakter, bila diketahui)
  npm run bots -- --create [opsi]      buat ruangan sendiri (bot ini jadi guru juga)

Opsi:
  -n, --count <n>        jumlah bot (bawaan 30, maks 60)
  -a, --accuracy <0-1>   rata-rata ketepatan jawaban (bawaan 0.8; tiap bot diacak ±0.15)
  --min <detik>          jeda tercepat antar jawaban (bawaan 1.2)
  --max <detik>          jeda terlama antar jawaban (bawaan 4.5)
  -u, --url <alamat>     server ruangan (bawaan http://localhost:8787)
  --prefix <teks>        awalan nama bot (bawaan kosong; nama dari daftar nama Indonesia)

Hanya dengan --create:
  --start                mulai otomatis begitu semua bot masuk (bawaan: tunggu Enter)
  -d, --difficulty <easy|medium|hard>   (bawaan medium)
  -t, --types <add,sub,mul,div,fraction,decimal>   (bawaan add,mul)
  --duration <60|120|180|300>   detik (bawaan 60)

Contoh:
  npm run bots -- "http://192.168.1.10:5173/BeratMana-/?room=ABC234" -n 50
  npm run bots -- ABC234
  npm run bots -- ABC234 -n 30 -a 0.7
  npm run bots -- --create --start --duration 60
`;

function parseArgs(argv: string[]) {
  const o: Record<string, string | boolean> = {};
  const rest: string[] = [];
  const alias: Record<string, string> = { n: 'count', a: 'accuracy', u: 'url', d: 'difficulty', t: 'types', h: 'help' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (!a.startsWith('-')) {
      rest.push(a);
      continue;
    }
    const key = alias[a.replace(/^-+/, '')] ?? a.replace(/^-+/, '');
    const flags = ['create', 'start', 'help'];
    if (flags.includes(key)) o[key] = true;
    else o[key] = argv[++i] ?? '';
  }
  return { o, rest };
}

const { o: opt, rest } = parseArgs(process.argv.slice(2));
if (opt.help) {
  console.log(HELP);
  process.exit(0);
}
const num = (v: unknown, d: number): number => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const COUNT = Math.max(1, Math.min(60, Math.floor(num(opt.count, 30))));
const ACCURACY = Math.max(0, Math.min(1, num(opt.accuracy, 0.8)));
const MIN_S = Math.max(0.2, num(opt.min, 1.2));
const MAX_S = Math.max(MIN_S, num(opt.max, 4.5));
const BASE = String(opt.url ?? 'http://localhost:8787').replace(/\/+$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const CREATE = opt.create === true;
/** Kode ruangan dari argumen: link lobi guru (`...?room=KODE`) atau kode 6 karakter. Kosong bila tidak dikenali. */
function roomCodeFrom(arg: string): string {
  const m = /[?&]room=([A-Za-z0-9]{6})(?![A-Za-z0-9])/.exec(arg) ?? /^\s*([A-Za-z0-9]{6})\s*$/.exec(arg);
  return m ? (m[1] as string).toUpperCase() : '';
}
const given = roomCodeFrom(rest[0] ?? '');
if (!CREATE && rest[0] && !given) {
  console.error(`Tidak menemukan kode ruangan di "${rest[0]}". Tempel link dari tombol "Salin Link" (berisi ?room=KODE).`);
  process.exit(1);
}
if (!CREATE && !given) {
  console.log(HELP);
  process.exit(1);
}

const NAMES = [
  'Ani', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fajar', 'Gita', 'Hadi', 'Indah', 'Joko',
  'Kiki', 'Lina', 'Maya', 'Nanda', 'Oki', 'Putri', 'Qori', 'Rina', 'Sari', 'Tono',
  'Umar', 'Vina', 'Wati', 'Yusuf', 'Zahra', 'Bayu', 'Dina', 'Rafi', 'Salsa', 'Teguh',
  'Alya', 'Bima', 'Cici', 'Dimas', 'Elsa', 'Farel', 'Gilang', 'Hana', 'Ilham', 'Jihan',
  'Kayla', 'Lutfi', 'Mira', 'Naufal', 'Olla', 'Panji', 'Quin', 'Raka', 'Sinta', 'Tari',
  'Ulfa', 'Vino', 'Winda', 'Xena', 'Yoga', 'Zaki', 'Adit', 'Bella', 'Cahya', 'Dani',
];
const PREFIX = String(opt.prefix ?? '');
const nameOf = (i: number): string => `${PREFIX}${NAMES[i % NAMES.length] as string}${i >= NAMES.length ? Math.floor(i / NAMES.length) + 1 : ''}`.slice(0, 15);

/* ================= klien WebSocket sederhana ================= */
type Handler = (data: unknown) => void;
class Link {
  ws: WebSocket | null = null;
  private id = 0;
  private pending = new Map<number, (m: { ok: boolean; data?: unknown; error?: string; message?: string }) => void>();
  private handlers = new Map<string, Handler>();
  onClose: (() => void) | null = null;
  closing = false;

  constructor(private readonly code: string) {}

  on(ev: string, fn: Handler): void {
    this.handlers.set(ev, fn);
  }

  open(): Promise<void> {
    return new Promise((ok, bad) => {
      const ws = new WebSocket(`${WS_BASE}/ws?room=${encodeURIComponent(this.code)}`);
      this.ws = ws;
      ws.once('open', () => ok());
      ws.once('error', (e) => bad(e));
      ws.on('message', (raw) => {
        const m = JSON.parse(String(raw)) as ServerMessage;
        if (m.t === 'res') {
          const p = this.pending.get(m.id);
          this.pending.delete(m.id);
          p?.(m.ok ? { ok: true, data: m.data } : { ok: false, error: m.error, message: m.message });
        } else this.handlers.get(m.ev)?.(m.data);
      });
      ws.on('close', () => {
        for (const p of this.pending.values()) p({ ok: false, error: 'network' });
        this.pending.clear();
        if (!this.closing) this.onClose?.();
      });
    });
  }

  req(op: string, data: Record<string, unknown> = {}): Promise<{ ok: boolean; data?: unknown; error?: string; message?: string }> {
    return new Promise((resolve) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return resolve({ ok: false, error: 'network' });
      const id = ++this.id;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: 'timeout' });
      }, 10_000);
      this.pending.set(id, (m) => {
        clearTimeout(timer);
        resolve(m);
      });
      this.ws.send(JSON.stringify({ id, op, data }));
    });
  }

  close(): void {
    this.closing = true;
    this.ws?.close();
  }
}

/* ================= bot ================= */
const stats = { answers: 0, correct: 0, wrong: 0, errors: 0, reconnects: 0, stale: 0 };
const errorKinds = new Map<string, number>();
const noteError = (e: string): void => {
  stats.errors++;
  errorKinds.set(e, (errorKinds.get(e) ?? 0) + 1);
};

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

class Bot {
  readonly name: string;
  readonly accuracy: number;
  private readonly speed: number;
  private link: Link;
  private token = '';
  private seed = 0;
  private seq: QuestionSequence | null = null;
  private next = 0;
  private timer: NodeJS.Timeout | null = null;
  status: StudentState['status'] | 'offline' = 'offline';
  score = 0;
  joined = false;
  ended = false;
  lastState: StudentState | null = null;

  constructor(
    readonly index: number,
    private readonly code: string,
  ) {
    this.name = nameOf(index);
    this.accuracy = Math.max(0.05, Math.min(1, ACCURACY + rnd(-0.15, 0.15)));
    this.speed = rnd(0.8, 1.25); // pengali jeda: sebagian bot lebih cepat dari yang lain
    this.link = this.makeLink();
  }

  private makeLink(): Link {
    const link = new Link(this.code);
    link.on('student:state', (d) => this.apply(d as StudentState));
    link.onClose = () => {
      this.status = 'offline';
      this.stop();
      if (this.ended && this.status === 'offline') return;
      stats.reconnects++;
      setTimeout(() => void this.connect(), 1000 + Math.random() * 1000);
    };
    return link;
  }

  async connect(): Promise<boolean> {
    this.link = this.makeLink();
    try {
      await this.link.open();
    } catch {
      noteError('tidak tersambung');
      setTimeout(() => void this.connect(), 2000);
      return false;
    }
    const res = await this.link.req('student:join', { code: this.code, name: this.name, token: this.token || undefined });
    if (!res.ok) {
      noteError(res.error ?? 'join');
      if (res.error === 'network') return false;
      console.log(`  ✗ ${this.name}: ${res.message ?? res.error}`);
      this.link.close();
      return false;
    }
    const st = res.data as StudentState;
    this.token = st.token;
    this.joined = true;
    this.apply(st);
    return true;
  }

  private apply(st: StudentState): void {
    this.lastState = st;
    this.status = st.status;
    this.score = st.stats.score;
    if (st.status !== 'playing' || !st.settings) {
      this.stop();
      if (st.status === 'ended') this.ended = true;
      if (st.status === 'lobby') {
        this.ended = false;
        this.seed = 0;
      }
      return;
    }
    this.ended = false;
    if (this.seed !== st.seed || !this.seq) {
      this.seed = st.seed;
      this.seq = new QuestionSequence({ seed: st.seed, difficulty: st.settings.difficulty, types: st.settings.types });
    }
    this.next = st.stats.next;
    this.score = st.stats.score;
    if (!this.timer) this.schedule();
  }

  private schedule(): void {
    const ms = rnd(MIN_S, MAX_S) * this.speed * 1000;
    this.timer = setTimeout(() => void this.answer(), ms);
  }

  private stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async answer(): Promise<void> {
    this.timer = null;
    if (this.status !== 'playing' || !this.seq) return;
    const q = this.seq.at(this.next);
    const knows = Math.random() < this.accuracy;
    const side: Side = knows ? q.heavier : q.heavier === 'left' ? 'right' : 'left';
    const res = await this.link.req('student:answer', { no: this.next, side });
    if (this.status !== 'playing') return;
    if (res.ok) {
      const r = res.data as { stats: StudentState['stats']; correct: boolean; stale?: boolean };
      stats.answers++;
      if (r.stale) stats.stale++;
      else if (r.correct) stats.correct++;
      else stats.wrong++;
      this.next = r.stats.next;
      this.score = r.stats.score;
    } else if (res.error === 'not-playing') {
      return; // waktu habis: tunggu status ended dari server
    } else if (res.error !== 'network') noteError(res.error ?? 'answer');
    this.schedule();
  }

  leave(): void {
    this.stop();
    void this.link.req('student:leave');
    setTimeout(() => this.link.close(), 150);
  }
}

/* ================= guru (hanya dengan --create) ================= */
async function createHostRoom(): Promise<{ code: string; link: Link; settings: RoomSettings }> {
  const difficulty = String(opt.difficulty ?? 'medium') as Difficulty;
  const types = String(opt.types ?? 'add,mul').split(',').map((s) => s.trim()) as QType[];
  const duration = num(opt.duration, 60);
  const bad = !DIFFICULTIES.includes(difficulty) || types.some((t) => !QTYPES.includes(t)) || !ROOM.durations.includes(duration);
  if (bad) {
    console.error(`Pengaturan tidak sah. kesulitan: ${DIFFICULTIES.join('/')}, jenis: ${QTYPES.join(',')}, durasi: ${ROOM.durations.join('/')}`);
    process.exit(1);
  }
  const settings = canonicalSettings({ difficulty, types, duration });
  const res = await fetch(`${BASE}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ settings }) });
  if (!res.ok) {
    console.error(`Gagal membuat ruangan: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const { code, hostToken } = (await res.json()) as CreateRoomResponse;
  const link = new Link(code);
  await link.open();
  const r = await link.req('host:restore', { code, hostToken });
  if (!r.ok) {
    console.error('host:restore gagal');
    process.exit(1);
  }
  return { code, link, settings };
}

/* ================= utama ================= */
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const fmtTime = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

async function main(): Promise<void> {
  let code = given;
  let host: Link | null = null;
  let hostState: HostState | null = null;
  let settings: RoomSettings | null = null;
  if (CREATE) {
    const room = await createHostRoom();
    code = room.code;
    host = room.link;
    settings = room.settings;
    host.on('host:state', (d) => (hostState = d as HostState));
    console.log(`\n  Ruangan dibuat: ${code}  (${settingsSummaryLines(settings).join(' • ')})`);
    console.log(`  Siswa/guru bisa membuka: ${BASE.replace(':8787', ':5173')}/BeratMana-/?room=${code}   (atau lewat dev server)\n`);
  }

  console.log(`  ${COUNT} bot masuk ke ${code} di ${BASE}  (ketepatan ≈ ${Math.round(ACCURACY * 100)}%, jeda ${MIN_S}–${MAX_S} dtk)`);
  const bots = Array.from({ length: COUNT }, (_, i) => new Bot(i, code));
  let joined = 0;
  for (const b of bots) {
    if (await b.connect()) joined++;
    await sleep(60); // bertahap, bukan serentak
  }
  console.log(`  ${joined}/${COUNT} bot sudah masuk ruangan.\n`);
  if (joined === 0) process.exit(1);

  if (CREATE && host) {
    if (opt.start === true) {
      const r = await host.req('host:start');
      console.log(r.ok ? '  Permainan dimulai.' : `  Gagal mulai: ${r.error}`);
    } else {
      console.log('  Tekan Enter untuk memulai permainan (atau mulai dari layar guru). Ctrl+C untuk keluar.');
      process.stdin.once('data', () => void host?.req('host:start'));
    }
  } else {
    console.log('  Menunggu guru menekan Mulai. Ctrl+C untuk keluar.');
  }

  let lastLine = '';
  const started = Date.now();
  const tick = setInterval(() => {
    const by = new Map<string, number>();
    for (const b of bots) by.set(b.status, (by.get(b.status) ?? 0) + 1);
    const states = [...by.entries()].map(([k, v]) => `${k} ${v}`).join(' · ');
    const top = [...bots].sort((a, b) => b.score - a.score).slice(0, 3).map((b) => `${b.name} ${b.score}`).join(', ');
    const hs = hostState as HostState | null;
    const clock = hs ? `${hs.status} ${fmtTime(hs.remainingMs)}` : '';
    const line = `  [${Math.round((Date.now() - started) / 1000)}s] ${clock} | ${states} | jawab ${stats.answers} (benar ${stats.correct}, salah ${stats.wrong}) | galat ${stats.errors} | sambung ulang ${stats.reconnects} | teratas: ${top}`;
    if (line !== lastLine) console.log(line);
    lastLine = line;
    if (bots.every((b) => b.status === 'ended') && bots.length > 0) {
      clearInterval(tick);
      finish();
    }
  }, 2000);

  const finish = (): void => {
    console.log('\n  Selesai. Papan akhir (dari server):');
    const board = bots.find((b) => b.lastState?.board)?.lastState?.board ?? [];
    for (const row of board.slice(0, 10)) console.log(`   ${String(row.rank).padStart(2)}. ${row.name.padEnd(12)} ${row.score}`);
    if (board.length > 10) console.log(`   … dan ${board.length - 10} lainnya`);
    if (errorKinds.size) console.log(`\n  Galat: ${[...errorKinds.entries()].map(([k, v]) => `${k} ×${v}`).join(', ')}`);
    console.log('\n  Bot tetap tersambung (mis. untuk "Main Lagi"). Ctrl+C untuk keluar.');
  };

  process.on('SIGINT', () => {
    clearInterval(tick);
    console.log('\n  Bot keluar dari ruangan…');
    for (const b of bots) b.leave();
    host?.close();
    setTimeout(() => process.exit(0), 600);
  });
}

main().catch((e) => {
  console.error('Bot gagal:', e instanceof Error ? e.message : e);
  process.exit(1);
});
