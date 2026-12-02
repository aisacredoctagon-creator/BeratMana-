import { describe, expect, it } from 'vitest';
import { countValue } from './scoreboard';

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
