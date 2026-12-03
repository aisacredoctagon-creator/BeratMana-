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
export function createPlayerList(o: { id: string; label: string; empty: string | HTMLElement; layout?: 'list' | 'grid'; tone?: 'stage' }): {
  el: HTMLElement;
  render(rows: PlayerRow[]): void;
} {
  const grid = o.layout === 'grid';
  const list = h('ol', { id: o.id, class: ['plist', grid ? 'plist--grid' : '', o.tone === 'stage' ? 'plist--stage' : ''].filter(Boolean).join(' '), 'aria-label': o.label });
  // keadaan kosong: teks bawaan, atau elemen buatan pemanggil (mis. ilustrasi lobi guru)
  const empty = typeof o.empty === 'string' ? h('p', { class: 'plist__empty' }, o.empty) : o.empty;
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

  // pembaruan bertahap: baris dengan isi yang sama dipertahankan (simpul DOM tidak dibuat ulang), hanya yang berubah diganti
  const nodes = new Map<string | number, { sig: string; el: HTMLElement }>();
  const signature = (r: PlayerRow): string =>
    [r.name, r.avatar ? `${r.avatar.animal}|${r.avatar.accessory}` : '', r.rank, r.value, r.detail, r.self, r.away].join('');

  return {
    el,
    render(rows) {
      empty.hidden = rows.length > 0;
      list.hidden = rows.length === 0;
      const seen = new Set<string | number>();
      const ordered: HTMLElement[] = [];
      for (const r of rows) {
        seen.add(r.key);
        const sig = signature(r);
        let n = nodes.get(r.key);
        if (!n || n.sig !== sig) {
          n?.el.remove();
          const el = (grid ? tile : row)(r);
          n = { sig, el };
          nodes.set(r.key, n);
        }
        ordered.push(n.el);
      }
      for (const [key, n] of nodes) {
        if (!seen.has(key)) {
          n.el.remove();
          nodes.delete(key);
        }
      }
      // urutan DOM = urutan baris; simpul yang sudah di tempatnya tidak disentuh
      ordered.forEach((el, i) => {
        if (list.children[i] !== el) list.insertBefore(el, list.children[i] ?? null);
      });
    },
  };
}
