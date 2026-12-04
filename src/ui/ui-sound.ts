import type { Sfx } from '../services/audio';
import type { MusicCue as UiMusicCue } from '../services/music';

/**
 * Jembatan bunyi untuk komponen UI (modal, hitung mundur, salin link, …) tanpa mengimpor AudioManager:
 * main.ts memasang pemutarnya sekali (`setUiSound`). Sebelum dipasang (mis. tes) panggilan diabaikan.
 */
let player: ((name: Sfx) => void) | null = null;

export function setUiSound(fn: (name: Sfx) => void): void {
  player = fn;
}

export function uiSound(name: Sfx): void {
  player?.(name);
}

/**
 * Isyarat musik dari UI (main.ts menerjemahkannya ke MusicPlayer):
 * - 'countdown': hitung mundur mulai → musik menu keluar, musik game di-decode.
 * - 'go': "Mulai!" → musik game masuk.
 * - 'cancel': hitung mundur dibatalkan → musik menu kembali.
 * - 'ending': ±1 detik terakhir permainan → musik game keluar sebelum podium/hasil.
 */
export type MusicCue = Extract<UiMusicCue, 'countdown' | 'go' | 'cancel' | 'ending'>;

let cue: ((c: MusicCue) => void) | null = null;

export function setMusicCue(fn: (c: MusicCue) => void): void {
  cue = fn;
}

export function musicCue(c: MusicCue): void {
  cue?.(c);
}
