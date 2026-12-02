import { DIFFICULTIES, DIFFICULTY_CONFIG, QTYPES, QTYPE_INFO, ROOM } from '../config/difficulty';
import type { Difficulty, QType } from '../config/difficulty';

/** Pengaturan ruangan yang dipilih guru. Satu sumber untuk klien dan server. */
export interface RoomSettings {
  difficulty: Difficulty;
  /** Jenis soal: satu atau lebih tipe (urutan baku = urutan QTYPES, tanpa duplikat, tidak kosong). Banyak tipe = soal diacak di antaranya. */
  types: QType[];
  /** Durasi permainan (detik), salah satu dari ROOM.durations. */
  duration: number;
}

export const DEFAULT_SETTINGS: RoomSettings = {
  difficulty: 'medium',
  types: ['add', 'mul'],
  duration: ROOM.defaultDuration,
};

/** "1 menit", "2 menit", ... */
export function durationLabel(seconds: number): string {
  return `${Math.round(seconds / 60)} menit`;
}

/** Nama jenis soal untuk ringkasan: "Perkalian", "Tambah, Kali", atau "Semua jenis". */
export function typesLabel(types: readonly QType[]): string {
  if (types.length === QTYPES.length) return 'Semua jenis';
  return types.length === 1 ? QTYPE_INFO[types[0] as QType].name : types.map((t) => QTYPE_INFO[t].short).join(', ');
}

/** Contoh: "Medium • Tambah, Kali • 2 menit". */
export function settingsSummary(s: RoomSettings): string {
  return [DIFFICULTY_CONFIG[s.difficulty].label, typesLabel(s.types), durationLabel(s.duration)].join(' • ');
}

/** Tipe yang dikenal, tanpa duplikat, dalam urutan baku. */
const canonicalTypes = (list: readonly unknown[]): QType[] => QTYPES.filter((t) => list.includes(t));

/** Salinan pengaturan dengan urutan tipe baku (klien dan server membangkitkan soal dari daftar yang persis sama). */
export function canonicalSettings(s: RoomSettings): RoomSettings {
  return { difficulty: s.difficulty, types: canonicalTypes(s.types), duration: s.duration };
}

/**
 * Membersihkan pengaturan dari storage atau dari jaringan supaya selalu valid.
 * Data versi lama dipetakan: `qtype` tunggal → [tipe itu], 'mix' → semua tipe.
 */
export function sanitizeSettings(raw: unknown): RoomSettings {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const difficulty = DIFFICULTIES.find((d) => d === o.difficulty) ?? DEFAULT_SETTINGS.difficulty;
  let types = Array.isArray(o.types) ? canonicalTypes(o.types) : [];
  if (types.length === 0 && o.qtype === 'mix') types = [...QTYPES];
  if (types.length === 0) types = canonicalTypes([o.qtype]);
  if (types.length === 0) types = [...DEFAULT_SETTINGS.types];
  const duration = ROOM.durations.find((d) => d === o.duration) ?? DEFAULT_SETTINGS.duration;
  return { difficulty, types, duration };
}

/** Validasi ketat untuk server: hanya nilai yang persis dikenal, tanpa nilai bawaan diam-diam. */
export function isValidSettings(raw: unknown): raw is RoomSettings {
  if (typeof raw !== 'object' || raw === null) return false;
  const o = raw as Record<string, unknown>;
  const types = o.types;
  return (
    DIFFICULTIES.some((d) => d === o.difficulty) &&
    Array.isArray(types) &&
    types.length >= 1 &&
    types.every((t) => QTYPES.some((q) => q === t)) &&
    new Set(types).size === types.length &&
    ROOM.durations.some((d) => d === o.duration)
  );
}
