import { describe, expect, it } from 'vitest';
import { LEVEL_EVERY } from '../config/difficulty';
import type { Side } from '../generator';
import { QuestionSequence, levelAt } from '../generator/sequence';
import { EMPTY_STATS, GameEngine, applyAnswer, summarize } from './engine';
import { comboMultiplier, pointsFor } from './scoring';

const make = (difficulty: 'easy' | 'medium' | 'hard' = 'medium', seed = 1): GameEngine =>
  new GameEngine(difficulty, new QuestionSequence({ seed, difficulty, types: ['add', 'mul'] }));

const right = (e: GameEngine) => {
  const q = e.nextQuestion();
  return e.answer(q.heavier);
};
const wrongAnswer = (e: GameEngine) => {
  const q = e.nextQuestion();
  const other: Side = q.heavier === 'left' ? 'right' : 'left';
  return e.answer(other);
};

describe('skor & combo', () => {
  it('pengali combo: ×1, ×2 di streak 5, ×3 di streak 10, maks ×5', () => {
    expect([0, 1, 4].map(comboMultiplier)).toEqual([1, 1, 1]);
    expect([5, 9].map(comboMultiplier)).toEqual([2, 2]);
    expect([10, 14].map(comboMultiplier)).toEqual([3, 3]);
    expect(comboMultiplier(20)).toBe(5);
    expect(comboMultiplier(500)).toBe(5);
  });

  it('poin = 10 × combo × pengali kesulitan, dibulatkan', () => {
    expect(pointsFor(1, 'easy')).toBe(10);
    expect(pointsFor(1, 'medium')).toBe(15);
    expect(pointsFor(1, 'hard')).toBe(20);
    expect(pointsFor(5, 'medium')).toBe(30);
    expect(pointsFor(10, 'hard')).toBe(60);
    expect(pointsFor(25, 'hard')).toBe(100);
  });

  it('skor bertambah; salah hanya mereset combo (tanpa penalti poin)', () => {
    const e = make('easy');
    for (let i = 0; i < 4; i++) right(e);
    expect(e.score).toBe(40);
    expect(e.streak).toBe(4);
    const r5 = right(e);
    expect(r5?.multiplier).toBe(2);
    expect(r5?.points).toBe(20);
    expect(e.score).toBe(60);
    const w = wrongAnswer(e);
    expect(w?.correct).toBe(false);
    expect(w?.points).toBe(0);
    expect(e.score).toBe(60);
    expect(e.streak).toBe(0);
    expect(e.stats.maxStreak).toBe(5);
  });

  it('akurasi dan ringkasan', () => {
    const e = make('easy');
    right(e);
    right(e);
    right(e);
    wrongAnswer(e);
    e.end();
    expect(e.summary()).toEqual({ score: 30, correct: 3, wrong: 1, answered: 4, accuracy: 75, maxStreak: 3 });
  });
});

describe('nomor soal & urutan ruangan', () => {
  it('nomor soal maju satu per jawaban (benar maupun salah)', () => {
    const e = make();
    expect(right(e)?.no).toBe(0);
    expect(wrongAnswer(e)?.no).toBe(1);
    expect(e.stats.next).toBe(2);
  });

  it('applyAnswer (dipakai server) sama persis dengan engine (dipakai klien)', () => {
    const seq = new QuestionSequence({ seed: 42, difficulty: 'hard', types: ['add', 'mul'] });
    const e = new GameEngine('hard', new QuestionSequence({ seed: 42, difficulty: 'hard', types: ['add', 'mul'] }));
    let server = { ...EMPTY_STATS };
    const pattern = [true, true, false, true, true, true, true, true, false, true];
    for (const ok of pattern) {
      const q = e.nextQuestion();
      const side: Side = ok ? q.heavier : q.heavier === 'left' ? 'right' : 'left';
      e.answer(side);
      server = applyAnswer(server, seq.at(server.next), side, 'hard').stats;
    }
    expect(e.stats).toEqual(server);
  });

  it(`level naik tiap ${LEVEL_EVERY} NOMOR soal (bukan jawaban benar) dan tidak melewati batas`, () => {
    expect(levelAt(0, 'easy')).toBe(0);
    expect(levelAt(LEVEL_EVERY - 1, 'easy')).toBe(0);
    expect(levelAt(LEVEL_EVERY, 'easy')).toBe(1);
    expect(levelAt(10_000, 'easy')).toBe(6); // levelMax Easy
  });

  it('sambung ulang: engine melanjutkan dari statistik server (soal berikutnya, skor, combo)', () => {
    const resumed = new GameEngine('medium', new QuestionSequence({ seed: 7, difficulty: 'medium', types: ['add'] }), {
      ...EMPTY_STATS,
      score: 45,
      streak: 3,
      correct: 3,
      next: 3,
    });
    const fresh = new QuestionSequence({ seed: 7, difficulty: 'medium', types: ['add'] });
    expect(resumed.nextQuestion()).toEqual(fresh.at(3));
    expect(resumed.score).toBe(45);
  });

  it('sync() mengganti statistik lokal dengan versi resmi', () => {
    const e = make();
    right(e);
    e.sync({ ...EMPTY_STATS, score: 999, next: 1 });
    expect(e.score).toBe(999);
  });

  it('tidak menerima jawaban ganda untuk satu soal', () => {
    const e = make();
    const q = e.nextQuestion();
    expect(e.answer(q.heavier)).not.toBeNull();
    expect(e.answer(q.heavier)).toBeNull();
    expect(e.stats.correct).toBe(1);
  });

  it('setelah end() tidak ada jawaban yang diterima', () => {
    const e = make();
    const q = e.nextQuestion();
    e.end();
    expect(e.answer(q.heavier)).toBeNull();
  });
});

describe('ringkasan akhir: satu counter untuk akurasi dan panel akhir', () => {
  it('belum ada yang dijawab → 0 dari 0, akurasi 0 (bukan NaN)', () => {
    expect(summarize(EMPTY_STATS)).toMatchObject({ correct: 0, answered: 0, accuracy: 0 });
  });

  it('answered = benar + salah; soal yang tampil tetapi belum dijawab tidak dihitung', () => {
    const e = make();
    right(e);
    right(e);
    wrongAnswer(e);
    e.nextQuestion(); // soal keempat tampil, waktu habis sebelum dijawab
    e.end();
    expect(e.summary()).toMatchObject({ correct: 2, wrong: 1, answered: 3, accuracy: 67 });
  });
});
