/*
 * Logika satu ruangan permainan (port TypeScript dari Pacuan-Kuda lib/ruangan.js), BEBAS TRANSPORT:
 * tidak tahu apakah koneksinya WebSocket Node, Durable Object Cloudflare, atau tes. Adaptor memanggil
 * connect() / receive() / disconnect() / tick() dan menyediakan objek Conn untuk mengirim pesan.
 *
 * Server adalah acuan: menyimpan seed, membangun ulang urutan soal dengan generator yang sama dengan klien,
 * memeriksa tiap jawaban, menghitung skor (applyAnswer), dan memegang timer.
 */
import { ROOM } from '../../src/config/difficulty';
import { EMPTY_STATS, applyAnswer } from '../../src/game/engine';
import type { EndReason, PlayerStats } from '../../src/game/engine';
import { canonicalSettings, isValidSettings } from '../../src/game/settings';
import type { RoomSettings } from '../../src/game/settings';
import { QuestionSequence } from '../../src/generator/sequence';
import { cleanName, isRudeName } from '../../src/net/name-filter';
import { parseAvatar, randomAvatar } from '../../src/game/avatar';
import type { AvatarSpec } from '../../src/game/avatar';
import { ERROR_TEXT, FRIENDS_MAX, normalizeCode } from '../../src/net/protocol';
import type {
  AnswerReply,
  BoardRow,
  ErrorCode,
  EventName,
  Events,
  HostState,
  Op,
  PublicPlayer,
  RoomStatus,
  ServerMessage,
  StudentState,
  WireRequest,
} from '../../src/net/protocol';
import { safeEqual, seed as newSeed, token } from './random';

/** Satu koneksi klien, disediakan adaptor transport. */
export interface Conn {
  readonly id: string;
  send(msg: ServerMessage): void;
  close(): void;
}

export interface RoomOptions {
  now?: () => number;
  countdownMs?: number;
  /** Siswa yang putus di lobi dihapus setelah ini (ms). */
  lobbyDropMs?: number;
  /** Saat bermain, siswa yang putus lebih lama dari ini dianggap sudah keluar (untuk syarat "semua keluar"). */
  offlineEndMs?: number;
  maxPlayers?: number;
}

interface Player {
  id: number;
  token: string;
  name: string;
  /** Nama huruf kecil, untuk cek nama kembar. */
  key: string;
  avatar: AvatarSpec;
  conn: Conn | null;
  online: boolean;
  left: boolean;
  offlineSince: number;
  /** Lobi: waktu siswa yang putus dihapus (0 = tidak dijadwalkan). */
  dropAt: number;
  stats: PlayerStats;
  lastAnswerAt: number;
}

class RoomError extends Error {
  constructor(readonly code: ErrorCode) {
    super(ERROR_TEXT[code]);
  }
}

const LOBBY_DROP_MS = 30_000;
const OFFLINE_END_MS = 60_000;
const MAX_PLAYERS = 200;
const HOST_PUSH_MS = 250;
const SYNC_MS = 1000;
const MIN_ANSWER_GAP_MS = 150;
/** Pembatas banjir per koneksi (token bucket): 30 sekaligus, isi ulang 15/detik. */
const BUCKET_MAX = 30;
const BUCKET_RATE = 15;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export class Room {
  readonly hostToken = token();
  status: RoomStatus = 'lobby';
  closed = false;
  lastActive: number;

  private readonly now: () => number;
  private readonly countdownMs: number;
  private readonly lobbyDropMs: number;
  private readonly offlineEndMs: number;
  private readonly maxPlayers: number;

  private host: Conn | null = null;
  private readonly conns = new Map<string, Conn>();
  private readonly players = new Map<number, Player>();
  private readonly byConn = new Map<string, number>();
  private readonly buckets = new Map<string, { tokens: number; at: number }>();
  private nextId = 1;
  private seed = 0;
  private sequence: QuestionSequence | null = null;
  private startAt = 0;
  private endsAt = 0;
  private endReason: EndReason | null = null;
  private rejected = 0;
  private hostDirty = true;
  private lastHostPush = 0;
  private lastStudentSync = 0;
  /** Jumlah siswa terakhir yang dikirim ke ruang tunggu (agar "n siswa" ikut berubah). */
  private sentCount = -1;
  /** Ada avatar berubah di lobi: ruang tunggu siswa disegarkan pada tick berikutnya (±250 ms, otomatis dibatasi). */
  private avatarDirty = false;

  constructor(
    readonly code: string,
    /** null = belum diatur guru; diisi lewat 'host:settings' saat lobi. */
    public settings: RoomSettings | null,
    opts: RoomOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.countdownMs = opts.countdownMs ?? ROOM.countdownMs;
    this.lobbyDropMs = opts.lobbyDropMs ?? LOBBY_DROP_MS;
    this.offlineEndMs = opts.offlineEndMs ?? OFFLINE_END_MS;
    this.maxPlayers = opts.maxPlayers ?? MAX_PLAYERS;
    this.lastActive = this.now();
  }

  /* ================= koneksi ================= */

  connect(conn: Conn): void {
    this.conns.set(conn.id, conn);
  }

  /** Pesan mentah dari klien. Kesalahan apa pun dibalas dengan error, tidak pernah mematikan ruangan. */
  receive(conn: Conn, raw: string): void {
    let req: WireRequest;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isObject(parsed) || typeof parsed.id !== 'number' || typeof parsed.op !== 'string') return;
      req = parsed as unknown as WireRequest;
    } catch {
      return;
    }
    if (!this.take(conn.id)) {
      this.fail(conn, req.id, 'rate');
      return;
    }
    try {
      const data = this.dispatch(conn, req.op, isObject(req.data) ? req.data : {});
      conn.send({ t: 'res', id: req.id, ok: true, data });
    } catch (e) {
      if (e instanceof RoomError) this.fail(conn, req.id, e.code);
      else {
        console.error(`[ruangan ${this.code}] kesalahan handler`, e);
        this.fail(conn, req.id, 'server');
      }
    }
  }

  disconnect(conn: Conn): void {
    this.conns.delete(conn.id);
    this.buckets.delete(conn.id);
    if (this.host === conn) this.host = null; // ruangan tetap hidup; guru bisa masuk lagi dengan token
    const id = this.byConn.get(conn.id);
    this.byConn.delete(conn.id);
    const p = id === undefined ? undefined : this.players.get(id);
    if (!p || p.conn !== conn) return;
    p.conn = null;
    p.online = false;
    p.offlineSince = this.now();
    if (this.status === 'lobby') p.dropAt = this.now() + this.lobbyDropMs; // tidak ada siswa "hantu" di lobi
    this.hostDirty = true;
  }

  private fail(conn: Conn, id: number, error: ErrorCode): void {
    conn.send({ t: 'res', id, ok: false, error, message: ERROR_TEXT[error] });
  }

  private take(connId: string): boolean {
    const now = this.now();
    const b = this.buckets.get(connId) ?? { tokens: BUCKET_MAX, at: now };
    b.tokens = Math.min(BUCKET_MAX, b.tokens + ((now - b.at) / 1000) * BUCKET_RATE);
    b.at = now;
    this.buckets.set(connId, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  private emit<E extends EventName>(conn: Conn | null, ev: E, data: Events[E]): void {
    conn?.send({ t: 'ev', ev, data });
  }

  private dispatch(conn: Conn, op: Op, data: Record<string, unknown>): unknown {
    this.lastActive = this.now();
    switch (op) {
      case 'host:restore':
        return this.hostRestore(conn, data);
      case 'host:settings':
        this.requireHost(conn);
        return this.setSettings(data);
      case 'host:start':
        this.requireHost(conn);
        this.start();
        return {};
      case 'host:end':
        this.requireHost(conn);
        if (this.status !== 'playing' && this.status !== 'countdown') throw new RoomError('not-playing');
        this.end('host');
        return {};
      case 'host:again':
        this.requireHost(conn);
        this.again();
        return {};
      case 'host:close':
        this.requireHost(conn);
        this.close();
        return {};
      case 'student:join':
        return this.join(conn, data);
      case 'student:avatar':
        return this.setAvatar(conn, data);
      case 'student:answer':
        return this.answer(conn, data);
      case 'student:leave':
        this.leave(conn);
        return {};
      default:
        throw new RoomError('bad-request');
    }
  }

  /* ================= guru ================= */

  private requireHost(conn: Conn): void {
    if (this.host !== conn) throw new RoomError('not-host');
  }

  private hostRestore(conn: Conn, data: Record<string, unknown>): HostState {
    const tok = typeof data.hostToken === 'string' ? data.hostToken : '';
    if (normalizeCode(data.code) !== this.code || !safeEqual(tok, this.hostToken)) throw new RoomError('not-found');
    // guru membuka ruangan yang sama di tab lain: tab lama diberi tahu dan tidak lagi mengendalikan ruangan
    if (this.host && this.host !== conn) this.emit(this.host, 'host:replaced', {});
    this.host = conn;
    return this.hostState();
  }

  /** Guru mengatur soal di lobi (validasi ketat, sama dengan pembuatan ruangan). Tetap berlaku saat Main Lagi. */
  private setSettings(data: Record<string, unknown>): RoomSettings {
    if (this.status !== 'lobby') throw new RoomError('settings-locked');
    if (!isValidSettings(data)) throw new RoomError('bad-request');
    this.settings = canonicalSettings(data);
    this.broadcastState();
    return this.settings;
  }

  private start(): void {
    if (this.status !== 'lobby') throw new RoomError('not-playing');
    const settings = this.settings;
    if (!settings) throw new RoomError('no-settings');
    const active = [...this.players.values()].filter((p) => !p.left);
    if (active.length === 0) throw new RoomError('no-players');
    this.seed = newSeed();
    this.sequence = new QuestionSequence({ seed: this.seed, difficulty: settings.difficulty, types: settings.types });
    for (const p of this.players.values()) {
      p.stats = { ...EMPTY_STATS };
      p.lastAnswerAt = 0;
    }
    this.status = 'countdown';
    this.startAt = this.now() + this.countdownMs;
    this.endsAt = this.startAt + settings.duration * 1000;
    this.endReason = null;
    this.broadcastState();
  }

  private end(reason: EndReason): void {
    if (this.status !== 'playing' && this.status !== 'countdown') return;
    this.status = 'ended';
    this.endReason = reason;
    this.broadcastState();
  }

  /** "Main Lagi": kembali ke lobi dengan siswa yang masih terhubung, skor direset. */
  private again(): void {
    if (this.status !== 'ended') throw new RoomError('not-playing');
    for (const p of [...this.players.values()]) {
      if (p.left || !p.online) this.removePlayer(p);
      else p.stats = { ...EMPTY_STATS };
    }
    this.status = 'lobby';
    this.seed = 0;
    this.sequence = null;
    this.endReason = null;
    this.rejected = 0;
    this.broadcastState();
  }

  /** Menutup ruangan (guru menekan Tutup, atau kedaluwarsa). Adaptor lalu membuang ruangan ini. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const conn of this.conns.values()) {
      if (conn !== this.host) this.emit(conn, 'closed', {});
    }
  }

  /* ================= siswa ================= */

  private join(conn: Conn, data: Record<string, unknown>): StudentState {
    if (normalizeCode(data.code) !== this.code) throw new RoomError('not-found');

    // sambung ulang dengan token lama (refresh / koneksi putus)
    const tok = typeof data.token === 'string' ? data.token : '';
    const known = tok ? [...this.players.values()].find((p) => safeEqual(p.token, tok)) : undefined;
    if (known) {
      if (known.conn && known.conn !== conn) {
        const old = known.conn;
        this.byConn.delete(old.id);
        old.close();
      }
      this.bind(known, conn);
      known.left = false;
      return this.studentState(known);
    }

    const current = this.byConn.get(conn.id);
    if (current !== undefined) {
      const p = this.players.get(current);
      if (p) return this.studentState(p);
    }

    // token hilang (tab ditutup / HP diganti): nama yang sama mengambil alih siswa yang SEDANG TERPUTUS, di status apa pun
    // selain selesai. Siswa yang masih online tidak bisa diambil alih (nama sudah dipakai).
    const key0 = cleanName(data.name).toLowerCase();
    const dropped = key0 && this.status !== 'ended' ? [...this.players.values()].find((p) => p.key === key0 && !p.online && !p.left) : undefined;
    if (dropped) {
      this.bind(dropped, conn);
      return this.studentState(dropped);
    }

    // KUNCI RUANGAN: siswa baru hanya boleh masuk saat lobi (satu-satunya jalur masuk, dicek di server)
    if (this.status !== 'lobby') {
      this.rejected++;
      this.hostDirty = true;
      throw new RoomError('locked');
    }
    if (this.players.size >= this.maxPlayers) throw new RoomError('full');
    const name = cleanName(data.name);
    if (!name) throw new RoomError('name-empty');
    if (isRudeName(name)) throw new RoomError('name-rude');
    const key = name.toLowerCase();
    if ([...this.players.values()].some((p) => p.key === key)) throw new RoomError('name-taken');

    const p: Player = {
      id: this.nextId++,
      token: token(),
      name,
      key,
      // avatar dari localStorage siswa bila sah; selain itu acak (tidak pernah kosong)
      avatar: parseAvatar(data.avatar) ?? randomAvatar(),
      conn: null,
      online: false,
      left: false,
      offlineSince: 0,
      dropAt: 0,
      stats: { ...EMPTY_STATS },
      lastAnswerAt: 0,
    };
    this.players.set(p.id, p);
    this.bind(p, conn);
    return this.studentState(p);
  }

  /** Ganti karakter: hanya saat lobi. Siswa lain & guru melihatnya lewat state berikutnya. */
  private setAvatar(conn: Conn, data: Record<string, unknown>): AvatarSpec {
    const p = this.playerOf(conn);
    if (!p) throw new RoomError('not-found');
    const next = parseAvatar(data);
    if (!next) throw new RoomError('bad-request');
    if (this.status !== 'lobby') throw new RoomError('avatar-locked');
    p.avatar = next;
    this.avatarDirty = true;
    this.hostDirty = true;
    return next;
  }

  private bind(p: Player, conn: Conn): void {
    p.conn = conn;
    p.online = true;
    p.offlineSince = 0;
    p.dropAt = 0;
    this.byConn.set(conn.id, p.id);
    this.hostDirty = true;
  }

  private playerOf(conn: Conn): Player | null {
    const id = this.byConn.get(conn.id);
    return id === undefined ? null : (this.players.get(id) ?? null);
  }

  private answer(conn: Conn, data: Record<string, unknown>): AnswerReply {
    const p = this.playerOf(conn);
    if (!p) throw new RoomError('not-found');
    const now = this.now();
    if (this.status !== 'playing' || now >= this.endsAt || !this.sequence || !this.settings) throw new RoomError('not-playing');
    const no = data.no;
    const side = data.side;
    if (!Number.isInteger(no) || (side !== 'left' && side !== 'right')) throw new RoomError('bad-request');
    if (no !== p.stats.next) {
      // jawaban ganda / tertinggal: diabaikan, klien menyamakan diri dengan statistik resmi
      return { stats: { ...p.stats }, correct: false, ...this.rankOf(p), stale: true };
    }
    if (now - p.lastAnswerAt < MIN_ANSWER_GAP_MS) throw new RoomError('rate');
    p.lastAnswerAt = now;
    const { stats, result } = applyAnswer(p.stats, this.sequence.at(no as number), side, this.settings.difficulty);
    p.stats = stats;
    this.hostDirty = true;
    return { stats: { ...stats }, correct: result.correct, ...this.rankOf(p) };
  }

  private leave(conn: Conn): void {
    const p = this.playerOf(conn);
    if (!p) return;
    this.byConn.delete(conn.id);
    if (this.status === 'lobby') this.removePlayer(p);
    else {
      p.left = true;
      p.conn = null;
      p.online = false;
      p.offlineSince = this.now();
    }
    this.hostDirty = true;
    if (this.status === 'playing') this.checkAllGone(this.now());
  }

  private removePlayer(p: Player): void {
    if (p.conn) this.byConn.delete(p.conn.id);
    this.players.delete(p.id);
    this.hostDirty = true;
  }

  /** Permainan selesai bila semua siswa sudah keluar atau putus terlalu lama. */
  private checkAllGone(now: number): void {
    if (this.players.size === 0) return this.end('all-left');
    for (const p of this.players.values()) {
      if (!p.left && (p.online || now - p.offlineSince < this.offlineEndMs)) return;
    }
    this.end('all-left');
  }

  /* ================= waktu ================= */

  /** Dipanggil adaptor tiap ±250 ms. */
  tick(now = this.now()): void {
    if (this.closed) return;
    if (this.status === 'lobby') {
      for (const p of [...this.players.values()]) {
        if (!p.online && p.dropAt && now >= p.dropAt) this.removePlayer(p);
      }
      if (this.players.size !== this.sentCount || this.avatarDirty) this.broadcastState();
    } else if (this.status === 'countdown') {
      if (now >= this.startAt) {
        this.status = 'playing';
        this.broadcastState();
      }
    } else if (this.status === 'playing') {
      if (now >= this.endsAt) this.end('time');
      else this.checkAllGone(now);
      if (this.status === 'playing' && now - this.lastStudentSync >= SYNC_MS) {
        this.lastStudentSync = now;
        const count = this.players.size;
        const remainingMs = this.remainingMs(now);
        for (const { p, rank } of this.ranked()) {
          if (p.conn) this.emit(p.conn, 'student:tick', { remainingMs, rank, count });
        }
      }
    }
    const due = this.hostDirty ? HOST_PUSH_MS : this.status === 'playing' || this.status === 'countdown' ? SYNC_MS : Infinity;
    if (now - this.lastHostPush >= due) this.pushHost(now);
  }

  remainingMs(now = this.now()): number {
    switch (this.status) {
      case 'lobby':
        return (this.settings?.duration ?? 0) * 1000;
      case 'countdown':
        return Math.max(0, this.startAt - now);
      case 'playing':
        return Math.max(0, this.endsAt - now);
      default:
        return 0;
    }
  }

  /* ================= peringkat & keadaan ================= */

  /** Urutan: skor terbanyak, lalu benar terbanyak, lalu salah tersedikit. Seri penuh (skor & benar sama) berbagi nomor. */
  private ranked(): { p: Player; rank: number }[] {
    const arr = [...this.players.values()].sort(
      (a, b) => b.stats.score - a.stats.score || b.stats.correct - a.stats.correct || a.stats.wrong - b.stats.wrong || a.id - b.id,
    );
    let rank = 0;
    return arr.map((p, i) => {
      const prev = arr[i - 1];
      if (!prev || prev.stats.score !== p.stats.score || prev.stats.correct !== p.stats.correct) rank = i + 1;
      return { p, rank };
    });
  }

  private rankOf(p: Player): { rank: number; count: number } {
    const row = this.ranked().find((r) => r.p === p);
    return { rank: row?.rank ?? 0, count: this.players.size };
  }

  private publicPlayer(p: Player, rank: number): PublicPlayer {
    const s = p.stats;
    return { id: p.id, name: p.name, avatar: p.avatar, online: p.online, left: p.left, score: s.score, correct: s.correct, wrong: s.wrong, streak: s.streak, maxStreak: s.maxStreak, rank };
  }

  hostState(now = this.now()): HostState {
    return {
      code: this.code,
      status: this.status,
      settings: this.settings,
      remainingMs: this.remainingMs(now),
      players: this.ranked().map(({ p, rank }) => this.publicPlayer(p, rank)),
      endReason: this.endReason,
      rejected: this.rejected,
    };
  }

  private board(): BoardRow[] {
    return this.ranked().map(({ p, rank }) => ({ rank, name: p.name, avatar: p.avatar, score: p.stats.score }));
  }

  studentState(p: Player, board: BoardRow[] | null = this.status === 'ended' ? this.board() : null): StudentState {
    return {
      code: this.code,
      status: this.status,
      token: p.token,
      me: { id: p.id, name: p.name, avatar: p.avatar },
      friends: this.status === 'lobby' || this.status === 'countdown' ? this.friendsOf(p) : [],
      settings: this.settings,
      seed: this.seed,
      stats: { ...p.stats },
      remainingMs: this.remainingMs(),
      ...this.rankOf(p),
      endReason: this.endReason,
      board,
    };
  }

  /** Avatar teman (selain p), yang terbaru bergabung dulu. Hanya dipakai ruang tunggu. */
  private friendsOf(p: Player): AvatarSpec[] {
    const out: AvatarSpec[] = [];
    const all = [...this.players.values()];
    for (let i = all.length - 1; i >= 0 && out.length < FRIENDS_MAX; i--) {
      const f = all[i];
      if (f && f !== p) out.push(f.avatar);
    }
    return out;
  }

  private pushHost(now: number): void {
    this.lastHostPush = now;
    this.hostDirty = false;
    this.emit(this.host, 'host:state', this.hostState(now));
  }

  /** Status ruangan berubah: semua siswa dan guru menerima keadaan lengkap saat itu juga. */
  private broadcastState(): void {
    const board = this.status === 'ended' ? this.board() : null;
    for (const { p, rank } of this.ranked()) {
      if (p.conn) this.emit(p.conn, 'student:state', { ...this.studentState(p, board), rank });
    }
    this.lastStudentSync = this.now();
    this.sentCount = this.players.size;
    this.avatarDirty = false;
    this.pushHost(this.now());
  }
}
