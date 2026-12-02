import { describe, expect, it } from 'vitest';
import { OVER_TITLE, countsText, statsText } from './over-screen';

describe('panel akhir siswa', () => {
  it('countsText = benar / dijawab; 0 / 0 aman; kiri selalu ≤ kanan', () => {
    expect(countsText({ correct: 12, answered: 15 })).toBe('12 / 15');
    expect(countsText({ correct: 0, answered: 0 })).toBe('0 / 0');
    expect(countsText({ correct: 7, answered: 7 })).toBe('7 / 7');
    for (let answered = 0; answered <= 40; answered++) {
      for (let correct = 0; correct <= answered; correct++) {
        const [l, r] = countsText({ correct, answered }).split(' / ').map(Number) as [number, number];
        expect(l).toBeLessThanOrEqual(r);
      }
    }
  });

  it('statsText: satu baris akurasi, combo maks, benar / dijawab', () => {
    expect(statsText({ correct: 12, answered: 15, accuracy: 80, maxStreak: 5 })).toBe('Akurasi 80% · Combo maks 5 · Benar 12 / 15');
    expect(statsText({ correct: 0, answered: 0, accuracy: 0, maxStreak: 0 })).toBe('Akurasi 0% · Combo maks 0 · Benar 0 / 0');
  });

  it('judul sesuai alasan selesai', () => {
    expect(OVER_TITLE.time).toBe('Waktu Habis!');
    expect(OVER_TITLE.host).toBe('Permainan Selesai');
    expect(OVER_TITLE['all-left']).toBe('Permainan Selesai');
  });
});
