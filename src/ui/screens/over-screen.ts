import type { EndReason, RunSummary } from '../../game/engine';
import type { RoomSettings } from '../../game/settings';
import type { BoardRow } from '../../net/protocol';
import { createButton } from '../components/button';
import { createResultBoard } from '../components/podium';
import { h, setText } from '../dom';

export interface OverData {
  summary: RunSummary;
  settings: RoomSettings;
  reason: EndReason;
  rank: number;
  count: number;
  /** Papan hasil semua siswa (urut peringkat). */
  board: BoardRow[];
  /** Nama siswa ini (ditandai di papan). */
  me: string;
}

export const OVER_TITLE: Record<EndReason, string> = {
  time: 'Waktu Habis!',
  host: 'Permainan Selesai',
  'all-left': 'Permainan Selesai',
};

export interface OverScreen {
  el: HTMLElement;
  leaveBtn: HTMLButtonElement;
  render(d: OverData): void;
}

/**
 * Hasil siswa: "Kamu peringkat N dari M siswa" di atas, podium 3 besar, daftar peringkat 4+, lalu Keluar (guru yang
 * menentukan Main Lagi). Skor sendiri terlihat di podium/daftar (baris "kamu"); tanpa statistik akurasi/combo.
 * Layar bisa di-scroll dengan padding area aman. Lihat DESIGN.md §4.23.
 */
export function createOverScreen(): OverScreen {
  const title = h('h2', { id: 'over-title', class: 'stage__title' }, 'Permainan Selesai');
  const rank = h('b', { id: 'over-rank' }, '-');
  const total = h('span', { id: 'over-count', class: 'over-me__of' });
  const line = h('p', { id: 'over-me-line', class: 'over-me__rank' }, 'Kamu peringkat ', rank, total);
  const me = h('div', { class: 'over-me' }, line);
  const board = createResultBoard({ id: 'over-board', label: 'Podium juara' });
  const leaveBtn = createButton({ id: 'btn-home', label: 'Keluar', block: true });

  const el = h(
    'section',
    { id: 'screen-over', class: 'screen screen--stage screen--scroll', hidden: true, 'aria-labelledby': 'over-title' },
    h('div', { class: 'stage stage--result' }, h('header', { class: 'stage__head' }, title), me, board.el, h('div', { class: 'stage__actions' }, leaveBtn)),
  );

  return {
    el,
    leaveBtn,
    render(d) {
      setText(title, OVER_TITLE[d.reason]);
      setText(rank, d.rank > 0 ? String(d.rank) : '-');
      setText(total, d.rank > 0 ? ` dari ${d.count} siswa` : '');
      board.render(d.board.map((b) => ({ rank: b.rank, name: b.name, avatar: b.avatar, score: b.score, self: b.name === d.me })));
    },
  };
}
