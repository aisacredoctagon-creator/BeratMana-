/**
 * Hasil akhir: podium (juara 1 tengah dan tertinggi, 2 kiri, 3 kanan) + daftar peringkat 4 dan seterusnya.
 * Dipakai layar hasil guru dan siswa. Di atas blok: avatar besar (±55–60% lebar blok, juara 1 sedikit lebih besar). Blok
 * podium pendek berwarna sesuai peringkat (emas/perak/perunggu) berisi angka peringkat timbul (3D), nama, lalu skor. Warna dan tinggi blok mengikuti PERINGKAT (seri berbagi warna/tinggi),
 * posisi mengikuti urutan. Slot kosong (pemain < 3) tampil sebagai blok bayangan bergaris putus (tanpa avatar), jadi
 * tata letak tidak bergeser dan tidak berlubang. Juara 1 (semua yang seri): mahkota emas melayang + kilau (SVG dekoratif); konfeti statis di sekitar
 * tiap avatar (CSS). Lihat DESIGN.md §4.23, A106 dan A107.
 */
import type { AvatarSpec } from '../../game/avatar';
import { h } from '../dom';
import { createAvatar, setAvatar } from './avatar';
import { createPlayerList } from './player-list';

export interface ResultEntry {
  rank: number;
  name: string;
  avatar: AvatarSpec;
  score: number;
  /** Ditandai "kamu" (layar siswa). */
  self?: boolean;
}

const fmt = (n: number): string => n.toLocaleString('id-ID');

const NS = 'http://www.w3.org/2000/svg';

/** Bintang kilau 4 sudut berpusat di (x, y) dengan jari-jari r (satuan viewBox). */
const sparkle = (x: number, y: number, r: number): string =>
  `<path class="podium__spark" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z"/>`;

/**
 * Hiasan juara 1: tiga kilau dekat avatar. Kanvas = avatar + 15% tiap sisi (viewBox -15..115, satuan persen avatar),
 * badan hewan ±18–82. Warna lewat kelas (token di stage.css). Tampil hanya untuk peringkat 1 (CSS).
 */
function createSparkles(): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'podium__deco');
  svg.setAttribute('viewBox', '-15 -15 130 130');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  // markup statis milik kode ini
  svg.innerHTML = sparkle(10, 12, 8) + sparkle(92, 8, 6) + sparkle(100, 58, 4.5);
  return svg;
}

let crownSeq = 0;

/** Bintang kilau 4 sudut untuk mahkota (satuan viewBox mahkota). */
const crownSpark = (cls: string, x: number, y: number, r: number): string =>
  `<path class="crown__spark ${cls}" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z"/>`;

/**
 * Mahkota juara 1 (A114): SVG datar membulat, gradien emas + kilau kecil. Pembungkus `.podium__crown` (posisi + miring) →
 * `.crown__float` (naik-turun) → glow (denyut) + SVG (mahkota + 4 kilau berkedip bergantian). Warna lewat kelas/token di
 * stage.css; id gradien unik per instans supaya aman walau ada beberapa (seri). Dekoratif.
 */
function createCrown(): HTMLElement {
  const id = `crown-grad-${++crownSeq}`;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'crown__svg');
  svg.setAttribute('viewBox', '-14 -20 128 98');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  // markup statis milik kode ini
  svg.innerHTML =
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="crown__stop crown__stop--hi"/><stop offset="0.55" class="crown__stop crown__stop--mid"/><stop offset="1" class="crown__stop crown__stop--lo"/></linearGradient></defs>` +
    `<path class="crown__body" fill="url(#${id})" d="M10 58L6 16Q6 11 11 14L32 34L46 8Q50 2 54 8L68 34L89 14Q94 11 94 16L90 58Z"/>` +
    `<rect class="crown__band" x="9" y="54" width="82" height="13" rx="6.5"/>` +
    `<path class="crown__shine" d="M19 30L16 49"/>` +
    `<circle class="crown__ball" cx="8" cy="13" r="5"/><circle class="crown__ball" cx="50" cy="5" r="5.5"/><circle class="crown__ball" cx="92" cy="13" r="5"/>` +
    `<circle class="crown__gem" cx="50" cy="40" r="5"/><circle class="crown__gem-hi" cx="48.4" cy="38.4" r="1.6"/>` +
    crownSpark('crown__spark--1', -6, 4, 7) +
    crownSpark('crown__spark--2', 108, -2, 6) +
    crownSpark('crown__spark--3', 112, 48, 5) +
    crownSpark('crown__spark--4', 22, -14, 4.5);
  return h('span', { class: 'podium__crown', 'aria-hidden': 'true' }, h('span', { class: 'crown__float' }, h('span', { class: 'crown__glow' }), svg));
}

/** Urutan tampil kiri → kanan: [juara 2, juara 1, juara 3]; angka = indeks di daftar urut peringkat. */
export const PODIUM_ORDER = [1, 0, 2] as const;

export interface ResultBoard {
  el: HTMLElement;
  render(rows: ResultEntry[]): void;
}

export function createResultBoard(o: { id: string; label: string }): ResultBoard {
  const slots = PODIUM_ORDER.map((index) => {
    const avatar = createAvatar({ animal: 'cat', accessory: 'none' }, 'lg');
    const name = h('span', { class: 'podium__name' });
    const score = h('span', { class: 'podium__score' });
    // angka hanya hiasan visual: peringkat sudah dibacakan lewat aria-label slot
    const badge = h('span', { class: 'podium__num', 'aria-hidden': 'true' });
    const you = h('span', { class: 'podium__you' }, 'kamu');
    const el = h(
      'li',
      { class: 'podium__slot', 'data-place': String(index + 1), 'data-empty': 'true' },
      h('span', { class: 'podium__who' }, h('span', { class: 'podium__halo' }, avatar, createSparkles(), createCrown())),
      h('span', { class: 'podium__block' }, badge, name, score),
      you,
    );
    return { el, avatar, name, score, badge, index };
  });
  const podium = h('ol', { class: 'podium', 'aria-label': o.label }, ...slots.map((s) => s.el));
  const rest = createPlayerList({ id: `${o.id}-rest`, label: 'Peringkat 4 dan seterusnya', empty: '', tone: 'stage' }); // warna mengikuti token panggung (terang di layar guru)
  const el = h('div', { id: o.id, class: 'result-board' }, podium, rest.el);

  return {
    el,
    render(rows) {
      for (const s of slots) {
        const r = rows[s.index];
        s.el.dataset.empty = String(!r);
        if (!r) {
          // slot kosong = blok bayangan (warna/tinggi menurut posisi); isi lama dibersihkan
          delete s.el.dataset.tier;
          s.el.dataset.self = 'false';
          s.name.textContent = '';
          s.score.textContent = '';
          s.badge.textContent = '';
          s.el.removeAttribute('aria-label');
          s.el.setAttribute('aria-hidden', 'true');
          continue;
        }
        s.el.removeAttribute('aria-hidden');
        setAvatar(s.avatar, r.avatar);
        s.name.textContent = r.name;
        s.score.textContent = fmt(r.score);
        s.badge.textContent = String(r.rank);
        s.el.dataset.tier = String(Math.min(3, Math.max(1, r.rank)));
        s.el.dataset.self = String(!!r.self);
        s.el.setAttribute('aria-label', `Peringkat ${r.rank}: ${r.name}, ${fmt(r.score)} poin`);
      }
      const others = rows.slice(3);
      rest.el.hidden = others.length === 0;
      rest.render(others.map((r, i) => ({ key: i, name: r.name, avatar: r.avatar, rank: r.rank, value: fmt(r.score), self: r.self })));
    },
  };
}
