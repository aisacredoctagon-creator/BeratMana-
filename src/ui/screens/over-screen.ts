import type { EndReason, RunSummary } from '../../game/engine';
import { settingsSummary } from '../../game/settings';
import type { RoomSettings } from '../../game/settings';
import type { BoardRow } from '../../net/protocol';
import { createButton } from '../components/button';
import { icon } from '../components/icons';
import type { IconName } from '../components/icons';
import { createPill, createStarTile, pillIcon } from '../components/pill';
import type { PillVariant } from '../components/pill';
import { createPlayerList } from '../components/player-list';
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
 * Hasil siswa: skor, peringkat di ruangan, statistik, papan hasil, lalu tunggu guru (Main Lagi) atau Keluar.
 * Lihat DESIGN.md §10 (A14). Papan hasil masih sederhana (UI final di tahap berikutnya).
 */
export function createOverScreen(): OverScreen {
  const title = h('h2', { id: 'over-title', class: 'h2' }, 'Permainan Selesai');
  const score = createPill({ variant: 'score', lead: createStarTile(), label: 'Skor', value: '0' });
  score.el.classList.add('score-hero');

  const stat = (variant: PillVariant, ic: IconName, label: string) => createPill({ variant, lead: pillIcon(icon(ic)), label, value: '0' });
  const rank = stat('score', 'trophy', 'Peringkat');
  const accuracy = stat('time', 'target', 'Akurasi');
  const streak = stat('combo', 'streak', 'Combo maks');
  const counts = stat('level', 'check', 'Benar');
  score.value!.id = 'over-score';
  rank.value!.id = 'over-rank';
  accuracy.value!.id = 'over-accuracy';
  streak.value!.id = 'over-streak';
  counts.value!.id = 'over-counts';
  const summary = h('p', { id: 'over-summary', class: 'muted' });
  const board = createPlayerList({ id: 'over-board', label: 'Papan hasil', empty: 'Belum ada hasil.' });
  const note = h('p', { class: 'muted' }, 'Tunggu guru untuk main lagi, atau keluar dari ruangan.');
  const leaveBtn = createButton({ id: 'btn-home', label: 'Keluar', block: true });

  const el = h(
    'section',
    { id: 'screen-over', class: 'screen screen--over', hidden: true, 'aria-labelledby': 'over-title' },
    h(
      'div',
      { class: 'panel over' },
      title,
      score.el,
      h('div', { class: 'stats' }, rank.el, accuracy.el, streak.el, counts.el),
      summary,
      board.el,
      note,
      h('div', { class: 'over__actions' }, leaveBtn),
    ),
  );

  return {
    el,
    leaveBtn,
    render(d) {
      const s = d.summary;
      setText(title, OVER_TITLE[d.reason]);
      setText(score.value!, fmt(s.score));
      setText(rank.value!, d.rank > 0 ? `${d.rank} / ${d.count}` : '-');
      setText(accuracy.value!, `${s.accuracy}%`);
      setText(streak.value!, String(s.maxStreak));
      setText(counts.value!, countsText(s));
      setText(summary, settingsSummary(d.settings));
      board.render(d.board.map((b, i) => ({ key: i, name: b.name, avatar: b.avatar, rank: b.rank, value: fmt(b.score), self: b.name === d.me })));
    },
  };
}
