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

const fmt = (n: number): string => n.toLocaleString('id-ID');

/** Isi box "Benar": soal benar / soal yang dijawab (benar + salah), mis. "12 / 15"; "0 / 0" bila belum ada yang dijawab. */
export const countsText = (s: Pick<RunSummary, 'correct' | 'answered'>): string => `${s.correct} / ${s.answered}`;

/** Satu baris statistik kecil di bawah podium. */
export const statsText = (s: Pick<RunSummary, 'correct' | 'answered' | 'accuracy' | 'maxStreak'>): string =>
  `Akurasi ${s.accuracy}% · Combo maks ${s.maxStreak} · Benar ${countsText(s)}`;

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
 * Hasil siswa: peringkat + skor sendiri di atas, podium 3 besar, daftar peringkat 4+, lalu Keluar (guru yang menentukan
 * Main Lagi). Panggung gelap yang sama dengan layar hasil guru. Lihat DESIGN.md §4.23.
 */
export function createOverScreen(): OverScreen {
  const title = h('h2', { id: 'over-title', class: 'stage__title' }, 'Permainan Selesai');
  const rank = h('b', { id: 'over-rank' }, '-');
  const total = h('span', { id: 'over-count', class: 'over-me__of' });
  const line = h('p', { id: 'over-me-line', class: 'over-me__rank' }, 'Kamu peringkat ', rank, total);
  const score = h('b', { id: 'over-score' }, '0');
  const me = h('div', { class: 'over-me' }, line, h('p', { class: 'over-me__score' }, score, ' poin'));
  const board = createResultBoard({ id: 'over-board', label: 'Podium juara' });
  const summary = h('p', { id: 'over-summary', class: 'stage__sub' });
  const leaveBtn = createButton({ id: 'btn-home', label: 'Keluar', block: true });

  const el = h(
    'section',
    { id: 'screen-over', class: 'screen screen--stage screen--scroll', hidden: true, 'aria-labelledby': 'over-title' },
    h('div', { class: 'stage stage--result' }, h('header', { class: 'stage__head' }, title), me, board.el, summary, h('div', { class: 'stage__actions' }, leaveBtn)),
  );

  return {
    el,
    leaveBtn,
    render(d) {
      const s = d.summary;
      setText(title, OVER_TITLE[d.reason]);
      setText(rank, d.rank > 0 ? String(d.rank) : '-');
      setText(total, d.rank > 0 ? ` dari ${d.count} siswa` : '');
      setText(score, fmt(s.score));
      setText(summary, statsText(s));
      board.render(d.board.map((b) => ({ rank: b.rank, name: b.name, avatar: b.avatar, score: b.score, self: b.name === d.me })));
    },
  };
}
