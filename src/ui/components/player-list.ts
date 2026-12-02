import type { AvatarSpec } from '../../game/avatar';
import { h } from '../dom';
import { createAvatar } from './avatar';

export interface PlayerRow {
  key: string | number;
  name: string;
  /** Karakter siswa (hewan + aksesori). */
  avatar?: AvatarSpec;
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
 * `layout: 'grid'` = kotak avatar + nama (lobi guru, rapi untuk puluhan siswa); bawaan `list` = baris.
 * Lihat DESIGN.md §4.17.
 */
export function createPlayerList(o: { id: string; label: string; empty: string; layout?: 'list' | 'grid'; tone?: 'stage' }): {
  el: HTMLElement;
  render(rows: PlayerRow[]): void;
} {
  const grid = o.layout === 'grid';
  const list = h('ol', { id: o.id, class: ['plist', grid ? 'plist--grid' : '', o.tone === 'stage' ? 'plist--stage' : ''].filter(Boolean).join(' '), 'aria-label': o.label });
  const empty = h('p', { class: 'plist__empty' }, o.empty);
  const el = h('div', { class: 'plist-wrap' }, list, empty);

  const tile = (r: PlayerRow): HTMLElement =>
    h(
      'li',
      { class: 'plist__tile', 'data-away': r.away ? 'true' : null },
      r.avatar ? createAvatar(r.avatar, 'thumb') : null,
      h('span', { class: 'plist__tile-name' }, r.name),
      r.away ? h('span', { class: 'plist__tile-note' }, r.away) : null,
    );

  const row = (r: PlayerRow): HTMLElement =>
    h(
      'li',
      { class: 'plist__row', 'data-self': r.self ? 'true' : null, 'data-away': r.away ? 'true' : null },
      r.rank !== null ? h('span', { class: 'plist__rank' }, String(r.rank)) : null,
      r.avatar ? createAvatar(r.avatar, 'sm') : null,
      h(
        'span',
        { class: 'plist__main' },
        h('span', { class: 'plist__name' }, r.name, r.self ? h('span', { class: 'plist__tag' }, 'kamu') : null),
        r.detail || r.away ? h('span', { class: 'plist__detail' }, [r.detail, r.away].filter(Boolean).join(' · ')) : null,
      ),
      r.value !== undefined ? h('span', { class: 'plist__value' }, r.value) : null,
    );

  return {
    el,
    render(rows) {
      empty.hidden = rows.length > 0;
      list.hidden = rows.length === 0;
      list.replaceChildren(...rows.map(grid ? tile : row));
    },
  };
}
