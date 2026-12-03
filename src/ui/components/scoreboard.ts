/**
 * Papan skor live guru (G4b): SEMUA siswa, urut peringkat, di dalam wadah yang bisa di-scroll. Lihat DESIGN.md §4.22.
 *
 * Tiap siswa = satu `<li>` yang menetap (kunci = id siswa) dan diurutkan ulang di DOM. Perpindahan memakai FLIP:
 * First (posisi sebelum, termasuk transform yang sedang berjalan) → urutkan ulang → Last → Invert (translateY) →
 * Play (transisi transform ke 0). Hanya transform/opacity; semua baca DOM dikumpulkan dalam satu tahap supaya tidak
 * terjadi layout berulang (lancar untuk 30+ siswa). Baris yang naik mendapat kilau + lencana ▲, yang turun lencana ▼.
 * Hanya baris TERATAS untuk peringkat 1, 2, dan 3 (skor > 0) yang berwarna penuh emas/perak/perunggu; siswa seri di
 * peringkat yang sama di bawahnya dan peringkat 4+ hanya bergaris di atas putih.
 * Tidak pernah menggulir otomatis: posisi scroll milik pengguna (`overflow-anchor: none` di CSS).
 */
import type { AvatarSpec } from '../../game/avatar';
import { h, prefersReducedMotion } from '../dom';
import { createAvatar, setAvatar } from './avatar';
import { icon } from './icons';

const COUNT_MS = 500; // = --dur-board-count
const FLASH_MS = 1400; // = --dur-board-flash

export interface BoardEntry {
  key: number;
  name: string;
  avatar: AvatarSpec;
  score: number;
  /** Nomor peringkat tampil (seri berbagi nomor). */
  rank: number;
  /** Terputus / sudah keluar: diredupkan + keterangan teks. */
  away?: string | null;
}

/** Nilai tampil saat hitung-naik: easeOut dari `from` ke `to`, t ∈ [0, 1]; selalu bilangan bulat. */
export function countValue(from: number, to: number, t: number): number {
  if (t >= 1) return to;
  const e = 1 - (1 - Math.max(0, t)) ** 3;
  return Math.round(from + (to - from) * e);
}

export type BoardTier = 'gold' | 'silver' | 'bronze' | 'none';

/**
 * Warna tiap baris (urutan = urutan tampil): hanya baris PERTAMA dengan peringkat 1, 2, dan 3 yang diberi
 * emas/perak/perunggu; siswa seri di bawahnya tanpa warna. Tanpa warna selama skor masih 0 (semua seri di awal).
 */
export function boardTiers(entries: readonly { rank: number; score: number }[]): BoardTier[] {
  const taken = new Set<number>();
  return entries.map(({ rank, score }) => {
    if (score <= 0 || rank > 3 || taken.has(rank)) return 'none';
    taken.add(rank);
    return rank === 1 ? 'gold' : rank === 2 ? 'silver' : 'bronze';
  });
}

const fmt = (n: number): string => n.toLocaleString('id-ID');

interface Row {
  el: HTMLLIElement;
  rank: HTMLElement;
  name: HTMLElement;
  note: HTMLElement;
  score: HTMLElement;
  avatar: HTMLElement;
  delta: HTMLElement;
  shown: number;
  target: number;
  raf: number;
  flash: number;
  /** Indeks tampil terakhir (untuk mendeteksi naik/turun). */
  index: number;
  label: string;
}

export interface Scoreboard {
  el: HTMLElement;
  /** `entries` sudah urut peringkat (dari server); semua ditampilkan. */
  render(entries: BoardEntry[]): void;
}

export function createScoreboard(o: { id: string; label: string; empty: string }): Scoreboard {
  const rows = new Map<number, Row>();
  const list = h('ol', { id: o.id, class: 'board', 'aria-label': o.label });
  const empty = h('p', { class: 'board__empty' }, o.empty);
  const scroller = h('div', { class: 'board-scroll' }, list, empty);
  const el = h('div', { class: 'board-wrap' }, scroller);

  /* fade tepi hanya di sisi yang masih punya isi tersembunyi */
  const edges = (): void => {
    const max = scroller.scrollHeight - scroller.clientHeight;
    scroller.dataset.fadeTop = String(scroller.scrollTop > 1);
    scroller.dataset.fadeBottom = String(max - scroller.scrollTop > 1);
  };
  scroller.addEventListener('scroll', edges, { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(edges).observe(scroller);

  const paint = (r: Row, n: number): void => {
    r.shown = n;
    r.score.textContent = fmt(n);
  };

  const setScore = (r: Row, to: number, animate: boolean): void => {
    if (r.target === to && r.score.textContent !== '') return;
    window.cancelAnimationFrame(r.raf);
    const from = r.shown;
    r.target = to;
    if (!animate || prefersReducedMotion() || from === to) {
      paint(r, to);
      return;
    }
    const t0 = performance.now();
    const tick = (now: number): void => {
      const t = (now - t0) / COUNT_MS;
      paint(r, countValue(from, to, t));
      r.raf = t < 1 ? window.requestAnimationFrame(tick) : 0;
    };
    r.raf = window.requestAnimationFrame(tick);
  };

  const create = (e: BoardEntry, index: number): Row => {
    const avatar = createAvatar(e.avatar, 'thumb');
    const rank = h('span', { class: 'board__rank' });
    const delta = h('span', { class: 'board__delta', 'aria-hidden': 'true' });
    const name = h('span', { class: 'board__name' });
    const note = h('span', { class: 'board__note' });
    const score = h('span', { class: 'board__score' });
    const li = h(
      'li',
      { class: 'board__row' },
      h('span', { class: 'board__place' }, rank, delta),
      avatar,
      h('span', { class: 'board__who' }, name, note),
      score,
    );
    return { el: li, rank, name, note, score, avatar, delta, shown: 0, target: 0, raf: 0, flash: 0, index, label: '' };
  };

  /** Kilau/denyut (naik) atau hanya lencana (turun) sesaat. */
  const flash = (r: Row, dir: 'up' | 'down'): void => {
    window.clearTimeout(r.flash);
    r.delta.replaceChildren(icon(dir === 'up' ? 'caretUp' : 'caretDown'));
    // mulai ulang animasi bila berpindah lagi sebelum selesai (frame berikutnya, tanpa memaksa layout per baris)
    delete r.el.dataset.move;
    window.requestAnimationFrame(() => {
      r.el.dataset.move = dir;
    });
    r.flash = window.setTimeout(() => {
      delete r.el.dataset.move;
      r.delta.replaceChildren();
    }, FLASH_MS);
  };

  return {
    el,
    render(entries) {
      empty.hidden = entries.length > 0;
      list.hidden = entries.length === 0;
      const reduced = prefersReducedMotion();

      // F: posisi sekarang (termasuk transform yang sedang berjalan) — satu tahap baca
      const first = new Map<number, number>();
      if (!reduced) for (const [key, r] of rows) first.set(key, r.el.getBoundingClientRect().top);

      // perbarui isi + urutan DOM (hanya memindahkan node yang tidak di tempatnya)
      const live = new Set<number>();
      const moved: { r: Row; dir: 'up' | 'down' }[] = [];
      const tiers = boardTiers(entries);
      entries.forEach((e, i) => {
        live.add(e.key);
        let r = rows.get(e.key);
        const fresh = !r;
        if (!r) {
          r = create(e, i);
          rows.set(e.key, r);
        }
        if (list.children[i] !== r.el) list.insertBefore(r.el, list.children[i] ?? null);
        if (!fresh && i !== r.index) moved.push({ r, dir: i < r.index ? 'up' : 'down' });
        r.index = i;
        r.el.dataset.tier = tiers[i] ?? 'none';
        r.el.dataset.away = e.away ? 'true' : 'false';
        if (r.rank.textContent !== String(e.rank)) r.rank.textContent = String(e.rank);
        if (r.name.textContent !== e.name) r.name.textContent = e.name;
        r.note.textContent = e.away ?? '';
        r.note.hidden = !e.away;
        setAvatar(r.avatar, e.avatar);
        setScore(r, e.score, !fresh);
        const label = `Peringkat ${e.rank}: ${e.name}, ${fmt(e.score)} poin${e.away ? `, ${e.away}` : ''}`;
        if (r.label !== label) {
          r.label = label;
          r.el.setAttribute('aria-label', label);
        }
      });
      for (const [key, r] of rows) {
        if (live.has(key)) continue;
        window.cancelAnimationFrame(r.raf);
        window.clearTimeout(r.flash);
        r.el.remove();
        rows.delete(key);
      }

      for (const m of moved) flash(m.r, m.dir);

      if (!reduced && first.size) {
        // L + I: lepas transform lama (tulis semua), baca posisi baru (satu tahap), pasang balikan (tulis semua)
        const shifting: { r: Row; dy: number }[] = [];
        for (const [key, top] of first) {
          const r = rows.get(key);
          if (!r || !live.has(key)) continue;
          r.el.style.transition = 'none';
          r.el.style.transform = '';
          shifting.push({ r, dy: top });
        }
        for (const s of shifting) s.dy -= s.r.el.getBoundingClientRect().top;
        const active = shifting.filter((s) => Math.abs(s.dy) > 0.5);
        for (const s of active) s.r.el.style.transform = `translateY(${s.dy}px)`;
        // P: satu reflow, lalu transisi ke posisi akhir
        if (active.length) void list.offsetHeight;
        for (const s of shifting) s.r.el.style.transition = '';
        for (const s of active) s.r.el.style.transform = '';
      }
      edges();
    },
  };
}
