/**
 * Papan skor live guru (G4b): SEMUA siswa, urut peringkat, di dalam wadah yang bisa di-scroll. Lihat DESIGN.md §4.22.
 *
 * Tiap siswa = satu `<li>` yang menetap (kunci = id siswa); baris, avatar, dan teksnya tidak pernah dibuat ulang.
 * Anti-kedip/anti-getar (DESIGN.md A93):
 *  - Urutan DOM diperbarui dengan pemindahan MINIMAL: baris yang urutan relatifnya tetap (subbarisan naik terpanjang)
 *    tidak disentuh; hanya baris yang benar-benar menyalip yang dipindah, lewat `moveBefore` bila ada (animasi dan
 *    transisi yang sedang berjalan dipertahankan) atau `insertBefore`.
 *  - Animasi masuk (`data-enter`) hanya untuk baris baru dan dilepas setelah selesai; baris tidak punya animasi dasar,
 *    jadi memasang/melepas `data-move` atau memindah node tidak memutar ulang fade masuk (penyebab kedip sebelumnya).
 *  - Lencana ▲/▼ dan kilau/denyut per baris berganti/diulang paling cepat sekali per `FLASH_REPEAT_MS`: siswa seri yang
 *    saling salip bolak-balik tidak membuat lencana berkedip merah-hijau dan kilau menyala terus.
 *  - FLIP hanya untuk baris yang posisi tata letaknya BERUBAH; baris yang sedang meluncur ke tujuan yang sama dibiarkan
 *    (tidak diulang dari awal sehingga tidak tersentak). Semua baca DOM dalam satu tahap, semua tulis dalam satu tahap.
 *  - Pembaruan dikumpulkan per frame (`requestAnimationFrame`): beberapa keadaan dalam satu frame = satu render.
 * Hanya transform/opacity. Hanya baris TERATAS untuk peringkat 1, 2, dan 3 (skor > 0) yang berwarna penuh.
 * Tidak pernah menggulir otomatis: posisi scroll milik pengguna (`overflow-anchor: none` di CSS).
 */
import type { AvatarSpec } from '../../game/avatar';
import { h, prefersReducedMotion } from '../dom';
import { createAvatar, setAvatar } from './avatar';
import { icon } from './icons';

const COUNT_MS = 500; // = --dur-board-count
const FLASH_MS = 1400; // = --dur-board-flash
/** Kilau/denyut baris yang terus naik diputar ulang paling cepat setelah selang ini (bukan tiap pembaruan). */
const FLASH_REPEAT_MS = 900;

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

/**
 * Kunci yang TIDAK perlu dipindah di DOM saat urutan berubah dari `prev` ke `next`: subbarisan naik terpanjang dari
 * posisi lama di dalam urutan baru (O(n log n)). Kunci baru (tidak ada di `prev`) tidak pernah termasuk.
 * Contoh: satu siswa melonjak dari 30 ke 1 → hanya siswa itu yang dipindah (bukan 29 siswa lain).
 */
export function stableKeys(prev: readonly number[], next: readonly number[]): Set<number> {
  const at = new Map(prev.map((k, i) => [k, i]));
  const seq = next.filter((k) => at.has(k));
  const pos = seq.map((k) => at.get(k)!);
  const tails: number[] = []; // indeks di seq: ujung terkecil subbarisan naik sepanjang i+1
  const parent = new Array<number>(seq.length).fill(-1);
  pos.forEach((p, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pos[tails[mid]!]! < p) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) parent[i] = tails[lo - 1]!;
    tails[lo] = i;
  });
  const keep = new Set<number>();
  for (let i = tails.length ? tails[tails.length - 1]! : -1; i >= 0; i = parent[i]!) keep.add(seq[i]!);
  return keep;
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
  /** Waktu kilau/denyut terakhir dimulai (untuk `FLASH_REPEAT_MS`). */
  flashAt: number;
  /** Indeks tampil terakhir (untuk mendeteksi naik/turun). */
  index: number;
  /** Posisi tata letak terakhir (offsetTop, tanpa transform). */
  top: number;
  /** Sedang meluncur (FLIP) — transformnya sedang berubah. */
  sliding: boolean;
  label: string;
  tier: string;
  away: string;
}

export interface Scoreboard {
  el: HTMLElement;
  /** `entries` sudah urut peringkat (dari server); semua ditampilkan. Diterapkan pada frame berikutnya. */
  render(entries: BoardEntry[]): void;
}

type MovableList = HTMLOListElement & { moveBefore?: (node: Node, child: Node | null) => void };

export function createScoreboard(o: { id: string; label: string; empty: string }): Scoreboard {
  const rows = new Map<number, Row>();
  let order: number[] = [];
  const list = h('ol', { id: o.id, class: 'board', 'aria-label': o.label }) as MovableList;
  const empty = h('p', { class: 'board__empty' }, o.empty);
  const scroller = h('div', { class: 'board-scroll' }, list, empty);
  const el = h('div', { class: 'board-wrap' }, scroller);

  /* fade tepi hanya di sisi yang masih punya isi tersembunyi */
  const edges = (): void => {
    const max = scroller.scrollHeight - scroller.clientHeight;
    const top = String(scroller.scrollTop > 1);
    const bottom = String(max - scroller.scrollTop > 1);
    if (scroller.dataset.fadeTop !== top) scroller.dataset.fadeTop = top;
    if (scroller.dataset.fadeBottom !== bottom) scroller.dataset.fadeBottom = bottom;
  };
  scroller.addEventListener('scroll', edges, { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(edges).observe(scroller);

  const byEl = new WeakMap<Element, Row>();
  // animasi masuk hanya sekali: lepas penanda setelah selesai (jadi tidak pernah diputar ulang)
  list.addEventListener('animationend', (e) => {
    if (e.animationName === 'board-row-in' && e.target instanceof HTMLElement) delete e.target.dataset.enter;
  });
  const settle = (e: TransitionEvent): void => {
    if (e.propertyName !== 'transform' || !(e.target instanceof HTMLLIElement)) return;
    const r = byEl.get(e.target);
    if (r) r.sliding = false;
  };
  list.addEventListener('transitionend', settle);
  list.addEventListener('transitioncancel', settle);

  /** Pindah node tanpa melepasnya dari dokumen bila browser mendukung (animasi/transisi tidak terputus). */
  const place = (node: HTMLElement, before: Node | null): void => {
    if (list.moveBefore && node.parentNode === list) {
      try {
        list.moveBefore(node, before);
        return;
      } catch {
        /* jatuh ke insertBefore */
      }
    }
    list.insertBefore(node, before);
  };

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
    const note = h('span', { class: 'board__note', hidden: true });
    const score = h('span', { class: 'board__score' });
    const li = h(
      'li',
      { class: 'board__row', 'data-enter': '' },
      h('span', { class: 'board__place' }, rank, delta),
      avatar,
      h('span', { class: 'board__who' }, name, note),
      score,
    );
    const row: Row = { el: li, rank, name, note, score, avatar, delta, shown: 0, target: 0, raf: 0, flash: 0, flashAt: -Infinity, index, top: NaN, sliding: false, label: '', tier: '', away: '' };
    byEl.set(li, row);
    return row;
  };

  /** Lencana ▲/▼ (+ kilau/denyut bila naik) sesaat; tidak diulang selama masih berjalan. */
  const flash = (r: Row, dir: 'up' | 'down', now: number): void => {
    window.clearTimeout(r.flash);
    delete r.el.dataset.enter; // jangan sampai fade masuk kembali saat data-move dilepas
    const active = r.el.dataset.move !== undefined;
    if (active && now - r.flashAt < FLASH_REPEAT_MS) {
      // masih dalam selang: jangan ganti ▲/▼ atau kilau (siswa seri yang saling salip bolak-balik = kerlap-kerlip);
      // cukup perpanjang lencana yang sedang tampil
    } else if (r.el.dataset.move !== dir) {
      r.delta.replaceChildren(icon(dir === 'up' ? 'caretUp' : 'caretDown'));
      r.el.dataset.move = dir;
      r.flashAt = now;
    } else if (now - r.flashAt >= FLASH_REPEAT_MS) {
      // masih naik/turun lagi setelah kilau hampir selesai: putar ulang di tempat (tanpa melepas atribut)
      // hanya animasi CSS (denyut/kilau/lencana); transisi FLIP yang sedang berjalan tidak disentuh
      for (const a of r.el.getAnimations?.({ subtree: true }) ?? []) if ('animationName' in a) a.currentTime = 0;
      r.flashAt = now;
    }
    r.flash = window.setTimeout(() => {
      delete r.el.dataset.move;
      r.delta.replaceChildren();
    }, FLASH_MS);
  };

  const apply = (entries: BoardEntry[]): void => {
    empty.hidden = entries.length > 0;
    list.hidden = entries.length === 0;
    const reduced = prefersReducedMotion();
    const now = performance.now();

    // F (baca): pergeseran transform yang sedang berjalan, hanya untuk baris yang sedang meluncur
    const offset = new Map<Row, number>();
    if (!reduced) {
      for (const r of rows.values()) {
        if (!r.sliding) continue;
        const m = getComputedStyle(r.el).transform;
        offset.set(r, m && m !== 'none' ? new DOMMatrixReadOnly(m).m42 : 0);
      }
    }

    // hapus siswa yang sudah tidak ada
    const live = new Set(entries.map((e) => e.key));
    for (const [key, r] of rows) {
      if (live.has(key)) continue;
      window.cancelAnimationFrame(r.raf);
      window.clearTimeout(r.flash);
      r.el.remove();
      rows.delete(key);
    }

    // urutan DOM: pindahkan hanya baris di luar subbarisan stabil (dari belakang, jangkar = baris berikutnya)
    const next = entries.map((e) => e.key);
    const keep = stableKeys(order, next);
    for (let i = next.length - 1; i >= 0; i--) {
      const key = next[i]!;
      let r = rows.get(key);
      if (!r) {
        r = create(entries[i]!, i);
        rows.set(key, r);
      }
      const before = i + 1 < next.length ? rows.get(next[i + 1]!)!.el : null;
      if (!keep.has(key) || r.el.parentNode !== list) {
        if (r.el.nextSibling !== before || r.el.parentNode !== list) place(r.el, before);
      }
    }
    order = next;

    // isi (hanya yang berubah)
    const moved: { r: Row; dir: 'up' | 'down' }[] = [];
    const tiers = boardTiers(entries);
    entries.forEach((e, i) => {
      const r = rows.get(e.key)!;
      const fresh = Number.isNaN(r.top);
      setAvatar(r.avatar, e.avatar);
      if (!fresh && i !== r.index) moved.push({ r, dir: i < r.index ? 'up' : 'down' });
      r.index = i;
      const tier = tiers[i] ?? 'none';
      if (r.tier !== tier) r.el.dataset.tier = r.tier = tier;
      const away = e.away ?? '';
      if (r.away !== away || fresh) {
        r.away = away;
        r.el.dataset.away = away ? 'true' : 'false';
        r.note.textContent = away;
        r.note.hidden = !away;
      }
      if (r.rank.textContent !== String(e.rank)) r.rank.textContent = String(e.rank);
      if (r.name.textContent !== e.name) r.name.textContent = e.name;
      setScore(r, e.score, !fresh);
      const label = `Peringkat ${e.rank}: ${e.name}, ${fmt(e.score)} poin${away ? `, ${away}` : ''}`;
      if (r.label !== label) {
        r.label = label;
        r.el.setAttribute('aria-label', label);
      }
    });
    for (const m of moved) flash(m.r, m.dir, now);

    // L (baca, satu tata letak): posisi baru tanpa transform
    const shifts: { r: Row; dy: number }[] = [];
    for (const r of rows.values()) {
      const top = r.el.offsetTop;
      const was = r.top;
      r.top = top;
      if (reduced || Number.isNaN(was)) continue;
      // posisi tampil sebelum = posisi lama + pergeseran yang sedang berjalan
      const dy = was + (offset.get(r) ?? 0) - top;
      // tujuan sama dan sedang meluncur ke sana: biarkan transisinya berlanjut (tidak diulang dari awal)
      if (was === top) continue;
      if (Math.abs(dy) > 0.5) shifts.push({ r, dy });
    }
    // I + P (tulis): balikan tanpa transisi, satu reflow, lalu meluncur ke 0
    if (shifts.length) {
      for (const s of shifts) {
        s.r.el.style.transition = 'none';
        s.r.el.style.transform = `translateY(${s.dy}px)`;
        s.r.sliding = true;
      }
      void list.offsetHeight;
      for (const s of shifts) {
        s.r.el.style.transition = '';
        s.r.el.style.transform = '';
      }
    }
    edges();
  };

  let pending: BoardEntry[] | null = null;
  let frame = 0;
  const flush = (): void => {
    frame = 0;
    const entries = pending;
    pending = null;
    if (entries) apply(entries);
  };

  return {
    el,
    render(entries) {
      pending = entries;
      // tab tersembunyi: rAF tertahan; terapkan langsung supaya keadaan tidak tertinggal
      if (document.visibilityState === 'hidden') {
        window.cancelAnimationFrame(frame);
        flush();
        return;
      }
      if (!frame) frame = window.requestAnimationFrame(flush);
    },
  };
}
