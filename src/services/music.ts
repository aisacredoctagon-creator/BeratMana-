/**
 * Musik latar dari berkas (dua lagu RoccoW, lihat CREDITS.md), diputar gapless lewat Web Audio.
 *
 * Aset dibuat oleh `npm run audio:build` (scripts/audio-build.mjs): mono 44,1 kHz, −18 LUFS, OGG Vorbis + M4A AAC,
 * plus metadata loop (`bgm-*.json`, detik). Nama berkas berhash dari Vite (cache panjang aman).
 *
 * - Loop: AudioBufferSourceNode `loop = true` dengan loopStart/loopEnd dari metadata (bukan <audio loop>).
 * - Memori: hanya data terkompresi (±1 MB) yang disimpan; PCM hasil decode (±20 MB per lagu) hanya ada untuk lagu yang
 *   sedang/akan diputar dan dilepas setelah fade-out selesai. Decode memakai OfflineAudioContext pada sample rate aset
 *   (44,1 kHz), jadi tidak di-resample naik ke 48 kHz (hemat ±9%); AudioBufferSourceNode me-resample saat diputar.
 * - Semua perpindahan lewat ramp gain (tanpa potongan); satu source per lagu; node di-stop dan di-disconnect saat
 *   selesai; satu-satunya timer adalah penghenti setelah fade-out (selalu dibersihkan).
 */
import gameMeta from '../assets/audio/bgm-game.json';
import gameM4a from '../assets/audio/bgm-game.m4a?url';
import gameOgg from '../assets/audio/bgm-game.ogg?url';
import menuMeta from '../assets/audio/bgm-menu.json';
import menuM4a from '../assets/audio/bgm-menu.m4a?url';
import menuOgg from '../assets/audio/bgm-menu.ogg?url';

export type MusicTrack = 'menu' | 'game';
export type MusicFormat = 'ogg' | 'm4a';

export interface LoopMeta {
  title: string;
  artist: string;
  sampleRate: number;
  channels: number;
  duration: number;
  loopStart: number;
  loopEnd: number;
  bpm: number;
  loopBars: number;
}

export interface TrackSource {
  meta: LoopMeta;
  urls: Record<MusicFormat, string>;
}

export const MUSIC_TRACKS: Record<MusicTrack, TrackSource> = {
  menu: { meta: menuMeta, urls: { ogg: menuOgg, m4a: menuM4a } },
  game: { meta: gameMeta, urls: { ogg: gameOgg, m4a: gameM4a } },
};

/** Durasi transisi (detik). Semua lewat ramp gain. */
export const MUSIC_FADE = {
  /** Musik menu masuk (layar non-gameplay, atau setelah gestur pertama). */
  menuIn: 1.2,
  /** Hitung mundur mulai: musik menu keluar. */
  countdownOut: 0.8,
  /** "Mulai!": musik game masuk dari awal berkas. */
  gameIn: 1,
  /** Detik terakhir permainan: musik game keluar sebelum podium/hasil. */
  endingOut: 1,
  /** Pindah dari layar gameplay ke layar lain (diakhiri lebih awal, keluar, tutup ruangan): selesai sebelum fanfare
   *  podium (nada juara 1 pada ±0,7 dtk). */
  leaveGameOut: 0.7,
  /** Jeda sebelum musik menu kembali setelah permainan (reveal podium ±1,4 dtk). */
  menuReturnDelay: 1.5,
  /** Musik menu kembali setelah permainan. */
  menuReturnIn: 1.5,
} as const;

/**
 * Isyarat transisi (satu tempat untuk aturan musik; dipakai main.ts dan halaman /sound-test):
 * - 'menu': layar non-gameplay (menu masuk 1,2 dtk; tidak berbuat apa-apa bila sudah berbunyi).
 * - 'after-game': dari layar gameplay ke layar lain (hasil, keluar, tutup ruangan): game keluar 0,7 dtk (selesai
 *   sebelum fanfare podium), menu kembali setelah 1,5 dtk dengan fade-in 1,5 dtk.
 * - 'countdown': hitung mundur mulai → menu keluar 0,8 dtk, lagu game di-decode.
 * - 'go': "Mulai!" → game masuk 1 dtk dari awal berkas.
 * - 'game': masuk layar gameplay tanpa hitung mundur (bergabung di tengah permainan).
 * - 'cancel': hitung mundur dibatalkan → menu kembali.
 * - 'ending': ±1 dtk terakhir permainan → game keluar 1 dtk.
 */
export type MusicCue = 'menu' | 'after-game' | 'countdown' | 'go' | 'game' | 'cancel' | 'ending';

export interface MusicPlayOptions {
  /** Fade-in lagu baru (detik). */
  fadeIn?: number;
  /** Fade-out lagu yang sedang berbunyi (detik). */
  fadeOut?: number;
  /** Jeda sebelum lagu baru mulai (detik, jam audio). */
  delay?: number;
  /** Posisi awal di berkas (detik). */
  offset?: number;
}

interface Voice {
  track: MusicTrack;
  src: AudioBufferSourceNode;
  gain: GainNode;
  stopping: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** Waktu context saat posisi berkas = `offset` (untuk menghitung posisi putar). */
  t0: number;
  offset: number;
}

export interface MusicHost {
  ctx(): AudioContext | null;
  bus(): GainNode | null;
}

/** Byte PCM float32 hasil decode: durasi × sample rate × kanal × 4. */
export const decodedBytes = (meta: Pick<LoopMeta, 'duration' | 'channels'>, rate: number): number => meta.duration * rate * meta.channels * 4;

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => BaseAudioContext;

export class MusicPlayer {
  private compressed = new Map<MusicTrack, Promise<ArrayBuffer | null>>();
  private buffers = new Map<MusicTrack, AudioBuffer>();
  private decoding = new Map<MusicTrack, Promise<AudioBuffer | null>>();
  private voices = new Set<Voice>();
  private current: Voice | null = null;
  /** Lagu yang seharusnya berbunyi (null = diam). */
  wanted: MusicTrack | null = null;
  /** Lagu yang sudah di-decode lebih dulu (hitung mundur) dan tidak boleh dilepas. */
  private prepared: MusicTrack | null = null;
  private pending = false;
  private seq = 0;
  private format: MusicFormat | null = null;

  constructor(
    private readonly host: MusicHost,
    private readonly sources: Record<MusicTrack, TrackSource> = MUSIC_TRACKS,
    private readonly fetchFn: (url: string) => Promise<Response> = (u) => fetch(u),
  ) {}

  /** Format yang didukung browser (OGG Vorbis bila bisa, selain itu M4A AAC). */
  pickFormat(): MusicFormat {
    if (this.format) return this.format;
    let ogg = '';
    try {
      ogg = typeof document !== 'undefined' ? document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') : 'maybe';
    } catch {
      ogg = '';
    }
    this.format = ogg ? 'ogg' : 'm4a';
    return this.format;
  }

  /** Ambil data terkompresi (tanpa decode). Aman dipanggil berulang. */
  prefetch(track: MusicTrack): Promise<ArrayBuffer | null> {
    const hit = this.compressed.get(track);
    if (hit) return hit;
    const url = this.sources[track].urls[this.pickFormat()];
    const p = this.fetchFn(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null)
      .then((b) => {
        if (!b) this.compressed.delete(track); // gagal (offline): boleh dicoba lagi nanti
        return b;
      });
    this.compressed.set(track, p);
    return p;
  }

  /** Decode lebih dulu (mis. saat hitung mundur) supaya "Mulai!" tidak menunggu. */
  prepare(track: MusicTrack): void {
    this.prepared = track;
    void this.decode(track);
  }

  private decodeData(data: ArrayBuffer, meta: LoopMeta): Promise<AudioBuffer> {
    const w = (typeof window !== 'undefined' ? window : {}) as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor };
    const Off = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
    let target: BaseAudioContext | null = null;
    try {
      target = Off ? new Off(meta.channels, 1, meta.sampleRate) : null;
    } catch {
      target = null;
    }
    target ??= this.host.ctx();
    if (!target) return Promise.reject(new Error('no-context'));
    const ctx = target;
    // bentuk callback + promise: Safari lama hanya mengenal callback
    return new Promise<AudioBuffer>((resolve, reject) => {
      const p = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
      p?.catch?.(reject);
    });
  }

  private decode(track: MusicTrack): Promise<AudioBuffer | null> {
    const ready = this.buffers.get(track);
    if (ready) return Promise.resolve(ready);
    const running = this.decoding.get(track);
    if (running) return running;
    const p = (async (): Promise<AudioBuffer | null> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const data = await this.prefetch(track);
        if (!data) return null;
        try {
          // decodeAudioData melepas (detach) ArrayBuffer-nya → decode salinan, data terkompresi tetap untuk decode ulang
          const buf = await this.decodeData(data.slice(0), this.sources[track].meta);
          this.buffers.set(track, buf);
          return buf;
        } catch {
          // canPlayType bilang bisa tapi decode gagal → pindah ke format cadangan sekali
          if (this.format !== 'ogg') return null;
          this.format = 'm4a';
          this.compressed.clear();
        }
      }
      return null;
    })();
    this.decoding.set(track, p);
    void p.finally(() => this.decoding.delete(track));
    return p;
  }

  /**
   * Putar `track`. Lagu yang sedang berbunyi memudar keluar (`fadeOut`), lagu baru masuk setelah `delay` dengan
   * `fadeIn`. Sudah berbunyi / sedang disiapkan → tidak berbuat apa-apa. Sebelum gestur pertama hanya dicatat; mulai
   * saat context berjalan (`kick`).
   */
  play(track: MusicTrack, o: MusicPlayOptions = {}): void {
    if (this.wanted === track && ((this.current && !this.current.stopping) || this.pending)) return;
    const token = ++this.seq;
    this.wanted = track;
    if (this.prepared !== track) this.prepared = null;
    const ctx = this.host.ctx();
    const fadeIn = o.fadeIn ?? MUSIC_FADE.menuIn;
    // lagu yang sama sedang memudar keluar (mis. hitung mundur dibatalkan) → naikkan lagi, tanpa source kedua
    const fading = [...this.voices].find((v) => v.track === track && v.stopping);
    if (fading && ctx && o.offset === undefined) {
      this.fadeOutCurrent(o.fadeOut ?? MUSIC_FADE.countdownOut);
      this.revive(fading, ctx, fadeIn);
      this.release();
      return;
    }
    this.fadeOutCurrent(o.fadeOut ?? MUSIC_FADE.countdownOut);
    this.release();
    if (!ctx || ctx.state !== 'running') {
      this.pending = false;
      return;
    }
    const at = ctx.currentTime + (o.delay ?? 0);
    this.pending = true;
    void this.decode(track).then((buf) => {
      if (token !== this.seq) return;
      this.pending = false;
      if (!buf || this.host.ctx() !== ctx) return;
      this.startVoice(track, buf, ctx, Math.max(at, ctx.currentTime + 0.03), fadeIn, o.offset ?? 0);
    });
  }

  /** Senyapkan musik dengan fade-out. */
  stop(fadeOut: number = MUSIC_FADE.countdownOut): void {
    this.seq++;
    this.wanted = null;
    this.pending = false;
    this.fadeOutCurrent(fadeOut);
  }

  cue(c: MusicCue): void {
    switch (c) {
      case 'menu':
      case 'cancel':
        this.play('menu', { fadeIn: MUSIC_FADE.menuIn });
        break;
      case 'after-game':
        this.play('menu', { fadeOut: MUSIC_FADE.leaveGameOut, delay: MUSIC_FADE.menuReturnDelay, fadeIn: MUSIC_FADE.menuReturnIn });
        break;
      case 'countdown':
        this.stop(MUSIC_FADE.countdownOut);
        this.prepare('game');
        break;
      case 'go':
      case 'game':
        this.play('game', { fadeIn: MUSIC_FADE.gameIn, fadeOut: MUSIC_FADE.countdownOut });
        break;
      case 'ending':
        if (this.wanted === 'game') this.stop(MUSIC_FADE.endingOut);
        break;
    }
  }

  /** Halaman tes: putar ulang `track` dari `offset` detik (mis. 3 dtk sebelum loopEnd untuk mendengar sambungan). */
  restart(track: MusicTrack, offset: number): void {
    this.stop(0.05);
    this.play(track, { offset, fadeIn: 0.05, fadeOut: 0.05 });
  }

  /** Context baru berjalan (gestur pertama): mulai lagu yang diminta sebelumnya. */
  kick(): void {
    const w = this.wanted;
    if (!w || this.current || this.pending) return;
    this.wanted = null;
    this.play(w, { fadeIn: MUSIC_FADE.menuIn });
  }

  /** Lagu yang sedang (atau akan) berbunyi. */
  get playing(): MusicTrack | null {
    return this.current?.track ?? null;
  }

  /** Posisi putar sekarang (detik di berkas, sudah memperhitungkan loop), untuk halaman tes. */
  position(): number | null {
    const v = this.current;
    const ctx = this.host.ctx();
    if (!v || !ctx) return null;
    const { loopStart, loopEnd } = this.sources[v.track].meta;
    const p = v.offset + Math.max(0, ctx.currentTime - v.t0);
    return p < loopEnd ? p : loopStart + ((p - loopStart) % (loopEnd - loopStart));
  }

  /** Byte PCM yang sedang ditahan (hasil decode), per lagu. */
  memory(): Partial<Record<MusicTrack, number>> {
    const out: Partial<Record<MusicTrack, number>> = {};
    for (const [t, b] of this.buffers) out[t] = b.length * b.numberOfChannels * 4;
    return out;
  }

  private startVoice(track: MusicTrack, buf: AudioBuffer, ctx: AudioContext, when: number, fadeIn: number, offset: number): void {
    const bus = this.host.bus();
    if (!bus) return;
    const { loopStart, loopEnd } = this.sources[track].meta;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = loopStart;
    src.loopEnd = Math.min(loopEnd, buf.duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(1, when + Math.max(0.005, fadeIn));
    src.connect(gain).connect(bus);
    src.start(when, offset);
    const v: Voice = { track, src, gain, stopping: false, timer: undefined, t0: when, offset };
    src.onended = () => this.endVoice(v);
    this.voices.add(v);
    this.current = v;
  }

  private revive(v: Voice, ctx: AudioContext, fadeIn: number): void {
    clearTimeout(v.timer);
    v.timer = undefined;
    v.stopping = false;
    const g = v.gain.gain;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(1, t + Math.max(0.005, fadeIn));
    this.current = v;
  }

  private fadeOutCurrent(dur: number): void {
    const v = this.current;
    this.current = null;
    const ctx = this.host.ctx();
    if (!v || v.stopping || !ctx) return;
    v.stopping = true;
    const g = v.gain.gain;
    const t = ctx.currentTime;
    const d = Math.max(0.005, dur);
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + d);
    // source dihentikan setelah senyap (timer, bukan stop() terjadwal, supaya bisa dinaikkan lagi oleh revive)
    v.timer = setTimeout(() => this.endVoice(v), (d + 0.1) * 1000);
  }

  private endVoice(v: Voice): void {
    if (!this.voices.has(v)) return;
    clearTimeout(v.timer);
    this.voices.delete(v);
    if (this.current === v) this.current = null;
    v.src.onended = null;
    try {
      v.src.stop();
    } catch {
      /* sudah berhenti */
    }
    v.src.disconnect();
    v.gain.disconnect();
    this.release();
  }

  /** Lepas PCM lagu yang tidak diminta, tidak disiapkan, dan tidak sedang berbunyi (data terkompresi tetap). */
  private release(): void {
    for (const t of [...this.buffers.keys()]) {
      if (t === this.wanted || t === this.prepared || [...this.voices].some((v) => v.track === t)) continue;
      this.buffers.delete(t);
    }
  }
}
