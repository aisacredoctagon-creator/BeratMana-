import { DIFFICULTY_CONFIG, LEVEL_EVERY } from '../config/difficulty';
import type { Difficulty, QType } from '../config/difficulty';
import { INITIAL_PACE, generateQuestion, nextPace } from './index';
import type { Pace, Question } from './index';
import { seeded } from './random';
import type { Rng } from './random';

export interface SequenceInput {
  seed: number;
  difficulty: Difficulty;
  types: readonly QType[];
}

/** Level soal bernomor `index` (0 = soal pertama): naik tiap LEVEL_EVERY soal, dijepit ke levelMax. */
export function levelAt(index: number, difficulty: Difficulty): number {
  return Math.min(Math.floor(index / LEVEL_EVERY), DIFFICULTY_CONFIG[difficulty].levelMax);
}

/**
 * Urutan soal deterministik untuk satu ruangan: seed + pengaturan yang sama → soal ke-n sama persis di semua perangkat
 * (klien siswa dan server). Soal dibuat berurutan dari satu aliran acak, jadi `at(n)` membangkitkan dan menyimpan
 * soal 0..n bila belum ada. Murni (tanpa DOM), dipakai klien dan server.
 */
export class QuestionSequence {
  private readonly rng: Rng;
  private readonly list: Question[] = [];
  private pace: Pace = INITIAL_PACE;

  constructor(readonly input: SequenceInput) {
    this.rng = seeded(input.seed);
  }

  at(index: number): Question {
    if (!Number.isInteger(index) || index < 0) throw new RangeError(`Nomor soal tidak sah: ${index}`);
    while (this.list.length <= index) {
      const i = this.list.length;
      const q = generateQuestion({
        types: this.input.types,
        difficulty: this.input.difficulty,
        level: levelAt(i, this.input.difficulty),
        rng: this.rng,
        previous: this.list[i - 1] ?? null,
        pace: this.pace,
      });
      this.pace = nextPace(this.pace, q.heavier);
      this.list.push(q);
    }
    return this.list[index] as Question;
  }
}
