import { comboNotes } from './combo-sfx';
import { MusicPlayer } from './music';
import type { MusicPlayOptions, MusicTrack } from './music';
import { loadAudioMix, loadAudioPrefs, saveAudioMix, saveAudioPrefs } from './storage';
import type { AudioMix, AudioPrefs } from './storage';

/** SFX lama (tidak diubah bunyinya): click, correct, wrong, combo, gameover, tick, thud. Sisanya baru (A108). */
export type Sfx =
  | 'click'
  | 'correct'
  | 'wrong'
  | 'combo'
  | 'gameover'
  | 'tick'
  | 'thud'
  | 'press'
  | 'back'
  | 'select'
  | 'open'
  | 'close'
  | 'copied'
  | 'download'
  | 'join'
  | 'leave'
  | 'count'
  | 'go'
  | 'podium'
  | 'denied';

export type AudioBus = 'master' | 'sfx' | 'music';

/** Semua nama SFX (urutan tampil di halaman /sound-test). */
export const SFX_NAMES: readonly Sfx[] = [
  'click',
  'press',
  'back',
  'select',
  'open',
  'close',
  'copied',
  'download',
  'join',
  'leave',
  'count',
  'go',
  'thud',
  'correct',
  'wrong',
  'combo',
  'tick',
  'gameover',
  'podium',
  'denied',
];

/**
 * Bunyi antarmuka (tombol/toggle/panel). Satu gestur = satu bunyi: bunyi antarmuka yang datang < UI_GATE_MS setelah
 * bunyi antarmuka lain diabaikan (mis. klik tombol yang juga membuka panel → hanya bunyi "open").
 */
const UI_SFX: ReadonlySet<Sfx> = new Set<Sfx>(['click', 'press', 'back', 'select', 'open', 'close']);
const UI_GATE_MS = 40;

/** Jarak minimum (ms) antar bunyi bernama sama: rentetan (mis. 30 siswa masuk sekaligus) jadi beberapa bunyi pelan saja. */
const THROTTLE_MS: Partial<Record<Sfx, number>> = {
  join: 600,
  leave: 900,
  select: 60,
  count: 300,
  tick: 150,
  denied: 300,
  copied: 300,
  download: 600,
  podium: 2000,
};

/** Batas SFX yang berbunyi bersamaan (satu SFX = satu suara walau berisi beberapa nada). */
const MAX_VOICES = 8;

/** Musik diredam sebentar saat fanfare / "Mulai!" (pengali volume musik; 0,56 ≈ −5 dB). */
const DUCK_LEVEL = 0.56;

/** Fade-in master saat tab kembali terlihat / suara dinyalakan lagi (detik). */
const RESUME_FADE = 0.3;
/** Fade-out master sebelum context ditangguhkan (bisu / tab tersembunyi), detik. */
const SUSPEND_FADE = 0.2;

const nowMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Volume dasar bus Musik (aset −18 LUFS → ±−24 LUFS; di bawah SFX). Pengali: slider Musik (`mix.music`). */
const MUSIC_VOLUME = 0.5;
const SFX_VOLUME = 0.9;

/**
 * Audio: SFX disintesis Web Audio (tanpa berkas); musik latar = dua lagu berkas lewat MusicPlayer (services/music.ts).
 * - Rantai: bus Musik → peredam (duck) ─┐
 *           bus SFX ────────────────────┴→ master → DynamicsCompressor (limiter) → speaker.
 * - Bus Musik dan SFX masing-masing on/off (toggle di pop-up Dijeda, `bm.audio`); bisu global + volume tiap bus
 *   (tombol speaker di lobi guru dan halaman /sound-test, `bm.audio-mix`).
 * - Default: Musik ON dan SFX ON (key yang belum ada = ON; hanya pilihan mute eksplisit yang disimpan).
 * - Browser memblokir audio sebelum gestur: AudioContext dibuat dan di-resume DI DALAM handler gestur pertama
 *   (armGestureUnlock: click / touchend / keydown; touchend + click wajib untuk iOS Safari), bukan diakali. Selama belum
 *   berjalan, handler tetap terpasang dan mencoba lagi di gestur berikutnya; musik fade-in begitu context 'running'.
 * - Tab tersembunyi (setActive(false)) atau bisu global: master fade-out lalu context ditangguhkan; kembali: resume lalu
 *   master fade-in.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private duckBus: GainNode | null = null;
  private master: GainNode | null = null;
  private lastUiAt = -Infinity;
  private lastAt = new Map<Sfx, number>();
  private voices: number[] = [];
  private voiceEnd = 0;
  private mixListeners = new Set<(m: AudioMix) => void>();
  mix: AudioMix = loadAudioMix();

  /** Pemutar musik latar (berkas). */
  readonly player = new MusicPlayer({ ctx: () => this.ctx, bus: () => this.musicBus });
  /** API ringkas: `audio.sfx.play('copied')`, `audio.music.play('menu')`. */
  readonly sfx = { play: (name: Sfx, level?: number): void => this.play(name, level) };
  readonly music = {
    play: (track: MusicTrack, o?: MusicPlayOptions): void => this.player.play(track, o),
    stop: (fadeOut?: number): void => this.player.stop(fadeOut),
    prefetch: (track: MusicTrack): void => void this.player.prefetch(track),
    prepare: (track: MusicTrack): void => this.player.prepare(track),
  };
  private noise: AudioBuffer | null = null;
  private active = true;
  private suspendTimer: ReturnType<typeof setTimeout> | undefined;
  private resuming: Promise<void> | null = null;
  private disarm: (() => void) | null = null;
  private listeners = new Set<(p: AudioPrefs) => void>();
  prefs: AudioPrefs = loadAudioPrefs();

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  /** Sample rate AudioContext (null sebelum gestur pertama). */
  get sampleRate(): number | null {
    return this.ctx?.sampleRate ?? null;
  }

  onChange(fn: (p: AudioPrefs) => void): void {
    this.listeners.add(fn);
  }

  /** Dipanggil dari gestur pengguna pertama. Aman dipanggil berulang. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        this.disarm?.(); // tidak ada Web Audio: tidak ada yang bisa dicoba lagi
        return;
      }
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.ctx.addEventListener?.('statechange', () => this.onState());
      const ctx = this.ctx;
      this.musicBus = ctx.createGain(); // dibuat pertama (urutan dipakai tes)
      this.sfxBus = ctx.createGain();
      this.duckBus = ctx.createGain();
      this.master = ctx.createGain();
      this.duckBus.gain.setValueAtTime(1, 0);
      this.musicBus.connect(this.duckBus);
      this.duckBus.connect(this.master);
      this.sfxBus.connect(this.master);
      // limiter sederhana: puncak gabungan (mis. benar + combo + musik) tidak pernah clipping
      const comp = ctx.createDynamicsCompressor?.();
      if (comp) {
        comp.threshold.value = -6;
        comp.knee.value = 0;
        comp.ratio.value = 20;
        comp.attack.value = 0.003;
        comp.release.value = 0.15;
        this.master.connect(comp);
        comp.connect(ctx.destination);
      } else {
        this.master.connect(ctx.destination);
      }
      this.applyPrefs(true);
      this.noise = this.makeNoise(this.ctx);
      // iOS: putar buffer kosong untuk membuka audio
      const b = this.ctx.createBuffer(1, 1, 22050);
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.connect(this.ctx.destination);
      s.start(0);
    }
    // resume() HARUS dipanggil di dalam handler gestur (iOS Safari); promise-nya dipakai SFX gestur pertama
    if (this.shouldRun()) this.resuming = this.ctx.resume().then(() => this.onState(), () => undefined);
    else this.updateRun(); // bisu / tab tersembunyi: context yang langsung berjalan (Chrome) ditangguhkan lagi
    this.onState();
  }

  /** Dipanggil bila state context berubah atau resume() selesai: begitu 'running' → mulai musik yang diminta (fade-in
   *  per lagu di MusicPlayer), lepas listener gestur. */
  private onState(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.player.kick();
    this.disarm?.();
    this.disarm = null;
  }

  /**
   * Memasang pembuka audio pada gestur pengguna: click, touchend (iOS), keydown. Tetap terpasang sampai context
   * benar-benar 'running' (gestur yang tidak dianggap browser, mis. Tab, tidak menggagalkan percobaan berikutnya).
   */
  armGestureUnlock(target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> = document): void {
    this.disarm?.();
    const handler = (): void => this.unlock();
    const events = ['click', 'touchend', 'keydown'] as const;
    for (const e of events) target.addEventListener(e, handler, { capture: true, passive: true });
    this.disarm = () => {
      for (const e of events) target.removeEventListener(e, handler, { capture: true });
    };
  }

  setMusic(on: boolean): void {
    this.prefs = { ...this.prefs, music: on };
    this.commit();
  }

  setSfx(on: boolean): void {
    this.prefs = { ...this.prefs, sfx: on };
    this.commit();
  }

  private commit(): void {
    saveAudioPrefs(this.prefs);
    this.applyPrefs(false);
    for (const fn of this.listeners) fn(this.prefs);
  }

  onMixChange(fn: (m: AudioMix) => void): void {
    this.mixListeners.add(fn);
  }

  /** Bisu global (tombol speaker). Disimpan; toggle Musik/SFX tidak berubah. */
  setMuted(muted: boolean): void {
    this.setMix({ ...this.mix, muted });
  }

  /** Volume 0–1 per bus (pengali volume dasar). Disimpan. */
  setVolume(bus: AudioBus, value: number): void {
    const v = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 1));
    this.setMix({ ...this.mix, [bus]: v });
  }

  private setMix(m: AudioMix): void {
    const muteChanged = m.muted !== this.mix.muted;
    this.mix = m;
    saveAudioMix(m);
    this.applyPrefs(false, muteChanged);
    if (muteChanged) this.updateRun();
    for (const fn of this.mixListeners) fn(m);
  }

  private musicLevel(): number {
    return MUSIC_VOLUME * this.mix.music;
  }

  private masterLevel(): number {
    return this.mix.muted ? 0 : this.mix.master;
  }

  private applyPrefs(immediate: boolean, skipMaster = false): void {
    if (!this.ctx || !this.musicBus || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    const set = (g: GainNode, v: number) => {
      g.gain.cancelScheduledValues(t);
      if (immediate) g.gain.setValueAtTime(v, t);
      else g.gain.setTargetAtTime(v, t, 0.03);
    };
    set(this.musicBus, this.prefs.music ? this.musicLevel() : 0);
    set(this.sfxBus, this.prefs.sfx ? SFX_VOLUME * this.mix.sfx : 0);
    // master: bisu/aktif diurus updateRun (fade + suspend); di sini hanya volume
    if (this.master && !skipMaster && this.shouldRun()) set(this.master, this.masterLevel());
    else if (this.master && immediate) set(this.master, this.shouldRun() ? this.masterLevel() : 0);
  }

  /** false = tangguhkan seluruh audio (tab tersembunyi). */
  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    this.updateRun();
  }

  private shouldRun(): boolean {
    return this.active && !this.mix.muted;
  }

  /**
   * Bisu / tab tersembunyi: master fade-out lalu context ditangguhkan (hemat CPU/baterai; posisi musik membeku).
   * Suara nyala / tab terlihat lagi: resume lalu master fade-in (tanpa letupan).
   */
  private updateRun(): void {
    const ctx = this.ctx;
    const g = this.master?.gain;
    if (!ctx || !g) return;
    clearTimeout(this.suspendTimer);
    this.suspendTimer = undefined;
    const t = ctx.currentTime;
    if (!this.shouldRun()) {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + SUSPEND_FADE);
      this.suspendTimer = setTimeout(() => {
        this.suspendTimer = undefined;
        if (!this.shouldRun()) void ctx.suspend();
      }, (SUSPEND_FADE + 0.05) * 1000);
      return;
    }
    this.resuming = ctx.resume().then(
      () => {
        if (!this.master || !this.shouldRun()) return;
        const now = ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setValueAtTime(0, now);
        this.master.gain.linearRampToValueAtTime(this.masterLevel(), now + RESUME_FADE);
        this.onState();
      },
      () => undefined,
    );
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private tone(o: {
    freq: number;
    start: number;
    dur: number;
    type: OscillatorType;
    vol: number;
    bus: GainNode | null;
    slideTo?: number;
    attack?: number;
    lowpass?: number;
  }): void {
    const ctx = this.ctx;
    if (!ctx || !o.bus) return;
    const osc = ctx.createOscillator();
    osc.type = o.type;
    osc.frequency.setValueAtTime(o.freq, o.start);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, o.start + o.dur);
    const g = ctx.createGain();
    const a = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, o.start);
    g.gain.linearRampToValueAtTime(o.vol, o.start + a);
    g.gain.exponentialRampToValueAtTime(0.0001, o.start + o.dur);
    let node: AudioNode = osc;
    if (o.lowpass) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lowpass;
      osc.connect(f);
      node = f;
    }
    node.connect(g).connect(o.bus);
    // lepas node setelah selesai supaya graf audio tidak menumpuk
    osc.onended = () => {
      osc.disconnect();
      if (node !== osc) node.disconnect();
      g.disconnect();
    };
    osc.start(o.start);
    osc.stop(o.start + o.dur + 0.05);
    if (o.bus === this.sfxBus) this.voiceEnd = Math.max(this.voiceEnd, o.start + o.dur + 0.05);
  }

  /** Desis lembut (noise buffer bersama, dibuat sekali) lewat bandpass: dasar "whoosh" buka/tutup panel. */
  private whoosh(o: { start: number; dur: number; from: number; to: number; vol: number }): void {
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.sfxBus) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(o.from, o.start);
    bp.frequency.exponentialRampToValueAtTime(o.to, o.start + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, o.start);
    g.gain.linearRampToValueAtTime(o.vol, o.start + Math.min(0.03, o.dur / 2));
    g.gain.exponentialRampToValueAtTime(0.0001, o.start + o.dur);
    src.connect(bp).connect(g).connect(this.sfxBus);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
    };
    src.start(o.start);
    src.stop(o.start + o.dur + 0.02);
    this.voiceEnd = Math.max(this.voiceEnd, o.start + o.dur + 0.02);
  }

  /** Musik diredam ke DUCK_LEVEL selama `dur` detik lalu kembali (fanfare, "Mulai!"). */
  private duck(start: number, dur: number): void {
    const g = this.duckBus?.gain;
    if (!g) return;
    g.cancelScheduledValues(start);
    g.setTargetAtTime(DUCK_LEVEL, start, 0.04);
    g.setTargetAtTime(1, start + dur, 0.25);
  }

  /**
   * Menandai bahwa gestur ini sudah "punya" bunyi (atau sengaja tanpa bunyi), sehingga bunyi klik umum di bubbling
   * dokumen dilewati. Dipakai main.ts untuk tombol `data-sfx`.
   */
  claimUi(): void {
    this.lastUiAt = nowMs();
  }

  /** Gerbang + throttle + batas suara. true = boleh berbunyi (dan dicatat). */
  private admit(name: Sfx): boolean {
    const now = nowMs();
    if (UI_SFX.has(name)) {
      if (now - this.lastUiAt < UI_GATE_MS) return false;
    }
    const gap = THROTTLE_MS[name];
    if (gap !== undefined && now - (this.lastAt.get(name) ?? -Infinity) < gap) return false;
    const ctx = this.ctx;
    if (ctx) {
      this.voices = this.voices.filter((end) => end > ctx.currentTime);
      if (this.voices.length >= MAX_VOICES) return false;
    }
    if (UI_SFX.has(name)) this.lastUiAt = now;
    this.lastAt.set(name, now);
    return true;
  }

  /** Memainkan efek. `level` (1–5, tingkat combo) hanya dipakai untuk 'combo'. */
  play(name: Sfx, level = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.prefs.sfx || !this.active || this.mix.muted) return;
    if (!this.admit(name)) return;
    if (ctx.state === 'running') {
      this.playNow(ctx, name, level);
      return;
    }
    // gestur pertama: resume() masih berjalan → bunyikan begitu running (bila tak kunjung running, dibuang)
    void this.resuming?.then(() => {
      if (this.ctx === ctx && ctx.state === 'running' && this.prefs.sfx && this.active) this.playNow(ctx, name, level);
    });
  }

  private playNow(ctx: AudioContext, name: Sfx, level: number): void {
    const t = ctx.currentTime + 0.005;
    this.voiceEnd = t;
    this.render(name, t, level);
    this.voices.push(this.voiceEnd);
  }

  /**
   * Desain bunyi. Palet sama dengan bunyi lama: sine/triangle, tangga nada C mayor (C–E–G–A, akor musik latar
   * C–Am–F–G), durasi pendek. Puncak tiap SFX baru ≤ ±0,55 sebelum bus SFX (0,9) → ±−6 dBFS; limiter menjaga sisanya.
   */
  private render(name: Sfx, t: number, level: number): void {
    const bus = this.sfxBus;
    const C5 = 523.25;
    const E5 = 659.25;
    const G5 = 783.99;
    const A5 = 880;
    const C6 = 1046.5;
    const E6 = 1318.51;
    const G6 = 1567.98;
    switch (name) {
      case 'click':
        this.tone({ freq: 880, slideTo: 620, start: t, dur: 0.05, type: 'sine', vol: 0.25, bus });
        break;
      case 'correct':
        this.tone({ freq: 659.25, start: t, dur: 0.12, type: 'triangle', vol: 0.4, bus });
        this.tone({ freq: 987.77, start: t + 0.09, dur: 0.2, type: 'triangle', vol: 0.4, bus });
        break;
      case 'wrong':
        this.tone({ freq: 220, slideTo: 90, start: t, dur: 0.32, type: 'sawtooth', vol: 0.35, bus, lowpass: 900 });
        this.tone({ freq: 165, slideTo: 70, start: t + 0.05, dur: 0.3, type: 'square', vol: 0.15, bus, lowpass: 600 });
        break;
      case 'combo':
        // arpeggio naik (lihat services/combo-sfx.ts); dimulai sesudah bunyi 'correct' selesai
        for (const n of comboNotes(level)) {
          this.tone({ freq: n.freq, start: t + n.start, dur: n.dur, type: n.type, vol: n.vol, bus, lowpass: 6000 });
        }
        break;
      case 'gameover': {
        const seq = [392.0, 349.23, 311.13, 261.63];
        seq.forEach((f, i) => this.tone({ freq: f, start: t + i * 0.18, dur: 0.3, type: 'triangle', vol: 0.4, bus }));
        this.tone({ freq: 130.81, start: t + 0.72, dur: 0.7, type: 'sine', vol: 0.5, bus });
        break;
      }
      case 'tick':
        this.tone({ freq: 1500, start: t, dur: 0.03, type: 'square', vol: 0.12, bus, lowpass: 4000 });
        break;
      case 'thud':
        this.tone({ freq: 140, slideTo: 55, start: t, dur: 0.14, type: 'sine', vol: 0.5, bus });
        break;
      /* ---------- baru (A108) ---------- */
      case 'press': // tombol utama: ketuk pendek, naik tipis (kebalikan 'click' yang turun)
        this.tone({ freq: G5, slideTo: C6, start: t, dur: 0.07, type: 'triangle', vol: 0.3, bus });
        this.tone({ freq: G5 * 2, slideTo: C6 * 2, start: t, dur: 0.05, type: 'sine', vol: 0.06, bus });
        break;
      case 'back': // keluar / kembali: turun tipis, lebih rendah dari 'click'
        this.tone({ freq: E5, slideTo: 392, start: t, dur: 0.09, type: 'sine', vol: 0.26, bus });
        break;
      case 'select': // toggle / pilih opsi: satu denting kecil
        this.tone({ freq: C6, start: t, dur: 0.05, type: 'triangle', vol: 0.18, bus });
        this.tone({ freq: G6, start: t + 0.01, dur: 0.04, type: 'sine', vol: 0.05, bus });
        break;
      case 'open': // panel/pop-up terbuka: desis naik + nada lembut
        this.whoosh({ start: t, dur: 0.14, from: 700, to: 2600, vol: 0.12 });
        this.tone({ freq: C5, slideTo: G5, start: t + 0.02, dur: 0.12, type: 'sine', vol: 0.14, bus, attack: 0.01 });
        break;
      case 'close': // panel tertutup: kebalikannya, lebih pendek
        this.whoosh({ start: t, dur: 0.11, from: 2200, to: 600, vol: 0.1 });
        this.tone({ freq: G5, slideTo: C5, start: t, dur: 0.1, type: 'sine', vol: 0.12, bus, attack: 0.01 });
        break;
      case 'copied': // salin link berhasil: dua nada naik (G5 → C6), konfirmasi
        this.tone({ freq: G5, start: t, dur: 0.09, type: 'triangle', vol: 0.3, bus });
        this.tone({ freq: C6, start: t + 0.08, dur: 0.18, type: 'triangle', vol: 0.3, bus });
        this.tone({ freq: C6 * 2, start: t + 0.08, dur: 0.12, type: 'sine', vol: 0.05, bus });
        break;
      case 'download': // unduh CSV: arpeggio C–E–G cepat, mendarat
        [C5, E5, G5].forEach((f, i) => this.tone({ freq: f, start: t + i * 0.06, dur: 0.1, type: 'triangle', vol: 0.26, bus }));
        this.tone({ freq: C6, start: t + 0.18, dur: 0.16, type: 'sine', vol: 0.16, bus });
        break;
      case 'join': // siswa masuk: pop lembut (gelembung)
        this.tone({ freq: A5, slideTo: E6, start: t, dur: 0.07, type: 'sine', vol: 0.2, bus, attack: 0.006 });
        break;
      case 'leave': // siswa keluar: sangat pelan, turun
        this.tone({ freq: E5, slideTo: C5 / 1.5, start: t, dur: 0.1, type: 'sine', vol: 0.07, bus, attack: 0.01 });
        break;
      case 'count': // hitung mundur 3-2-1: ketuk kayu (C6 + badan C5)
        this.tone({ freq: C6, start: t, dur: 0.07, type: 'triangle', vol: 0.26, bus });
        this.tone({ freq: C5, start: t, dur: 0.09, type: 'sine', vol: 0.18, bus });
        break;
      case 'go': // "Mulai!": akor C mayor terang, sedikit bertingkat
        this.duck(t, 0.4);
        this.tone({ freq: E5, start: t, dur: 0.3, type: 'triangle', vol: 0.13, bus });
        this.tone({ freq: G5, start: t + 0.02, dur: 0.32, type: 'triangle', vol: 0.15, bus });
        this.tone({ freq: C6, start: t + 0.04, dur: 0.38, type: 'triangle', vol: 0.2, bus });
        this.tone({ freq: C6 * 2, start: t + 0.04, dur: 0.2, type: 'sine', vol: 0.05, bus });
        break;
      case 'podium': {
        // sinkron dengan animasi podium (A106): blok 3 → 2 → 1 naik tiap 150 ms (satu nada per blok), lalu fanfare
        // pendek juara 1 saat angkanya muncul (±0,7 dtk). Total ±1,4 dtk.
        this.duck(t, 1.4);
        [C5, E5, G5].forEach((f, i) => {
          this.tone({ freq: f, start: t + i * 0.15, dur: 0.14, type: 'triangle', vol: 0.24, bus });
          this.tone({ freq: f * 2, start: t + i * 0.15, dur: 0.08, type: 'sine', vol: 0.04, bus });
        });
        const f0 = t + 0.7;
        this.tone({ freq: G5, start: f0, dur: 0.12, type: 'triangle', vol: 0.22, bus });
        this.tone({ freq: C6, start: f0 + 0.12, dur: 0.12, type: 'triangle', vol: 0.22, bus });
        this.tone({ freq: G5, start: f0 + 0.24, dur: 0.44, type: 'triangle', vol: 0.12, bus });
        this.tone({ freq: C6, start: f0 + 0.24, dur: 0.46, type: 'triangle', vol: 0.15, bus });
        this.tone({ freq: E6, start: f0 + 0.24, dur: 0.46, type: 'triangle', vol: 0.13, bus });
        this.tone({ freq: G6, start: f0 + 0.26, dur: 0.3, type: 'sine', vol: 0.05, bus });
        break;
      }
      case 'denied': // aksi ditolak: "bonk" kecil, tidak menghukum
        this.tone({ freq: 233.08, slideTo: 174.61, start: t, dur: 0.11, type: 'triangle', vol: 0.3, bus, lowpass: 1200 });
        break;
    }
  }
}
