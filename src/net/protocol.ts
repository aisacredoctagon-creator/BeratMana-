/**
 * Protokol jaringan ruangan (WebSocket, JSON). Satu sumber tipe untuk klien (src/) dan server (server/).
 * Pola mengikuti Pacuan-Kuda: permintaan dengan balasan (ack), plus peristiwa dari server. Server adalah acuan
 * skor dan waktu; klien hanya menampilkan.
 *
 * Alur koneksi:
 *  - Guru: POST /api/rooms {settings?} → {code, hostToken}; lalu WS /ws?room=KODE dan kirim 'host:restore'.
 *    Ruangan boleh dibuat tanpa pengaturan (null = belum diatur); guru mengaturnya di lobi lewat 'host:settings'.
 *  - Siswa: WS /ws?room=KODE lalu kirim 'student:join' {code, name, token?} (token = sambung ulang).
 */
import type { EndReason, PlayerStats } from '../game/engine';
import type { AvatarSpec } from '../game/avatar';
import type { RoomSettings } from '../game/settings';
import type { Side } from '../generator';

/** Tanpa huruf/angka yang mirip: O/0, I/1 (sama seperti Pacuan-Kuda). */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

/** Rapikan kode ketikan siswa: huruf besar, hanya karakter alfabet kode, maksimal CODE_LENGTH. */
export function normalizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

export const isCode = (code: string): boolean =>
  code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));

/** Jumlah avatar teman yang dikirim ke ruang tunggu siswa (cukup untuk tumpukan 5 + "+N"). */
export const FRIENDS_MAX = 5;

export type RoomStatus = 'lobby' | 'countdown' | 'playing' | 'ended';

export interface PublicPlayer {
  id: number;
  name: string;
  avatar: AvatarSpec;
  /** Sedang terhubung. */
  online: boolean;
  /** Sudah menekan Keluar (tetap tercatat di hasil bila permainan sudah berjalan). */
  left: boolean;
  score: number;
  correct: number;
  wrong: number;
  streak: number;
  maxStreak: number;
  /** Peringkat tampil (seri berbagi nomor). */
  rank: number;
}

export interface HostState {
  code: string;
  status: RoomStatus;
  /** null = soal belum diatur guru (Mulai ditolak sampai diatur). */
  settings: RoomSettings | null;
  /** Hitung mundur: sisa hitung mundur. Bermain: sisa waktu permainan. Lainnya: durasi penuh / 0. */
  remainingMs: number;
  /** Semua siswa, urut peringkat (papan skor live guru bisa di-scroll sampai siswa terakhir). */
  players: PublicPlayer[];
  endReason: EndReason | null;
  /** Jumlah percobaan masuk yang ditolak karena permainan sudah mulai. */
  rejected: number;
}

export interface BoardRow {
  rank: number;
  name: string;
  avatar: AvatarSpec;
  score: number;
}

export interface StudentState {
  code: string;
  status: RoomStatus;
  /** Token sambung ulang (simpan per tab). */
  token: string;
  me: { id: number; name: string; avatar: AvatarSpec };
  /** Avatar teman di ruangan (selain aku), paling baru bergabung dulu, paling banyak FRIENDS_MAX. */
  friends: AvatarSpec[];
  /** null = soal belum diatur (hanya mungkin di lobi). */
  settings: RoomSettings | null;
  /** Seed urutan soal ronde ini (0 di lobi). */
  seed: number;
  stats: PlayerStats;
  remainingMs: number;
  rank: number;
  /** Jumlah siswa di ruangan. */
  count: number;
  endReason: EndReason | null;
  /** Papan hasil (hanya saat selesai). */
  board: BoardRow[] | null;
}

export interface AnswerReply {
  /** Statistik resmi setelah jawaban ini. */
  stats: PlayerStats;
  correct: boolean;
  rank: number;
  count: number;
  /** true bila nomor soal tidak cocok (jawaban diabaikan); klien menyamakan diri dengan `stats`. */
  stale?: boolean;
}

/** Permintaan klien → server, dengan balasan. */
export interface Requests {
  'host:restore': { req: { code: string; hostToken: string }; res: HostState };
  /** Atur/ubah soal; hanya saat lobi. Balasan = pengaturan yang disimpan server. */
  'host:settings': { req: RoomSettings; res: RoomSettings };
  'host:start': { req: Record<string, never>; res: Record<string, never> };
  'host:end': { req: Record<string, never>; res: Record<string, never> };
  'host:again': { req: Record<string, never>; res: Record<string, never> };
  'host:close': { req: Record<string, never>; res: Record<string, never> };
  'student:join': { req: { code: string; name: string; token?: string; avatar?: AvatarSpec }; res: StudentState };
  /** Ganti karakter; hanya saat lobi (setelah permainan mulai terkunci). */
  'student:avatar': { req: AvatarSpec; res: AvatarSpec };
  'student:answer': { req: { no: number; side: Side }; res: AnswerReply };
  'student:leave': { req: Record<string, never>; res: Record<string, never> };
}
export type Op = keyof Requests;

/** Peristiwa server → klien. */
export interface Events {
  /** Guru: keadaan lengkap ruangan (dikirim saat berubah, dibatasi ±4×/detik, dan tiap detik saat bermain). */
  'host:state': HostState;
  /** Guru: tab lain mengambil alih ruangan ini. */
  'host:replaced': Record<string, never>;
  /** Siswa: keadaan lengkap (saat status ruangan berubah). */
  'student:state': StudentState;
  /** Siswa: sinkron waktu + peringkat tiap detik saat bermain. */
  'student:tick': { remainingMs: number; rank: number; count: number };
  /** Semua: ruangan ditutup guru / kedaluwarsa. */
  closed: Record<string, never>;
}
export type EventName = keyof Events;

export type ErrorCode =
  | 'not-found'
  | 'locked'
  | 'name-empty'
  | 'name-rude'
  | 'name-taken'
  | 'avatar-locked'
  | 'full'
  | 'not-host'
  | 'no-players'
  | 'no-settings'
  | 'settings-locked'
  | 'not-playing'
  | 'stale'
  | 'bad-request'
  | 'rate'
  | 'server';

/** Pesan error berbahasa Indonesia (dipakai server; klien menampilkan apa adanya). */
export const ERROR_TEXT: Record<ErrorCode, string> = {
  'not-found': 'Kode tidak ditemukan atau ruangan sudah ditutup.',
  locked: 'Permainan sudah dimulai. Tunggu permainan berikutnya.',
  'name-empty': 'Tulis nama panggilanmu dulu.',
  'name-rude': 'Pakai nama panggilan yang sopan.',
  'name-taken': 'Nama ini sudah dipakai. Coba nama lain.',
  'avatar-locked': 'Karakter tidak bisa diganti setelah permainan dimulai.',
  full: 'Ruangan sudah penuh.',
  'not-host': 'Kamu bukan guru ruangan ini.',
  'no-players': 'Belum ada siswa. Tunggu minimal satu siswa.',
  'no-settings': 'Atur soal dulu sebelum mulai.',
  'settings-locked': 'Pengaturan soal hanya bisa diubah sebelum permainan dimulai.',
  'not-playing': 'Permainan tidak sedang berjalan.',
  stale: 'Soal sudah berganti.',
  'bad-request': 'Permintaan tidak sah.',
  rate: 'Terlalu cepat. Tunggu sebentar.',
  server: 'Gangguan di server. Coba lagi.',
};

/* ---------- bentuk pesan di kabel ---------- */
export interface WireRequest {
  id: number;
  op: Op;
  data?: unknown;
}

export type WireResponse =
  | { t: 'res'; id: number; ok: true; data: unknown }
  | { t: 'res'; id: number; ok: false; error: ErrorCode; message: string };

export interface WireEvent {
  t: 'ev';
  ev: EventName;
  data: unknown;
}

export type ServerMessage = WireResponse | WireEvent;

/** Balasan POST /api/rooms. */
export interface CreateRoomResponse {
  code: string;
  hostToken: string;
}
