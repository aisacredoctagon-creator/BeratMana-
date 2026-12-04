/**
 * Tabel hasil sederhana (G5 guru, desktop): kartu berisi tabel Peringkat | Nama | Skor untuk SEMUA peserta, urut
 * peringkat dari server. Header tabel menempel (sticky); isi di-scroll di dalam kartu. Baris 1–3 diberi aksen halus
 * warna podium (`data-tier`), baris lain zebra tipis. Lihat DESIGN.md §4.27.
 */
import { h } from '../dom';

export interface ResultTableRow {
  rank: number;
  name: string;
  score: number;
}

export interface ResultTable {
  el: HTMLElement;
  render(rows: readonly ResultTableRow[]): void;
}

const fmt = (n: number): string => n.toLocaleString('id-ID');

export function createResultTable(o: { id: string; label: string }): ResultTable {
  const body = h('tbody', {});
  const table = h(
    'table',
    { class: 'rtable__table' },
    h('caption', { class: 'sr-only' }, o.label),
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { scope: 'col', class: 'rtable__rank', title: 'Peringkat' }, h('span', { 'aria-hidden': 'true' }, '#'), h('span', { class: 'sr-only' }, 'Peringkat')),
        h('th', { scope: 'col', class: 'rtable__name' }, 'Nama'),
        h('th', { scope: 'col', class: 'rtable__score' }, 'Skor'),
      ),
    ),
    body,
  );
  // area scroll bisa difokus (keyboard: panah/PageDown) dan punya nama untuk pembaca layar
  const scroller = h('div', { class: 'rtable__scroll', tabindex: '0', role: 'region', 'aria-label': o.label }, table);
  const el = h('div', { id: o.id, class: 'rtable' }, scroller);

  return {
    el,
    render(rows) {
      body.replaceChildren(
        ...rows.map((r) => {
          const tr = h(
            'tr',
            { class: 'rtable__row' },
            h('td', { class: 'rtable__rank' }, h('span', { class: 'rtable__badge' }, String(r.rank))),
            h('td', { class: 'rtable__name', title: r.name }, r.name),
            h('td', { class: 'rtable__score' }, fmt(r.score)),
          );
          if (r.rank <= 3) tr.dataset.tier = String(r.rank);
          return tr;
        }),
      );
    },
  };
}
