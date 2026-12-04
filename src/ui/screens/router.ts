import { playTitleTilt } from '../components/title';
import { $ } from '../dom';

/**
 * Layar aplikasi. Guru: home → lobby → live → result. Siswa: join → wait → game → over.
 * Hanya satu layar tampil; elemen layar dibuat sekali oleh main.ts.
 */
export type ScreenId = 'home' | 'lobby' | 'live' | 'result' | 'join' | 'wait' | 'game' | 'over';

const IDS: Record<ScreenId, string> = {
  home: 'screen-home',
  lobby: 'screen-lobby',
  live: 'screen-live',
  result: 'screen-result',
  join: 'screen-join',
  wait: 'screen-wait',
  game: 'screen-game',
  over: 'screen-over',
};

/** Layar yang memuat judul beranimasi ("BERAT?" miring setiap kali layar dimasuki). */
const WITH_TITLE: readonly ScreenId[] = ['home', 'join', 'game'];

let titleImpact: (() => void) | undefined;
let current: ScreenId | null = null;
const screenListeners: Array<(id: ScreenId) => void> = [];

/** Dipanggil setiap kali layar aktif berganti (main.ts: memilih musik latar layar itu). */
export function onScreenChange(fn: (id: ScreenId) => void): void {
  screenListeners.push(fn);
}

/** Dipasang sekali oleh main.ts: SFX saat "BERAT?" membentur sudut miring (mengikuti toggle SFX lewat AudioManager). */
export function setTitleImpact(fn: () => void): void {
  titleImpact = fn;
}

export function showScreen(id: ScreenId): void {
  const changed = id !== current;
  current = id;
  for (const key of Object.keys(IDS) as ScreenId[]) {
    const el = document.getElementById(IDS[key]);
    if (el) el.hidden = key !== id;
  }
  if (changed) for (const fn of screenListeners) fn(id);
  if (changed && WITH_TITLE.includes(id)) {
    const title = $(IDS[id]).querySelector<HTMLElement>('.title-line');
    if (title) playTitleTilt(title, titleImpact);
  }
}

export function currentScreen(): ScreenId {
  return current ?? 'home';
}
