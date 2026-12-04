import { DEFAULT_SETTINGS, sanitizeSettings } from '../game/settings';
import type { RoomSettings } from '../game/settings';

/**
 * Pembungkus localStorage. Bila tidak tersedia (mode privat, diblokir, quota penuh)
 * semua data jatuh ke memori selama sesi berjalan.
 */
const memory = new Map<string, string>();

let backing: Storage | null = null;
try {
  const probe = '__bm_probe__';
  window.localStorage.setItem(probe, '1');
  window.localStorage.removeItem(probe);
  backing = window.localStorage;
} catch {
  backing = null;
}

function read(key: string): string | null {
  if (backing) {
    try {
      const v = backing.getItem(key);
      if (v !== null) return v;
    } catch {
      /* jatuh ke memori */
    }
  }
  return memory.get(key) ?? null;
}

function write(key: string, value: string): void {
  memory.set(key, value);
  if (backing) {
    try {
      backing.setItem(key, value);
    } catch {
      /* tetap tersimpan di memori */
    }
  }
}

function readJSON<T>(key: string): T | null {
  const raw = read(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const KEY = {
  settings: 'bm.settings',
  audio: 'bm.audio',
  audioMix: 'bm.audio-mix',
} as const;

/** Pengaturan ruangan terakhir yang dipilih guru (dipakai lagi saat membuat ruangan berikutnya). */
export function loadSettings(): RoomSettings {
  const raw = readJSON<unknown>(KEY.settings);
  return raw === null ? { ...DEFAULT_SETTINGS } : sanitizeSettings(raw);
}

export function saveSettings(s: RoomSettings): void {
  write(KEY.settings, JSON.stringify(s));
}

export interface AudioPrefs {
  music: boolean;
  sfx: boolean;
}

export function loadAudioPrefs(): AudioPrefs {
  const raw = readJSON<Partial<AudioPrefs>>(KEY.audio);
  return { music: raw?.music !== false, sfx: raw?.sfx !== false };
}

export function saveAudioPrefs(p: AudioPrefs): void {
  write(KEY.audio, JSON.stringify(p));
}

/** Campuran suara: bisu global (tombol speaker di tiap layar) + volume tiap bus (0–1, pengali volume dasar). */
export interface AudioMix {
  muted: boolean;
  master: number;
  sfx: number;
  music: number;
}

export const DEFAULT_AUDIO_MIX: AudioMix = { muted: false, master: 1, sfx: 1, music: 1 };

const unit = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/** Data rusak / sebagian → nilai default per kolom (tidak pernah membisukan tanpa pilihan eksplisit). */
export function loadAudioMix(): AudioMix {
  const raw = readJSON<Partial<AudioMix>>(KEY.audioMix);
  const d = DEFAULT_AUDIO_MIX;
  return {
    muted: raw?.muted === true,
    master: unit(raw?.master, d.master),
    sfx: unit(raw?.sfx, d.sfx),
    music: unit(raw?.music, d.music),
  };
}

export function saveAudioMix(m: AudioMix): void {
  write(KEY.audioMix, JSON.stringify(m));
}
