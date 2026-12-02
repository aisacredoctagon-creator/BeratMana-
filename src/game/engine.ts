import type { Question, Side } from '../generator';
import type { QuestionSequence } from '../generator/sequence';
import type { Difficulty } from '../config/difficulty';
import { comboMultiplier, pointsFor } from './scoring';

/** Alasan permainan ruangan berakhir (diputuskan server). */
export type EndReason = 'time' | 'host' | 'all-left';

export interface AnswerResult {
  question: Question;
  /** Nomor soal yang dijawab (0 = soal pertama). */
  no: number;
  picked: Side;
  correct: boolean;
  points: number;
  streak: number;
  /** Pengali combo yang berlaku untuk jawaban ini (1 bila salah). */
  multiplier: number;
}

/** Statistik satu pemain. Server memegang versi resmi; klien menyalinnya saat (ulang) masuk. */
export interface PlayerStats {
  score: number;
  streak: number;
  maxStreak: number;
  correct: number;
  wrong: number;
  /** Nomor soal berikutnya yang harus dijawab. */
  next: number;
}

export const EMPTY_STATS: PlayerStats = { score: 0, streak: 0, maxStreak: 0, correct: 0, wrong: 0, next: 0 };

export interface RunSummary {
  score: number;
  correct: number;
  wrong: number;
  /** Soal yang DIJAWAB (benar + salah). Soal yang tampil tetapi belum dijawab saat waktu habis tidak dihitung. */
  answered: number;
  /** 0–100, dibulatkan; benar / answered (0 bila belum ada yang dijawab). */
  accuracy: number;
  maxStreak: number;
}

export function summarize(s: Pick<PlayerStats, 'score' | 'correct' | 'wrong' | 'maxStreak'>): RunSummary {
  const answered = s.correct + s.wrong; // satu-satunya sumber hitungan: dipakai akurasi DAN panel akhir
  return {
    score: s.score,
    correct: s.correct,
    wrong: s.wrong,
    answered,
    accuracy: answered === 0 ? 0 : Math.round((s.correct / answered) * 100),
    maxStreak: s.maxStreak,
  };
}

/**
 * Aturan skor satu jawaban, murni dan deterministik. Dipakai server (resmi) dan klien (tampilan instan),
 * jadi keduanya selalu menghasilkan angka yang sama. Salah = combo kembali ke 0, tanpa penalti waktu/poin.
 */
export function applyAnswer(stats: PlayerStats, question: Question, picked: Side, difficulty: Difficulty): { stats: PlayerStats; result: AnswerResult } {
  const correct = picked === question.heavier;
  const s = { ...stats };
  let points = 0;
  let multiplier = 1;
  if (correct) {
    s.correct++;
    s.streak++;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
    multiplier = comboMultiplier(s.streak);
    points = pointsFor(s.streak, difficulty);
    s.score += points;
  } else {
    s.wrong++;
    s.streak = 0;
  }
  const no = s.next;
  s.next++;
  return { stats: s, result: { question, no, picked, correct, points, streak: s.streak, multiplier } };
}

/**
 * Logika permainan satu siswa, tanpa DOM: soal dari urutan ruangan, skor, combo. Timer TIDAK di sini (milik ruangan).
 * UI memanggil nextQuestion() → beginAnswer() → answer() dan menganimasikan hasilnya.
 */
export class GameEngine {
  stats: PlayerStats;
  question: Question | null = null;
  over = false;

  private awaiting = false;

  constructor(
    readonly difficulty: Difficulty,
    private readonly sequence: QuestionSequence,
    initial: PlayerStats = EMPTY_STATS,
  ) {
    this.stats = { ...initial };
  }

  get score(): number {
    return this.stats.score;
  }

  get streak(): number {
    return this.stats.streak;
  }

  get multiplier(): number {
    return comboMultiplier(this.stats.streak);
  }

  get isAwaitingAnswer(): boolean {
    return this.awaiting && !this.over;
  }

  /**
   * Menampilkan soal bernomor stats.next. Dengan `openNow = false`, jawaban baru dibuka lewat beginAnswer()
   * setelah animasi masuk selesai.
   */
  nextQuestion(openNow = true): Question {
    const q = this.sequence.at(this.stats.next);
    this.question = q;
    this.awaiting = openNow;
    return q;
  }

  /** Mulai menerima jawaban untuk soal yang sudah ditampilkan. */
  beginAnswer(): void {
    if (this.question && !this.over) this.awaiting = true;
  }

  /** Mengevaluasi jawaban. Mengembalikan null bila tidak sedang menunggu jawaban. */
  answer(side: Side): AnswerResult | null {
    if (!this.isAwaitingAnswer || !this.question) return null;
    this.awaiting = false;
    const { stats, result } = applyAnswer(this.stats, this.question, side, this.difficulty);
    this.stats = stats;
    return result;
  }

  /** Menyamakan statistik dengan versi resmi dari server (skor yang tampil selalu milik server). */
  sync(official: PlayerStats): void {
    this.stats = { ...official };
  }

  end(): void {
    this.over = true;
    this.awaiting = false;
  }

  summary(): RunSummary {
    return summarize(this.stats);
  }
}
