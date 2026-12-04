/**
 * Alur siswa: gabung (kode + nama) → ruang tunggu → hitung mundur → bermain → hasil.
 * Token siswa disimpan per tab (sessionStorage): refresh atau koneksi putus masuk lagi dengan skor dan nomor soal yang
 * sama (pola Pacuan-Kuda). Waktu dan skor resmi dari server; layar hanya menampilkan.
 */
import { sameAvatar } from '../game/avatar';
import type { AvatarSpec } from '../game/avatar';
import { summarize } from '../game/engine';
import type { AnswerResult } from '../game/engine';
import { QuestionSequence } from '../generator/sequence';
import { RoomSocket } from '../net/client';
import { cleanName, isRudeName } from '../net/name-filter';
import { ERROR_TEXT, isCode, normalizeCode } from '../net/protocol';
import type { StudentState } from '../net/protocol';
import { avatarPref, studentSession } from '../net/session-store';
import type { AudioManager } from '../services/audio';
import type { CountdownOverlay } from './components/countdown-overlay';
import { toast } from './components/toast';
import { uiSound } from './ui-sound';
import type { GameView } from './game-view';
import type { HowtoModal } from './screens/overlays';
import type { OverScreen } from './screens/over-screen';
import { currentScreen, showScreen } from './screens/router';
import type { JoinScreen, WaitScreen } from './screens/student-screens';

export interface StudentScreens {
  join: JoinScreen;
  wait: WaitScreen;
  over: OverScreen;
  howto: HowtoModal;
  /** Overlay hitung mundur layar penuh (S2c); angka dari jam server yang sama dengan ruang tunggu. */
  countdown: CountdownOverlay;
}

const AVATAR_THROTTLE_MS = 200;

export class StudentController {
  private socket: RoomSocket | null = null;
  private code = '';
  /** Nama untuk percobaan masuk pertama (sebelum punya token). */
  private pendingName = '';
  private token = '';
  private state: StudentState | null = null;
  /** Seed permainan yang sedang tampil di GameView (0 = tidak ada). */
  private playingSeed = 0;
  private remaining = { ms: 0, at: 0 };
  private wasDisconnected = false;
  private countdownTimer = 0;
  /** Karakter yang tampil sekarang (bisa lebih baru dari yang sudah diterima server). */
  private avatar: AvatarSpec | null = null;
  private avatarTimer = 0;
  private avatarDirty = false;
  private avatarInflight = 0;

  constructor(
    private readonly s: StudentScreens,
    private readonly game: GameView,
    private readonly audio: AudioManager,
  ) {
    s.join.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });
    s.join.code.input.addEventListener('input', () => {
      const input = s.join.code.input;
      const clean = normalizeCode(input.value);
      if (clean !== input.value) input.value = clean;
      s.join.code.setError(null);
    });
    s.join.name.input.addEventListener('input', () => s.join.name.setError(null));
    s.wait.onPick = (spec) => {
      this.avatar = spec;
      avatarPref.save(spec);
      this.queueAvatar();
    };
    s.wait.leaveBtn.addEventListener('click', () => void this.leave());
    s.wait.howtoBtn.addEventListener('click', () => s.howto.modal.open(s.howto.closeBtn));
    s.over.leaveBtn.addEventListener('click', () => void this.leave());
  }

  /** Halaman dibuka lewat link/QR (?room=KODE) atau tab ini masih punya sesi siswa. */
  init(roomParam: string | null): void {
    const code = normalizeCode(roomParam);
    const saved = studentSession.load();
    if (saved && (!code || code === saved.code)) {
      this.s.join.code.input.value = saved.code;
      this.s.join.name.input.value = saved.name;
      this.token = saved.token;
      showScreen('join');
      this.s.join.setBusy(true);
      this.connect(saved.code, saved.name);
      return;
    }
    this.s.join.code.input.value = code;
    this.showJoin();
  }

  /** Jawaban dari GameView: dinilai lokal untuk tampilan, lalu server menilai versi resmi. */
  async sendAnswer(res: AnswerResult): Promise<void> {
    const reply = await this.socket?.request('student:answer', { no: res.no, side: res.picked });
    if (reply?.ok) this.game.sync(reply.data.stats);
  }

  /** Sisa waktu ruangan menurut jam server (ms). */
  remainingMs = (): number => Math.max(0, this.remaining.ms - (performance.now() - this.remaining.at));

  async leave(): Promise<void> {
    await this.socket?.request('student:leave', {});
    this.reset();
    this.showJoin();
  }

  private showJoin(message: string | null = null): void {
    this.s.join.setBusy(false);
    showScreen('join');
    this.s.join.code.setError(message);
    const target = this.s.join.code.input.value ? this.s.join.name.input : this.s.join.code.input;
    target.focus({ preventScroll: true });
  }

  private submit(): void {
    const { code: codeField, name: nameField } = this.s.join;
    const code = normalizeCode(codeField.input.value);
    const name = cleanName(nameField.input.value);
    codeField.setError(isCode(code) ? null : 'Kode ruangan terdiri dari 6 huruf/angka.');
    nameField.setError(!name ? ERROR_TEXT['name-empty'] : isRudeName(name) ? ERROR_TEXT['name-rude'] : null);
    if (!isCode(code)) return codeField.input.focus();
    if (!name || isRudeName(name)) return nameField.input.focus();
    const saved = studentSession.load();
    this.token = saved && saved.code === code && saved.name.toLowerCase() === name.toLowerCase() ? saved.token : '';
    this.s.join.setBusy(true);
    this.connect(code, name);
  }

  private connect(code: string, name: string): void {
    this.socket?.close();
    this.code = code;
    this.pendingName = name;
    this.socket = new RoomSocket({
      code,
      onOpen: () => void this.join(),
      onConnection: (up) => {
        if (up) return;
        if (!this.state && this.token) {
          toast('Menyambung ke ruangan…', 3000); // sambung ulang setelah refresh: terus mencoba
          return;
        }
        if (!this.state) {
          // belum pernah masuk: jangan menunggu selamanya di form
          this.reset();
          this.showJoin('Server ruangan tidak bisa dihubungi. Cek koneksi internet lalu coba lagi.');
          return;
        }
        this.wasDisconnected = true;
        toast('Koneksi terputus. Menyambung lagi…', 3000);
      },
      events: {
        'student:state': (st) => this.apply(st),
        'student:tick': (t) => {
          this.remaining = { ms: t.remainingMs, at: performance.now() };
        },
        closed: () => {
          this.reset();
          toast('Ruangan sudah ditutup oleh guru.', 4000);
          this.showJoin();
        },
      },
    });
  }

  private async join(): Promise<void> {
    const socket = this.socket;
    if (!socket) return;
    const res = await socket.request('student:join', { code: this.code, name: this.pendingName, token: this.token || undefined, avatar: avatarPref.load() ?? undefined });
    if (res.ok) {
      if (this.wasDisconnected) toast('Tersambung lagi');
      this.wasDisconnected = false;
      this.token = res.data.token;
      studentSession.save({ code: this.code, name: res.data.me.name, token: res.data.token });
      this.apply(res.data);
      return;
    }
    if (res.error === 'network') return; // sambung ulang otomatis mencoba lagi
    const wasInRoom = this.state !== null;
    this.reset();
    if (res.error.startsWith('name-')) {
      this.showJoin();
      this.s.join.name.setError(res.message);
      this.s.join.name.input.focus();
    } else {
      this.showJoin(wasInRoom && res.error === 'not-found' ? 'Ruangan sudah ditutup.' : res.message);
    }
  }

  /** Kirim perubahan karakter paling banyak sekali per 200 ms (yang terakhir selalu terkirim). */
  private queueAvatar(): void {
    if (this.avatarTimer) {
      this.avatarDirty = true;
      return;
    }
    void this.flushAvatar();
    this.avatarTimer = window.setTimeout(() => {
      this.avatarTimer = 0;
      if (this.avatarDirty) {
        this.avatarDirty = false;
        this.queueAvatar();
      }
    }, AVATAR_THROTTLE_MS);
  }

  private async flushAvatar(): Promise<void> {
    const socket = this.socket;
    const spec = this.avatar;
    if (!socket || !spec) return;
    this.avatarInflight++;
    const res = await socket.request('student:avatar', spec);
    this.avatarInflight--;
    if (!res.ok && res.error === 'avatar-locked') {
      // terlambat: permainan sudah dimulai. Kembali ke karakter resmi dari server.
      this.avatar = null;
      uiSound('denied');
      toast(res.message, 3000);
      if (this.state) this.apply(this.state);
    }
  }

  private avatarBusy = (): boolean => this.avatarTimer !== 0 || this.avatarInflight > 0;

  private reset(): void {
    this.socket?.close();
    this.socket = null;
    this.state = null;
    this.token = '';
    this.playingSeed = 0;
    this.avatar = null;
    window.clearTimeout(this.avatarTimer);
    this.avatarTimer = 0;
    this.avatarDirty = false;
    studentSession.save(null);
    this.game.stop();
    window.clearInterval(this.countdownTimer);
    this.s.countdown.hide();
  }

  private apply(st: StudentState): void {
    this.state = st;
    this.remaining = { ms: st.remainingMs, at: performance.now() };
    window.clearInterval(this.countdownTimer);
    const { wait, over } = this.s;

    if (st.status === 'lobby' || st.status === 'countdown') {
      this.stopGame();
      wait.setInfo(st.me.name, st.code, st.count);
      // karakter: server adalah acuan; selama perubahanku belum terkirim/dibalas, tampilan lokal dipertahankan
      if (!this.avatar || !this.avatarBusy()) {
        const first = this.avatar === null;
        if (!this.avatar || !sameAvatar(this.avatar, st.me.avatar)) wait.setAvatar(st.me.avatar, !first);
        this.avatar = st.me.avatar;
      }
      wait.setFriends(st.friends, st.count);
      wait.setLocked(st.status === 'countdown');
      // pindah layar + fokus dulu, baru overlay (overlay menyimpan fokus ini dan mengembalikannya setelah selesai)
      if (currentScreen() !== 'wait') {
        showScreen('wait');
        wait.leaveBtn.focus({ preventScroll: true });
      }
      if (st.status === 'countdown') {
        const show = (): void => {
          const seconds = Math.ceil(this.remainingMs() / 1000);
          wait.setCountdown(seconds);
          this.s.countdown.show(seconds);
        };
        show();
        this.countdownTimer = window.setInterval(show, 100); // ketukan 3-2-1 dari overlay (uiSound 'count')
      } else {
        wait.setCountdown(null);
        this.s.countdown.hide();
      }
      return;
    }

    if (st.status === 'playing' && st.settings) {
      // pengaturan selalu ada saat bermain (server menolak Mulai tanpa pengaturan)
      const settings = st.settings;
      if (this.playingSeed !== st.seed || !this.game.isRunning) {
        this.playingSeed = st.seed;
        showScreen('game');
        this.game.start({
          difficulty: settings.difficulty,
          sequence: new QuestionSequence({ seed: st.seed, difficulty: settings.difficulty, types: settings.types }),
          seed: st.seed,
          stats: st.stats,
          remainingMs: this.remainingMs,
          onAnswer: (res) => void this.sendAnswer(res),
        });
      } else this.game.sync(st.stats);
      this.s.countdown.finish(); // "Mulai!" di atas layar game (hanya bila hitung mundur sempat tampil)
      return;
    }

    // selesai: hasil resmi dari server (bunyi selesai bila diakhiri sebelum waktu habis)
    if (this.game.isRunning && this.remainingMs() > 0) this.audio.play('gameover');
    this.stopGame();
    this.s.countdown.hide();
    over.render({
      summary: summarize(st.stats),
      reason: st.endReason ?? 'time',
      rank: st.rank,
      count: st.count,
      board: st.board ?? [],
      me: st.me.name,
    });
    if (currentScreen() !== 'over') {
      showScreen('over');
      over.leaveBtn.focus({ preventScroll: true });
    }
  }

  private stopGame(): void {
    if (this.game.isRunning) this.game.stop();
    this.playingSeed = 0;
  }
}
