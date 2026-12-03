import { describe, expect, it } from 'vitest';
import { boardTiers, countValue, stableKeys } from './scoreboard';

describe('hitung-naik skor papan skor', () => {
  it('mulai dari nilai awal, berakhir tepat di nilai akhir', () => {
    expect(countValue(100, 250, 0)).toBe(100);
    expect(countValue(100, 250, 1)).toBe(250);
    expect(countValue(100, 250, 2)).toBe(250);
  });

  it('naik monoton dan selalu bilangan bulat di antara keduanya', () => {
    let prev = 100;
    for (let i = 0; i <= 20; i++) {
      const v = countValue(100, 250, i / 20);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThanOrEqual(250);
      prev = v;
    }
  });

  it('nilai sama = tidak bergerak; t negatif aman', () => {
    expect(countValue(40, 40, 0.5)).toBe(40);
    expect(countValue(0, 90, -1)).toBe(0);
  });
});

describe('warna baris papan skor (peringkat 1–3)', () => {
  const t = (...rs: [number, number][]) => boardTiers(rs.map(([rank, score]) => ({ rank, score })));

  it('emas/perak/perunggu untuk baris teratas peringkat 1, 2, 3; peringkat 4+ tanpa warna', () => {
    expect(t([1, 300], [2, 200], [3, 100], [4, 50])).toEqual(['gold', 'silver', 'bronze', 'none']);
  });

  it('seri: hanya baris teratas di peringkat itu yang berwarna', () => {
    expect(t([1, 300], [2, 200], [2, 200], [4, 100])).toEqual(['gold', 'silver', 'none', 'none']);
    expect(t([1, 90], [1, 90], [3, 50])).toEqual(['gold', 'none', 'bronze']);
    expect(t([1, 90], [1, 90], [1, 90], [4, 10])).toEqual(['gold', 'none', 'none', 'none']);
  });

  it('belum ada skor (semua seri di 0) = tanpa warna', () => {
    expect(t([1, 0], [1, 0])).toEqual(['none', 'none']);
    expect(t([1, 50], [2, 0])).toEqual(['gold', 'none']);
  });
});

describe('pemindahan DOM minimal (stableKeys)', () => {
  /** Terapkan algoritme yang sama dengan komponen: pindahkan hanya kunci di luar `keep`, dari belakang. */
  const reorder = (prev: number[], next: number[]): { result: number[]; moves: number } => {
    const keep = stableKeys(prev, next);
    const dom = prev.filter((k) => next.includes(k));
    let moves = 0;
    for (let i = next.length - 1; i >= 0; i--) {
      const k = next[i]!;
      if (keep.has(k)) continue;
      const before = i + 1 < next.length ? dom.indexOf(next[i + 1]!) : dom.length;
      const at = dom.indexOf(k);
      if (at !== -1 && at === before - 1) continue;
      if (at !== -1) dom.splice(at, 1);
      dom.splice(i + 1 < next.length ? dom.indexOf(next[i + 1]!) : dom.length, 0, k);
      moves++;
    }
    return { result: dom, moves };
  };
  const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  it('urutan sama = tidak ada yang dipindah', () => {
    expect(reorder(range(40), range(40)).moves).toBe(0);
  });

  it('satu siswa melonjak dari bawah ke atas = satu pemindahan', () => {
    const prev = range(40);
    const next = [40, ...range(39)];
    expect(reorder(prev, next)).toEqual({ result: next, moves: 1 });
  });

  it('satu siswa turun dari atas ke bawah = satu pemindahan (dulu 39)', () => {
    const prev = range(40);
    const next = [...range(40).slice(1), 1];
    expect(reorder(prev, next)).toEqual({ result: next, moves: 1 });
  });

  it('dua siswa seri bertukar = satu pemindahan; siswa baru/keluar ditangani', () => {
    expect(reorder([1, 2, 3, 4], [1, 3, 2, 4])).toEqual({ result: [1, 3, 2, 4], moves: 1 });
    expect(reorder([1, 2, 3], [3, 1, 5]).result).toEqual([3, 1, 5]);
  });

  it('acak: hasil selalu sama dengan urutan baru', () => {
    let s = 3;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let t = 0; t < 200; t++) {
      const prev = range(30);
      const next = [...prev].sort(() => r() - 0.5);
      expect(reorder(prev, next).result).toEqual(next);
    }
  });
});
