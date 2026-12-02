import { DIFFICULTIES, DIFFICULTY_CONFIG, QCHOICES, QCHOICE_INFO, QTYPES, ROOM } from '../config/difficulty';
import type { Difficulty, QChoice } from '../config/difficulty';

/** Pengaturan ruangan yang dipilih guru. Satu sumber untuk klien dan server. */
export interface RoomSettings {
  difficulty: Difficulty;
  /** Jenis soal: satu tipe atau 'mix' (Campuran). */
  qtype: QChoice;
  /** Durasi permainan (detik), salah satu dari ROOM.durations. */
  duration: number;
}

export const DEFAULT_SETTINGS: RoomSettings = {
  difficulty: 'medium',
  qtype: 'mix',
  duration: ROOM.defaultDuration,
};

/** "1 menit", "2 menit", ... */
export function durationLabel(seconds: number): string {
  return `${Math.round(seconds / 60)} menit`;
}

/** Contoh: "Medium • Perkalian • 2 menit". */
export function settingsSummary(s: RoomSettings): string {
  return [DIFFICULTY_CONFIG[s.difficulty].label, QCHOICE_INFO[s.qtype].name, durationLabel(s.duration)].join(' • ');
}

/**
 * Membersihkan pengaturan dari storage atau dari jaringan supaya selalu valid.
 * Data versi lama (`types: [...]`, `mode`) dipetakan: satu tipe → tipe itu, lebih dari satu → Campuran.
 */
export function sanitizeSettings(raw: unknown): RoomSettings {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const difficulty = DIFFICULTIES.find((d) => d === o.difficulty) ?? DEFAULT_SETTINGS.difficulty;
  let qtype = QCHOICES.find((q) => q === o.qtype);
  if (!qtype && Array.isArray(o.types)) {
    const legacy = QTYPES.filter((t) => (o.types as unknown[]).includes(t));
    qtype = legacy.length === 1 ? legacy[0] : legacy.length > 1 ? 'mix' : undefined;
  }
  const duration = ROOM.durations.find((d) => d === o.duration) ?? DEFAULT_SETTINGS.duration;
  return { difficulty, qtype: qtype ?? DEFAULT_SETTINGS.qtype, duration };
}

/** Validasi ketat untuk server: hanya nilai yang persis dikenal, tanpa nilai bawaan diam-diam. */
export function isValidSettings(raw: unknown): raw is RoomSettings {
  if (typeof raw !== 'object' || raw === null) return false;
  const o = raw as Record<string, unknown>;
  return (
    DIFFICULTIES.some((d) => d === o.difficulty) &&
    QCHOICES.some((q) => q === o.qtype) &&
    ROOM.durations.some((d) => d === o.duration)
  );
}
