/**
 * Sesi ruangan di perangkat ini (pola Pacuan-Kuda: token disimpan supaya refresh / koneksi putus bisa masuk lagi).
 *  - Guru: localStorage, jadi ruangan bisa dibuka lagi setelah browser ditutup tanpa sengaja.
 *  - Siswa: sessionStorage, per TAB: refresh tetap masuk lagi, dan beberapa tab di satu browser = siswa berbeda
 *    (memudahkan uji 1 guru + beberapa siswa di satu komputer).
 */
import { parseAvatar } from '../game/avatar';
import type { AvatarSpec } from '../game/avatar';

export interface HostSession {
  code: string;
  hostToken: string;
}

export interface StudentSession {
  code: string;
  name: string;
  token: string;
}

const HOST_KEY = 'bm:host';
const STUDENT_KEY = 'bm:student';

function store(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function read<T>(kind: 'local' | 'session', key: string, valid: (v: Record<string, unknown>) => boolean): T | null {
  try {
    const raw = store(kind)?.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as unknown;
    return typeof v === 'object' && v !== null && valid(v as Record<string, unknown>) ? (v as T) : null;
  } catch {
    return null;
  }
}

function write(kind: 'local' | 'session', key: string, value: unknown): void {
  try {
    if (value === null) store(kind)?.removeItem(key);
    else store(kind)?.setItem(key, JSON.stringify(value));
  } catch {
    /* penyimpanan diblokir: sesi hanya hidup selama halaman terbuka */
  }
}

const isStr = (v: unknown): v is string => typeof v === 'string';

export const hostSession = {
  load: (): HostSession | null => read<HostSession>('local', HOST_KEY, (v) => isStr(v.code) && isStr(v.hostToken)),
  save: (s: HostSession | null): void => write('local', HOST_KEY, s),
};

export const studentSession = {
  load: (): StudentSession | null => read<StudentSession>('session', STUDENT_KEY, (v) => isStr(v.code) && isStr(v.name) && isStr(v.token)),
  save: (s: StudentSession | null): void => write('session', STUDENT_KEY, s),
};

/** Karakter terakhir pilihan siswa di perangkat ini (localStorage): jadi bawaan saat masuk ruangan berikutnya. */
const AVATAR_KEY = 'bm:avatar';
export const avatarPref = {
  load: (): AvatarSpec | null => {
    try {
      const raw = store('local')?.getItem(AVATAR_KEY);
      return raw ? parseAvatar(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  },
  save: (a: AvatarSpec): void => write('local', AVATAR_KEY, a),
};
