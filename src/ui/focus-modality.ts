/**
 * Modalitas input terakhir pada `<html data-input="pointer|keyboard">` (DESIGN.md §4.25).
 *
 * Browser kadang menampilkan cincin :focus-visible untuk fokus dari skrip (`.focus()` saat pindah layar) walau pengguna
 * menyentuh/mengklik, misalnya fokus berpindah dari kolom teks ke tombol "Keluar". Dalam mode "pointer" tokens.css
 * membuat --focus-ring transparan, jadi cincin hanya tampil setelah navigasi keyboard (Tab, panah, Enter/Spasi di luar
 * kolom teks). Mengetik di kolom teks (termasuk keyboard virtual HP) tidak mengubah mode.
 */
const NAV_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Escape', 'Enter', ' ']);
const ALWAYS_NAV = new Set(['Tab', 'Escape']);

const isTextField = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement &&
  (t.isContentEditable || t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(t.type)));

export function installFocusModality(root: HTMLElement = document.documentElement): void {
  const set = (mode: 'pointer' | 'keyboard'): void => {
    if (root.dataset.input !== mode) root.dataset.input = mode;
  };
  // awal: fokus awal dari skrip (sebelum ada interaksi) tidak bercincin
  set('pointer');
  window.addEventListener('pointerdown', () => set('pointer'), true);
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !NAV_KEYS.has(e.key)) return;
      if (!ALWAYS_NAV.has(e.key) && isTextField(e.target)) return;
      set('keyboard');
    },
    true,
  );
}
