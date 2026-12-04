import { ROOM } from '../config/difficulty';
import type { Difficulty } from '../config/difficulty';
import { pickItemPair, preloadPair } from '../config/items';
import type { Item } from '../config/items';
import { comboNoticeFor, comboNoticeText } from '../game/combo-notice';
import { GameEngine } from '../game/engine';
import type { AnswerResult, PlayerStats } from '../game/engine';
import type { Side } from '../generator';
import { spokenLabel } from '../generator/expression';
import { seeded } from '../generator/random';
import type { QuestionSequence } from '../generator/sequence';
import type { AudioManager } from '../services/audio';
import { haptics } from '../services/haptics';
import { setAnswerFeedback } from './components/button';
import type { CardResult } from './components/expression-card';
import { $, setText } from './dom';
import { burst, flash, floatText, shake } from './effects';
import type { GameScreen } from './screens/game-screen';
import type { MenuModal } from './screens/overlays';
import { musicCue } from './ui-sound';

/** Durasi (ms) tiap fase ronde. */
const T = {
  enter: 620,
  revealCorrect: 950,
  revealWrong: 1350,
  leave: 420,
} as const;

export interface GameStart {
  difficulty: Difficulty;
  /** Urutan soal ruangan (seed sama untuk semua siswa). */
  sequence: QuestionSequence;
  /** Seed ruangan: pasangan benda juga sama untuk semua siswa. */
  seed: number;
  /** Statistik awal (0 untuk permainan baru; statistik resmi server saat sambung ulang). */
  stats: PlayerStats;
  /** Sisa waktu ruangan (ms) menurut jam server. */
  remainingMs: () => number;
  /** Jawaban siswa (sudah dinilai lokal untuk tampilan instan) diteruskan ke server. */
  onAnswer: (res: AnswerResult) => void;
}

interface Pending {
  left: number;
  fn: () => void;
}

/** Pasangan benda per nomor soal, dari seed ruangan (deterministik, jadi sama di semua perangkat). */
class ItemPairs {
  private readonly rng: () => number;
  private readonly list: [Item, Item][] = [];
  constructor(seed: number) {
    this.rng = seeded((seed ^ 0x9e3779b9) >>> 0);
  }
  at(i: number): [Item, Item] {
    while (this.list.length <= i) {
      const prev = this.list[this.list.length - 1];
      this.list.push(pickItemPair(this.rng, prev ? [prev[0].id, prev[1].id] : null));
    }
    return this.list[i] as [Item, Item];
  }
}

/**
 * Mengatur permainan satu siswa di layar: ronde, efek, audio. Waktu milik ruangan (server), jadi tidak ada jeda:
 * tombol Pause hanya membuka pop-up (audio + keluar) dan timer tetap berjalan.
 * Penjadwalan fase ronde memakai jam rAF internal (bukan setTimeout).
 */
export class GameView {
  private engine: GameEngine | null = null;
  private opts: GameStart | null = null;
  private items: ItemPairs | null = null;
  private readonly srStatus = $('sr-status');

  private pending: Pending[] = [];
  private raf = 0;
  private lastFrame = 0;
  private lastTickSecond = Infinity;
  private running = false;
  private timeUp = false;
  /** Isyarat 'ending' (musik game keluar ±1 dtk sebelum waktu habis) sudah dikirim. */
  private endingCued = false;

  constructor(
    private readonly audio: AudioManager,
    private readonly ui: GameScreen,
    private readonly menu: MenuModal,
  ) {
    ui.btnLeft.addEventListener('click', () => this.answer('left'));
    ui.btnRight.addEventListener('click', () => this.answer('right'));
    ui.hud.pauseBtn.addEventListener('click', () => this.openMenu());
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Memulai (atau melanjutkan setelah sambung ulang) permainan siswa. */
  start(o: GameStart): void {
    this.stopLoop();
    this.pending = [];
    this.opts = o;
    this.engine = new GameEngine(o.difficulty, o.sequence, o.stats);
    this.items = new ItemPairs(o.seed);
    void preloadPair(this.items.at(o.stats.next));
    this.running = true;
    this.timeUp = false;
    this.endingCued = false;
    this.lastTickSecond = Infinity;
    this.ui.hud.setup(o.stats.score, o.remainingMs() / 1000);
    this.ui.comboNotice.hide();
    this.ui.seesaw.reset();
    this.ui.cardLeft.clear();
    this.ui.cardRight.clear();
    this.setButtons(false);
    this.menu.modal.el.hidden = true;
    this.startLoop();
    this.beginRound();
  }

  /** Menyamakan skor dengan versi resmi server (dipanggil saat balasan jawaban tiba). */
  sync(official: PlayerStats): void {
    const engine = this.engine;
    if (!engine) return;
    const local = engine.stats;
    if (local.score === official.score && local.next === official.next && local.streak === official.streak) return;
    const jumped = official.next !== local.next;
    engine.sync(official);
    this.ui.hud.setScore(official.score);
    // nomor soal berbeda (mis. jawaban ganda dari tab lama): tampilkan soal yang benar
    if (jumped && engine.isAwaitingAnswer) {
      this.pending = [];
      this.beginRound();
    }
  }

  // ---------- menu ----------
  openMenu(): void {
    if (!this.running || this.menu.modal.isOpen) return;
    this.menu.modal.open(this.menu.resumeBtn); // bunyi 'open' dari komponen modal
  }

  closeMenu(): void {
    if (!this.menu.modal.isOpen) return;
    this.menu.modal.close(); // bunyi 'close' dari komponen modal
  }

  /** Menghentikan permainan (selesai, keluar, atau kembali ke lobi). */
  stop(): void {
    this.running = false;
    this.stopLoop();
    this.pending = [];
    this.ui.comboNotice.hide();
    this.engine?.end();
    this.setButtons(false);
    this.menu.modal.el.hidden = true;
  }

  /** Ringkasan statistik lokal (dipakai bila layar hasil tampil sebelum data server). */
  get stats(): PlayerStats | null {
    return this.engine?.stats ?? null;
  }

  // ---------- alur ronde ----------
  private after(ms: number, fn: () => void): void {
    this.pending.push({ left: ms, fn });
  }

  private beginRound(): void {
    const engine = this.engine;
    const items = this.items;
    if (!engine || !items || this.timeUp) return;
    const q = engine.nextQuestion(false);
    const pair = items.at(engine.stats.next);
    void preloadPair(items.at(engine.stats.next + 1)); // pasangan berikutnya di-decode di latar (tanpa kedip)
    this.ui.cardLeft.set(q.left);
    this.ui.cardRight.set(q.right);
    this.ui.seesaw.setLabel(`Bandingkan ${spokenLabel(q.left)} dengan ${spokenLabel(q.right)}`);
    this.ui.seesaw.present(pair);
    setAnswerFeedback(this.ui.btnLeft, null);
    setAnswerFeedback(this.ui.btnRight, null);
    this.setButtons(false);
    this.after(T.enter, () => {
      if (this.timeUp) return;
      this.ui.seesaw.ready();
      engine.beginAnswer();
      this.setButtons(true);
    });
  }

  answer(side: Side): void {
    const engine = this.engine;
    if (!engine || !this.running || this.timeUp) return;
    const res = engine.answer(side);
    if (!res) return;
    this.opts?.onAnswer(res);
    this.setButtons(false);
    this.ui.seesaw.reveal(res.question.heavier);
    this.audio.play('thud');
    this.applyResult(res, engine);

    this.after(res.correct ? T.revealCorrect : T.revealWrong, () => {
      if (this.timeUp) return;
      this.ui.seesaw.leave();
      this.after(T.leave, () => this.beginRound());
    });
  }

  private applyResult(res: AnswerResult, engine: GameEngine): void {
    const { hud, seesaw, cardLeft, cardRight } = this.ui;
    const where = seesaw.center();
    hud.setScore(engine.score);

    const q = res.question;
    const resultOf = (s: Side): CardResult => (q.heavier === s ? (res.correct ? 'win' : 'faded') : res.picked === s ? 'wrong' : 'lose');
    cardLeft.reveal(q.left, resultOf('left'));
    cardRight.reveal(q.right, resultOf('right'));
    setAnswerFeedback(res.picked === 'left' ? this.ui.btnLeft : this.ui.btnRight, res.correct ? 'good' : 'bad');
    seesaw.fade(res.correct ? null : q.heavier);
    seesaw.showVerdict(res.correct);

    const heavy = q.heavier === 'left' ? q.left : q.right;
    const light = q.heavier === 'left' ? q.right : q.left;
    const side = q.heavier === 'left' ? 'kiri' : 'kanan';

    if (res.correct) {
      flash('good');
      burst(where.x, where.y, 10 + res.multiplier * 2);
      floatText(`+${res.points}`, where.x, where.y, 'good');
      this.audio.play('correct');
      haptics.correct();
      // notifikasi combo (presentasi saja): tampilan + arpeggio + haptic berjenjang
      const notice = comboNoticeFor(res.correct, res.streak);
      if (notice) {
        this.ui.comboNotice.show(notice);
        this.audio.play('combo', notice.level);
        haptics.combo(notice.level);
      }
      this.announce(`Benar. Sisi ${side} lebih berat: ${heavy.label} lebih besar dari ${light.label}.${notice ? ` ${comboNoticeText(notice)}` : ''}`);
    } else {
      flash('bad');
      shake();
      this.audio.play('wrong');
      haptics.wrong();
      this.announce(`Salah. Sisi ${side} yang lebih berat: ${heavy.label} lebih besar dari ${light.label}.`);
    }
  }

  private announce(text: string): void {
    setText(this.srStatus, text);
  }

  private setButtons(enabled: boolean): void {
    this.ui.btnLeft.disabled = !enabled;
    this.ui.btnRight.disabled = !enabled;
  }

  // ---------- jam & loop ----------
  private startLoop(): void {
    this.lastFrame = performance.now();
    const loop = (now: number): void => {
      this.raf = requestAnimationFrame(loop);
      // dt dibatasi supaya kembali dari tab tersembunyi tidak "meloncat"
      const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.frame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private frame(dt: number): void {
    const engine = this.engine;
    const opts = this.opts;
    if (!engine || !opts) return;
    this.ui.hud.frame(dt);
    if (!this.running) return;

    // jadwal fase ronde
    if (this.pending.length > 0) {
      const due: Pending[] = [];
      this.pending = this.pending.filter((p) => {
        p.left -= dt * 1000;
        if (p.left <= 0) {
          due.push(p);
          return false;
        }
        return true;
      });
      for (const p of due) p.fn();
    }

    // waktu milik ruangan: layar hanya menampilkan sisa waktu menurut jam server
    const left = Math.max(0, opts.remainingMs() / 1000);
    this.ui.hud.setTime(left);
    const sec = Math.ceil(left);
    if (engine.isAwaitingAnswer && sec <= ROOM.tickFromSeconds && sec > 0 && sec < this.lastTickSecond) this.audio.play('tick');
    this.lastTickSecond = sec;
    if (left > 0 && left <= ROOM.musicEndingSeconds && !this.endingCued) {
      this.endingCued = true;
      musicCue('ending');
    }
    if (left <= 0 && !this.timeUp) {
      // menunggu hasil resmi dari server (biasanya < 0,3 dtk); tombol jawab dikunci
      this.timeUp = true;
      engine.end();
      this.setButtons(false);
      this.ui.comboNotice.hide();
      this.announce('Waktu habis.');
      flash('bad');
      this.audio.play('gameover');
      haptics.gameOver();
    }
  }
}
