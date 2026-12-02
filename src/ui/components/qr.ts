import qrcode from 'qrcode-generator';
import { h } from '../dom';

/**
 * Kode QR sebagai SVG (pustaka qrcode-generator, sama dengan Pacuan-Kuda). Warna dari CSS (`.qr` memakai token),
 * ukuran mengikuti wadah (svg scalable). Lihat DESIGN.md §4.16.
 */
export function createQr(text: string, label: string): HTMLElement {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const box = h('div', { class: 'qr', role: 'img', 'aria-label': label });
  box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  return box;
}
