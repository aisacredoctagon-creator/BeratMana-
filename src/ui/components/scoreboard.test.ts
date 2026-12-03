import { describe, expect, it } from 'vitest';
import { boardTier, countValue } from './scoreboard';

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
  it('emas/perak/perunggu sesuai peringkat; seri berbagi warna', () => {
    expect(boardTier(1, 300)).toBe('gold');
    expect(boardTier(2, 200)).toBe('silver');
    expect(boardTier(3, 100)).toBe('bronze');
    expect(boardTier(4, 50)).toBe('none');
    expect([boardTier(1, 90), boardTier(1, 90)]).toEqual(['gold', 'gold']);
  });

  it('belum ada skor (semua seri di 0) = tanpa warna', () => {
    expect(boardTier(1, 0)).toBe('none');
  });
});
