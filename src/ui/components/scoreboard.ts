/**
 * Papan skor live guru: maks 5 baris teratas. Tiap siswa = satu baris DOM yang menetap (kunci = id siswa); posisinya
 * ditentukan variabel CSS `--_i` (translateY = indeks × langkah baris) dengan transisi `transform`, jadi saat peringkat
 * bertukar baris meluncur mulus tanpa mengukur DOM. Skor naik dengan hitung-naik singkat. Lihat DESIGN.md §4.22.
 */
import type { AvatarSpec } from '../../game/avatar';
import { LIVE_BOARD_ROWS } from '../../net/protocol';
import { h, prefersReducedMotion } from '../dom';
import { createAvatar, setAvatar } from './avatar';

export const BOARD_SLOTS = LIVE_BOARD_ROWS;
const MOVE_MS = 400; // = --dur-board-move (menunda penghapusan baris yang turun dari 5 besar)
const COUNT_MS = 500; // = --dur-board-count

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

const fmt = (n: number): string => n.toLocaleString('id-ID');

interface Row {
  el: HTMLLIElement;
  rank: HTMLElement;
  name: HTMLElement;
  note: HTMLElement;
  score: HTMLElement;
  avatar: HTMLElement;
  shown: number;
  target: number;
  raf: number;
  leaving: number;
}

export interface Scoreboard {
  el: HTMLElement;
  /** `entries` sudah urut peringkat; hanya 5 pertama yang ditampilkan. */
  render(entries: BoardEntry[]): void;
}

export function createScoreboard(o: { id: string; label: string; empty: string }): Scoreboard {
  const rows = new Map<number, Row>();
  const list = h('ol', { id: o.id, class: 'board', 'aria-hidden': 'true' });
  // daftar teks untuk pembaca layar, urut benar (baris visual tidak diurutkan ulang di DOM agar transisinya tidak putus)
  const sr = h('ol', { class: 'sr-only', 'aria-label': o.label });
  const empty = h('p', { class: 'board__empty' }, o.empty);
  const el = h('div', { class: 'board-wrap' }, list, sr, empty);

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

  const create = (e: BoardEntry): Row => {
    const avatar = createAvatar(e.avatar, 'thumb');
    const rank = h('span', { class: 'board__rank' });
    const name = h('span', { class: 'board__name' });
    const note = h('span', { class: 'board__note' });
    const score = h('span', { class: 'board__score' });
    const li = h('li', { class: 'board__row' }, rank, avatar, h('span', { class: 'board__who' }, name, note), score);
    return { el: li, rank, name, note, score, avatar, shown: 0, target: 0, raf: 0, leaving: 0 };
  };

  return {
    el,
    render(entries) {
      const top = entries.slice(0, BOARD_SLOTS);
      empty.hidden = entries.length > 0;
      list.hidden = entries.length === 0;
      const live = new Set<number>();
      top.forEach((e, i) => {
        live.add(e.key);
        let r = rows.get(e.key);
        const fresh = !r;
        if (!r) {
          r = create(e);
          rows.set(e.key, r);
        }
        if (r.leaving) {
          window.clearTimeout(r.leaving);
          r.leaving = 0;
          delete r.el.dataset.state;
        }
        r.el.style.setProperty('--_i', String(i));
        if (fresh) list.append(r.el);
        r.el.dataset.first = String(i === 0); // hanya baris teratas yang disorot (seri/skor 0 tidak membuat semua baris emas)
        r.el.dataset.away = e.away ? 'true' : 'false';
        r.rank.textContent = String(e.rank);
        r.name.textContent = e.name;
        r.note.textContent = e.away ?? '';
        r.note.hidden = !e.away;
        setAvatar(r.avatar, e.avatar);
        setScore(r, e.score, !fresh);
      });
      // keluar dari 5 besar: turun satu slot sambil memudar, lalu dihapus
      for (const [key, r] of rows) {
        if (live.has(key) || r.leaving) continue;
        r.el.dataset.state = 'out';
        r.el.style.setProperty('--_i', String(BOARD_SLOTS));
        r.leaving = window.setTimeout(() => {
          window.cancelAnimationFrame(r.raf);
          r.el.remove();
          rows.delete(key);
        }, MOVE_MS);
      }
      sr.replaceChildren(...top.map((e) => h('li', {}, `Peringkat ${e.rank}: ${e.name}, ${fmt(e.score)} poin${e.away ? `, ${e.away}` : ''}`)));
    },
  };
}
