import { h } from '../dom';

export interface PlayerRow {
  key: string | number;
  name: string;
  /** Peringkat (null = tidak ditampilkan, mis. di lobi). */
  rank: number | null;
  /** Teks kanan (skor, atau kosong). */
  value?: string;
  /** Teks kecil di bawah nama (mis. "8 benar · 2 salah"). */
  detail?: string;
  /** Ditandai (mis. "kamu"). */
  self?: boolean;
  /** Terputus / sudah keluar: diredupkan + keterangan teks (bukan hanya warna). */
  away?: string | null;
}

/**
 * Daftar pemain (lobi guru, papan skor, hasil). Satu komponen; isi diganti utuh tiap pembaruan (≤ 200 baris).
 * Lihat DESIGN.md §4.17.
 */
export function createPlayerList(o: { id: string; label: string; empty: string }): {
  el: HTMLElement;
  render(rows: PlayerRow[]): void;
} {
  const list = h('ol', { id: o.id, class: 'plist', 'aria-label': o.label });
  const empty = h('p', { class: 'plist__empty' }, o.empty);
  const el = h('div', { class: 'plist-wrap' }, list, empty);
  return {
    el,
    render(rows) {
      empty.hidden = rows.length > 0;
      list.hidden = rows.length === 0;
      list.replaceChildren(
        ...rows.map((r) =>
          h(
            'li',
            { class: 'plist__row', 'data-self': r.self ? 'true' : null, 'data-away': r.away ? 'true' : null },
            r.rank !== null ? h('span', { class: 'plist__rank' }, String(r.rank)) : null,
            h(
              'span',
              { class: 'plist__main' },
              h('span', { class: 'plist__name' }, r.name, r.self ? h('span', { class: 'plist__tag' }, 'kamu') : null),
              r.detail || r.away ? h('span', { class: 'plist__detail' }, [r.detail, r.away].filter(Boolean).join(' · ')) : null,
            ),
            r.value !== undefined ? h('span', { class: 'plist__value' }, r.value) : null,
          ),
        ),
      );
    },
  };
}
