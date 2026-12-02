import { describe, expect, it } from 'vitest';
import { QTYPES } from '../config/difficulty';
import { QuestionSequence, levelAt } from './sequence';

describe('urutan soal ruangan (seed)', () => {
  it('seed + pengaturan sama → soal ke-n identik, berapa pun urutan aksesnya', () => {
    const a = new QuestionSequence({ seed: 123456, difficulty: 'medium', types: [...QTYPES] });
    const b = new QuestionSequence({ seed: 123456, difficulty: 'medium', types: [...QTYPES] });
    const late = b.at(40); // perangkat yang baru masuk langsung meminta soal ke-40
    const listA = Array.from({ length: 41 }, (_, i) => a.at(i));
    expect(late).toEqual(listA[40]);
    for (let i = 0; i < 41; i++) expect(b.at(i)).toEqual(listA[i]);
  });

  it('seed berbeda → urutan berbeda', () => {
    const a = new QuestionSequence({ seed: 1, difficulty: 'easy', types: ['add'] });
    const b = new QuestionSequence({ seed: 2, difficulty: 'easy', types: ['add'] });
    const labels = (s: QuestionSequence) => Array.from({ length: 10 }, (_, i) => `${s.at(i).left.label}|${s.at(i).right.label}`);
    expect(labels(a)).not.toEqual(labels(b));
  });

  it('level soal mengikuti nomor soal; dua soal berurutan tidak pernah sama', () => {
    const s = new QuestionSequence({ seed: 9, difficulty: 'hard', types: ['mul', 'decimal'] });
    for (let i = 0; i < 80; i++) {
      expect(s.at(i).level).toBe(levelAt(i, 'hard'));
      if (i > 0) expect(`${s.at(i).left.label}|${s.at(i).right.label}`).not.toBe(`${s.at(i - 1).left.label}|${s.at(i - 1).right.label}`);
    }
  });

  it('nomor soal tidak sah ditolak', () => {
    const s = new QuestionSequence({ seed: 1, difficulty: 'easy', types: ['add'] });
    expect(() => s.at(-1)).toThrow();
    expect(() => s.at(1.5)).toThrow();
  });
});
