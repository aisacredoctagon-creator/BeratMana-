/**
 * Kumpulan ruangan dalam satu proses (adaptor Node / server internal). Di Cloudflare tiap ruangan adalah
 * Durable Object tersendiri, jadi kelas ini tidak dipakai di sana.
 */
import { canonicalSettings, isValidSettings } from '../../src/game/settings';
import type { RoomSettings } from '../../src/game/settings';
import { normalizeCode } from '../../src/net/protocol';
import { roomCode } from './random';
import { Room } from './room';
import type { RoomOptions } from './room';

/** Ruangan dihapus setelah 2 jam tanpa aktivitas (sama seperti Pacuan-Kuda). */
const IDLE_MS = 2 * 60 * 60 * 1000;
const MAX_ROOMS = 300;

export class RoomManager {
  readonly rooms = new Map<string, Room>();

  constructor(private readonly opts: RoomOptions & { idleMs?: number; maxRooms?: number } = {}) {}

  /** Membuat ruangan baru. Tanpa pengaturan (undefined/null) = soal belum diatur. Null bila pengaturan tidak sah atau server penuh. */
  create(settings?: unknown): Room | null {
    const unset = settings === undefined || settings === null;
    if (!unset && !isValidSettings(settings)) return null;
    if (this.rooms.size >= (this.opts.maxRooms ?? MAX_ROOMS)) return null;
    const code = roomCode((c) => this.rooms.has(c));
    const room = new Room(code, unset ? null : canonicalSettings(settings as RoomSettings), this.opts);
    this.rooms.set(code, room);
    return room;
  }

  get(code: unknown): Room | null {
    const room = this.rooms.get(normalizeCode(code));
    return room && !room.closed ? room : null;
  }

  /** Dipanggil tiap ±250 ms: memajukan waktu semua ruangan dan membuang ruangan yang ditutup / menganggur. */
  tick(now = Date.now()): void {
    const idle = this.opts.idleMs ?? IDLE_MS;
    for (const [code, room] of this.rooms) {
      if (!room.closed && now - room.lastActive > idle) room.close();
      if (room.closed) {
        this.rooms.delete(code);
        continue;
      }
      try {
        room.tick(now);
      } catch (e) {
        console.error('Kesalahan tick ruangan', code, e);
      }
    }
  }
}
