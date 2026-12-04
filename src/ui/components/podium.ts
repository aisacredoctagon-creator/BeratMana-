/**
 * Hasil akhir: podium (juara 1 tengah dan tertinggi, 2 kiri, 3 kanan) + daftar peringkat 4 dan seterusnya.
 * Dipakai layar hasil guru dan siswa. Di atas blok: avatar besar (±55–60% lebar blok, juara 1 sedikit lebih besar). Blok
 * podium pendek berwarna sesuai peringkat (emas/perak/perunggu) berisi angka peringkat timbul (3D), nama, lalu skor. Warna dan tinggi blok mengikuti PERINGKAT (seri berbagi warna/tinggi),
 * posisi mengikuti urutan. Slot kosong (pemain < 3) tetap menempati tempatnya (visibility), jadi tata letak tidak
 * bergeser. Lihat DESIGN.md §4.23.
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
      h('span', { class: 'podium__who' }, avatar),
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
        if (!r) continue;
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
