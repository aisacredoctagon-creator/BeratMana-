import { createButton } from '../components/button';
import { createAudioToggle, createSymbolButton } from '../components/controls';
import { createModal } from '../components/modal';
import type { Modal } from '../components/modal';
import { icon } from '../components/icons';
import { h } from '../dom';

export interface MenuModal {
  modal: Modal;
  resumeBtn: HTMLButtonElement;
  quitBtn: HTMLButtonElement;
  /** Toggle Musik/SFX (tersimpan di localStorage). */
  musicToggle: HTMLButtonElement;
  sfxToggle: HTMLButtonElement;
}

/**
 * Pop-up Pause saat bermain (bottom sheet di layar sempit): toggle Musik/SFX lalu Lanjut / Keluar dari Ruangan.
 * Waktu ruangan tetap berjalan (satu timer untuk semua siswa), jadi tidak ada jeda.
 */
export function createMenuModal(): MenuModal {
  const resumeBtn = createButton({ id: 'btn-resume', label: 'Lanjut', variant: 'primary', block: true });
  const quitBtn = createButton({ id: 'btn-quit', label: 'Keluar dari Ruangan', block: true });
  quitBtn.dataset.sfx = 'back';
  const musicToggle = createAudioToggle({ id: 'tgl-music-pause', kind: 'music' });
  const sfxToggle = createAudioToggle({ id: 'tgl-sfx-pause', kind: 'sfx' });
  const modal = createModal({
    id: 'overlay-pause',
    title: 'Pause',
    body: [
      h('p', { class: 'sheet__note' }, 'Waktu tetap berjalan.'),
      h('div', { class: 'toggles' }, musicToggle, sfxToggle),
    ],
    actions: [h('div', { class: 'sheet__actions' }, resumeBtn, quitBtn)],
  });
  return { modal, resumeBtn, quitBtn, musicToggle, sfxToggle };
}

export interface HowtoModal {
  modal: Modal;
  /** Tombol X (Tutup) di pojok kanan atas; fokus awal saat panel dibuka. */
  closeBtn: HTMLButtonElement;
}

const key = (k: string) => h('kbd', {}, k);

/** Lencana panah kecil berwarna tombol jawab (dekoratif; kata "biru"/"merah" sudah ada di teks). */
const arrowChip = (side: 'left' | 'right') =>
  h('span', { class: `howto-arrow howto-arrow--${side}`, 'aria-hidden': 'true' }, icon(side === 'left' ? 'arrowLeft' : 'arrowRight'));

/** Isi "Cara Main" (dipakai modal siswa dan info di lobi guru). */
export function createHowtoList(): HTMLOListElement {
  return h(
    'ol',
    { class: 'sheet__list' },
    h('li', {}, 'Tiap sisi punya ', h('b', {}, 'hitungan'), '. ', h('b', {}, 'Berat = hasil hitungan'), ', bukan ukuran gambar. Bulu bisa lebih berat dari Batu!'),
    h('li', {}, 'Tekan tombol biru ', arrowChip('left'), ' bila sisi ', h('b', {}, 'kiri'), ' lebih berat, tombol merah ', arrowChip('right'), ' bila sisi ', h('b', {}, 'kanan'), ' lebih berat.'),
    h('li', {}, 'Semua siswa mendapat soal yang sama dan berpacu dengan waktu yang sama. Jawab sebanyak mungkin sebelum waktu habis!'),
    h('li', {}, 'Combo naik tiap 5 jawaban benar berturut-turut (×2, ×3, … maks ×5). Salah = combo kembali ke ×1.'),
    h('li', {}, 'Keyboard: ', key('←'), ' ', key('→'), ' atau ', key('A'), ' ', key('D'), ' menjawab, ', key('P'), ' / ', key('Esc'), ' pause.'),
  );
}

/** Modal "Cara Main". */
export function createHowtoModal(): HowtoModal {
  const closeBtn = createSymbolButton({ id: 'btn-howto-close', label: 'Tutup', icon: 'close' });
  const modal = createModal({ id: 'overlay-howto', title: 'Cara Main', wide: true, body: [createHowtoList()], closeButton: closeBtn });
  return { modal, closeBtn };
}
