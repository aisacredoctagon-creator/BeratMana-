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

import { AudioManager } from './services/audio';
import { setAudioToggle } from './ui/components/controls';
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
import { currentScreen, setTitleImpact } from './ui/screens/router';
import { createJoinScreen, createWaitScreen } from './ui/screens/student-screens';
import { StudentController } from './ui/student-controller';
import { studentSession } from './net/session-store';

installSpringEasing();
installFocusModality();

/* ================= merakit layar dari komponen ================= */
const audio = new AudioManager();
audio.startMusic(); // baru benar-benar berbunyi setelah interaksi pertama (aturan autoplay)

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

// bunyi klik untuk tombol UI (tombol jawab, menu, dan toggle SFX punya bunyi/aturan sendiri)
document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn || btn.classList.contains('answer')) return;
  if (['btn-pause', 'btn-resume', 'tgl-sfx-pause'].includes(btn.id)) return;
  audio.play('click');
});
lobby.settingsEl.addEventListener('change', () => audio.play('click')); // pilihan di pop-up Atur Permainan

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
