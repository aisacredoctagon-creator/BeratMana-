import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components/button.css';
import './styles/components/card.css';
import './styles/components/title.css';
import './styles/components/pill.css';
import './styles/components/controls.css';
import './styles/components/hud.css';
import './styles/components/combo-notice.css';
import './styles/components/seesaw.css';
import './styles/components/overlay.css';
import './styles/components/room.css';
import './styles/components/avatar.css';
import './styles/components/stage.css';
import './styles/components/result-table.css';
import './styles/components/countdown-overlay.css';
import './styles/screens/title.css';
import './styles/screens/game.css';
import './styles/screens/room.css';
import './styles/motion.css';

import { AudioManager, SFX_NAMES } from './services/audio';
import type { Sfx } from './services/audio';
import { createSoundButton, setAudioToggle } from './ui/components/controls';
import { createCountdownOverlay } from './ui/components/countdown-overlay';
import { $, h } from './ui/dom';
import { installSpringEasing } from './ui/effects';
import { installFocusModality } from './ui/focus-modality';
import { GameView } from './ui/game-view';
import { HostController } from './ui/host-controller';
import { createGameScreen } from './ui/screens/game-screen';
import { createHomeScreen, createLiveScreen, createLobbyScreen, createResultScreen } from './ui/screens/host-screens';
import { createHowtoModal, createMenuModal } from './ui/screens/overlays';
import { createOverScreen } from './ui/screens/over-screen';
import { currentScreen, onScreenChange, setTitleImpact } from './ui/screens/router';
import type { ScreenId } from './ui/screens/router';
import { createJoinScreen, createWaitScreen } from './ui/screens/student-screens';
import { StudentController } from './ui/student-controller';
import { setMusicCue, setUiSound } from './ui/ui-sound';
import { studentSession } from './net/session-store';

installSpringEasing();
installFocusModality();

/* ================= merakit layar dari komponen ================= */
const audio = new AudioManager();

const home = createHomeScreen();
const lobby = createLobbyScreen();
const live = createLiveScreen();
const result = createResultScreen();
const join = createJoinScreen();
const wait = createWaitScreen();
const gameScreen = createGameScreen();
const over = createOverScreen();
const menu = createMenuModal();
const howto = createHowtoModal();
const countdown = createCountdownOverlay(); // satu overlay hitung mundur untuk guru dan siswa
const soundBtn = createSoundButton();

$('app').append(
  home.el,
  lobby.el,
  live.el,
  result.el,
  join.el,
  wait.el,
  gameScreen.el,
  over.el,
  menu.modal.el,
  howto.modal.el,
  countdown.el,
  h('div', { id: 'flash', class: 'flash', 'aria-hidden': 'true' }),
  h('div', { id: 'sr-status', class: 'sr-only', role: 'status', 'aria-live': 'polite' }),
);
// semua layar mulai tersembunyi; controller memilih layar pertama
for (const el of [home.el, lobby.el, live.el, result.el, join.el, wait.el, gameScreen.el, over.el]) el.hidden = true;
setTitleImpact(() => audio.play('thud')); // SFX "buk" saat judul jatuh (mengikuti toggle SFX)

/* ================= audio ================= */
setUiSound((name) => audio.play(name)); // komponen UI (modal, hitung mundur, salin link, podium, …)

/* ---------- musik latar: menu (layar non-gameplay) dan game (hanya saat bermain) ---------- */
// Berbunyi hanya setelah gestur pertama (aturan autoplay); permintaan sebelum itu dicatat lalu dimulai dengan fade-in.
const GAMEPLAY: readonly ScreenId[] = ['game', 'live'];
let musicScreen: ScreenId | null = null;
onScreenChange((id) => {
  const fromGame = musicScreen !== null && GAMEPLAY.includes(musicScreen);
  musicScreen = id;
  if (GAMEPLAY.includes(id)) {
    // masuk lewat hitung mundur → musik game menunggu "Mulai!" (isyarat 'go'); bergabung di tengah permainan → langsung
    queueMicrotask(() => {
      if (!countdown.isShown && currentScreen() === id) audio.player.cue('game');
    });
    return;
  }
  // hasil/keluar dari permainan: musik game keluar sebelum fanfare podium, menu kembali setelah reveal
  audio.player.cue(fromGame ? 'after-game' : 'menu');
  // lobi/ruang tunggu: unduh data musik game di latar (terkompresi saja; decode baru saat hitung mundur)
  if (id === 'lobby' || id === 'wait') audio.music.prefetch('game');
});
setMusicCue((c) => audio.player.cue(c)); // hitung mundur / "Mulai!" / batal / detik terakhir
// data musik menu diunduh setelah halaman interaktif (tidak memblokir render); decode saat gestur pertama
window.addEventListener(
  'load',
  () => {
    const fetchMenu = (): void => audio.music.prefetch('menu');
    // Safari < 18 tidak punya requestIdleCallback
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fetchMenu, { timeout: 3000 });
    else setTimeout(fetchMenu, 1000);
  },
  { once: true },
);

// tombol speaker (bisu global): hanya di lobi guru; layar game memakai toggle di pop-up Dijeda
lobby.soundSlot.append(soundBtn);
const syncMute = (): void => {
  soundBtn.setAttribute('aria-pressed', String(!audio.mix.muted));
  soundBtn.title = audio.mix.muted ? 'Suara mati' : 'Suara';
};
audio.onMixChange(syncMute);
syncMute();
soundBtn.addEventListener('click', () => {
  audio.setMuted(!audio.mix.muted);
  audio.play('select'); // hanya terdengar saat menyalakan kembali
});

const syncAudio = (): void => {
  setAudioToggle(menu.musicToggle, audio.prefs.music);
  setAudioToggle(menu.sfxToggle, audio.prefs.sfx);
};
audio.onChange(syncAudio);
syncAudio();
menu.musicToggle.addEventListener('click', () => audio.setMusic(!audio.prefs.music));
menu.sfxToggle.addEventListener('click', () => {
  audio.setSfx(!audio.prefs.sfx);
  audio.play('click');
});

// audio dibuka pada gestur pertama (tap/klik/tombol apa pun): AudioContext dibuat + di-resume di dalam handler gestur
audio.armGestureUnlock();

// Bunyi tombol UI. Satu gestur = satu bunyi (gerbang di AudioManager):
// 1) capture: tombol ber-data-sfx memainkan bunyinya sendiri ('back', 'select', …) atau 'none' (bunyi menyusul, mis. salin);
// 2) handler tombol itu sendiri (mis. membuka pop-up → 'open') — dilewati bila langkah 1 sudah berbunyi;
// 3) bubbling: bunyi umum (utama = 'press', lainnya = 'click' lama) bila belum ada bunyi antarmuka.
const SFX_SET = new Set<string>(SFX_NAMES);
document.addEventListener(
  'click',
  (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-sfx]');
    if (!btn || btn.disabled) return;
    const name = btn.dataset.sfx ?? '';
    if (SFX_SET.has(name)) audio.play(name as Sfx);
    else audio.claimUi();
  },
  true,
);
document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn || btn.classList.contains('answer') || btn.dataset.sfx) return;
  if (['btn-pause', 'btn-resume', 'tgl-sfx-pause', 'btn-sound'].includes(btn.id)) return; // berbunyi sendiri
  audio.play(btn.classList.contains('btn--primary') ? 'press' : 'click');
});
// toggle / pilihan (segmented, chip) di semua layar: denting kecil
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t instanceof HTMLInputElement && (t.type === 'radio' || t.type === 'checkbox')) audio.play('select');
});

/* ================= alur: guru atau siswa ================= */
const game = new GameView(audio, gameScreen, menu);
const student = new StudentController({ join, wait, over, howto, countdown }, game, audio);
const host = new HostController({ home, lobby, live, result, countdown });

menu.resumeBtn.addEventListener('click', () => game.closeMenu());
menu.quitBtn.addEventListener('click', () => {
  menu.modal.close();
  void student.leave();
});
howto.closeBtn.addEventListener('click', () => howto.modal.close());
howto.modal.el.addEventListener('click', (e) => {
  if (e.target === howto.modal.el) howto.modal.close();
});

// Link/QR siswa = ?room=KODE (atau ?join untuk form kosong). Halaman tanpa parameter = guru (beranda "Buat Ruangan").
const params = new URLSearchParams(location.search);
if (params.has('room') || params.has('join') || studentSession.load()) student.init(params.get('room'));
else host.init();

/* ================= keyboard ================= */
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (howto.modal.isOpen) {
    if (e.key === 'Escape') howto.modal.close();
    else howto.modal.handleKey(e);
    return;
  }
  if (menu.modal.isOpen) {
    if (e.key === 'Escape' || e.key.toLowerCase() === 'p') game.closeMenu();
    else menu.modal.handleKey(e);
    return;
  }

  const key = e.key.toLowerCase();
  if (currentScreen() !== 'game' || e.repeat) return;
  if (key === 'arrowleft' || key === 'a') {
    e.preventDefault();
    game.answer('left');
  } else if (key === 'arrowright' || key === 'd') {
    e.preventDefault();
    game.answer('right');
  } else if (key === 'p' || key === 'escape') {
    game.openMenu();
  }
});

/* ================= tab disembunyikan ================= */
// waktu ruangan tetap berjalan; hanya audio yang dibisukan saat tab tersembunyi
document.addEventListener('visibilitychange', () => audio.setActive(!document.hidden));

/* ================= PWA ================= */
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}

/* ================= panel debug (hanya dev server) ================= */
// `?debug` atau tombol ` membuka panel untuk lompat ke state layar (G1–G5, S1–S6). Dibuang dari build produksi.
if (import.meta.env.DEV) void import('./debug/debug-jump').then((m) => m.installDebug());
// dev saja: pegangan AudioManager untuk skrip uji (mencatat SFX yang benar-benar diputar)
if (import.meta.env.DEV) (window as unknown as { __bmAudio?: AudioManager }).__bmAudio = audio;
