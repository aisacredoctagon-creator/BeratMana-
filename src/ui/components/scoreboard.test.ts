import { describe, expect, it } from 'vitest';
import { boardTiers, countValue } from './scoreboard';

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
