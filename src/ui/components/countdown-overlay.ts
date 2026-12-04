import { h, setText } from '../dom';
import { musicCue, uiSound } from '../ui-sound';

/**
 * Overlay hitung mundur layar penuh (DESIGN.md §4.24). Dipakai guru (papan skor, G4a) dan siswa (ruang tunggu, S2c).
 *
 * Komponen ini TIDAK punya timer: pemanggil memberi angka detik dari sumber waktu yang sudah ada (jam server yang
 * disinkronkan controller), jadi tetap sinkron dengan ruangan. Angka berubah → angka baru muncul dengan animasi pop.
 * Selama angka tampil, isi di belakang overlay tidak bisa disentuh maupun difokus (`inert` pada saudara elemen).
 * `finish()` menampilkan "Mulai!" lalu overlay memudar; pada fase itu overlay sudah tidak memblokir.
 * Pembaca layar: angka besar `aria-hidden`; pengumuman lewat live region tersembunyi di dalam overlay (layar di
 * belakang inert sehingga status layarnya tidak terbaca).
 */
export interface CountdownOverlay {
  el: HTMLElement;
  /** true selama angka atau "Mulai!" tampil. */
  readonly isShown: boolean;
  /** Tampilkan sisa detik (≥ 1). Angka yang sama tidak dianimasikan ulang. */
  show(seconds: number): void;
  /** Hitung mundur selesai: "Mulai!" lalu memudar. Tidak berbuat apa-apa bila overlay tidak tampil. */
  finish(): void;
  /** Sembunyikan langsung (kembali ke lobi, keluar ruangan, dll.). */
  hide(): void;
}

/** Cadangan bila `animationend` tidak datang (mis. tab tersembunyi). Lebih panjang dari --dur-countdown-go. */
const LEAVE_FALLBACK_MS = 1500;

export function createCountdownOverlay(id = 'countdown-overlay'): CountdownOverlay {
  const face = h('div', { class: 'countdown-overlay__face', 'aria-hidden': 'true' });
  const live = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  const el = h('div', { id, class: 'countdown-overlay', hidden: true }, face, live);
  let current: number | null = null;
  let leaving = false;
  let leaveTimer = 0;
  let blocked: HTMLElement[] = [];
  let returnFocus: Element | null = null;

  const render = (text: string, spoken: string, go = false): void => {
    setText(live, spoken);
    // elemen baru tiap angka → animasi pop selalu mulai dari awal
    face.replaceChildren(h('span', { class: go ? 'countdown-overlay__num countdown-overlay__num--go' : 'countdown-overlay__num' }, text));
  };

  const block = (): void => {
    if (blocked.length) return;
    returnFocus = document.activeElement;
    blocked = [...(el.parentElement?.children ?? [])].filter((c): c is HTMLElement => c !== el && c instanceof HTMLElement && !c.inert);
    for (const c of blocked) c.inert = true;
  };

  const unblock = (): void => {
    for (const c of blocked) c.inert = false;
    blocked = [];
    // kembalikan fokus (mis. tombol Akhiri guru) bila masih terlihat dan belum ada yang mengambil fokus
    const back = returnFocus;
    returnFocus = null;
    if (back instanceof HTMLElement && back.isConnected && !back.closest('[hidden]') && (document.activeElement === document.body || !document.activeElement)) {
      back.focus({ preventScroll: true });
    }
  };

  const reset = (): void => {
    window.clearTimeout(leaveTimer);
    leaving = false;
    current = null;
    el.classList.remove('is-leaving');
    el.hidden = true;
    face.replaceChildren();
    setText(live, '');
  };

  el.addEventListener('animationend', (e) => {
    if (e.target === el && leaving) reset();
  });

  return {
    el,
    get isShown() {
      return !el.hidden;
    },
    show(seconds) {
      const n = Math.max(1, Math.ceil(seconds));
      if (leaving) reset();
      if (n === current && !el.hidden) return;
      if (el.hidden) musicCue('countdown'); // musik menu keluar, musik game disiapkan
      current = n;
      el.hidden = false;
      block();
      render(String(n), `Permainan dimulai dalam ${n}…`);
      uiSound('count'); // ketukan per angka (sinkron dengan pop angka)
    },
    finish() {
      if (el.hidden || leaving) return;
      leaving = true;
      current = null;
      unblock();
      render('Mulai!', 'Mulai!', true);
      uiSound('go');
      musicCue('go');
      el.classList.add('is-leaving');
      leaveTimer = window.setTimeout(reset, LEAVE_FALLBACK_MS);
    },
    hide() {
      if (el.hidden) return;
      if (!leaving) musicCue('cancel'); // dibatalkan sebelum "Mulai!"
      unblock();
      reset();
    },
  };
}
