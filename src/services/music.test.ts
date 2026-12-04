import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import menuMeta from '../assets/audio/bgm-menu.json';
import gameMeta from '../assets/audio/bgm-game.json';
import { MUSIC_FADE, MusicPlayer, decodedBytes } from './music';
import type { MusicTrack, TrackSource } from './music';

/* Web Audio palsu secukupnya: param mencatat jadwal, source mencatat start/stop/loop, decode mengembalikan buffer palsu. */
class FakeParam {
  value = 0;
  calls: Array<[string, number, number]> = [];
  setValueAtTime(v: number, t: number): void {
    this.value = v;
    this.calls.push(['set', v, t]);
  }
  linearRampToValueAtTime(v: number, t: number): void {
    this.value = v;
    this.calls.push(['ramp', v, t]);
  }
  setTargetAtTime(v: number, t: number): void {
    this.value = v;
    this.calls.push(['target', v, t]);
  }
  cancelScheduledValues(): void {}
}
class FakeNode {
  out: unknown[] = [];
  disconnected = false;
  connect(n: unknown): unknown {
    this.out.push(n);
    return n;
  }
  disconnect(): void {
    this.disconnected = true;
  }
}
interface FakeSource extends FakeNode {
  buffer: { tag: string } | null;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  started: [number, number] | null;
  stopped: boolean;
  onended: (() => void) | null;
}

class FakeCtx {
  state = 'running';
  currentTime = 10;
  sources: FakeSource[] = [];
  gains: FakeParam[] = [];
  decodes: string[] = [];
  failOgg = false;
  createGain() {
    const gain = new FakeParam();
    this.gains.push(gain);
    return Object.assign(new FakeNode(), { gain });
  }
  createBufferSource(): FakeSource {
    const s = Object.assign(new FakeNode(), {
      buffer: null,
      loop: false,
      loopStart: 0,
      loopEnd: 0,
      started: null as [number, number] | null,
      stopped: false,
      onended: null,
      start(this: FakeSource, when: number, offset: number) {
        this.started = [when, offset];
      },
      stop(this: FakeSource) {
        this.stopped = true;
      },
    });
    this.sources.push(s);
    return s;
  }
  decodeAudioData(data: ArrayBuffer, ok: (b: unknown) => void, fail: (e: unknown) => void): Promise<unknown> {
    const tag = new TextDecoder().decode(data);
    this.decodes.push(tag);
    if (this.failOgg && tag.endsWith('.ogg')) {
      fail(new Error('decode'));
      return Promise.reject(new Error('decode'));
    }
    const b = { tag, duration: 200, length: 44100 * 100, numberOfChannels: 1 };
    ok(b);
    return Promise.resolve(b);
  }
}

const SOURCES: Record<MusicTrack, TrackSource> = {
  menu: { meta: menuMeta, urls: { ogg: 'menu.ogg', m4a: 'menu.m4a' } },
  game: { meta: gameMeta, urls: { ogg: 'game.ogg', m4a: 'game.m4a' } },
};

const flush = async (): Promise<void> => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

function setup(o: { running?: boolean; canOgg?: boolean } = {}) {
  const ctx = new FakeCtx();
  if (o.running === false) ctx.state = 'suspended';
  const bus = new FakeNode();
  const fetched: string[] = [];
  const fetchFn = async (url: string) => {
    fetched.push(url);
    return { ok: true, arrayBuffer: async () => new TextEncoder().encode(url).buffer } as Response;
  };
  vi.stubGlobal('document', { createElement: () => ({ canPlayType: () => (o.canOgg === false ? '' : 'probably') }) });
  // tanpa OfflineAudioContext → decode memakai context utama (cukup untuk tes)
  vi.stubGlobal('window', {});
  const p = new MusicPlayer({ ctx: () => ctx as unknown as AudioContext, bus: () => bus as unknown as GainNode }, SOURCES, fetchFn);
  return { p, ctx, bus, fetched };
}

describe('MusicPlayer: loop gapless dan pemuatan', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('memutar AudioBufferSourceNode loop dengan loopStart/loopEnd dari metadata, fade-in dari 0', async () => {
    const { p, ctx } = setup();
    p.play('menu', { fadeIn: 1.2 });
    await flush();
    const src = ctx.sources[0] as FakeSource;
    expect(src.loop).toBe(true);
    expect(src.loopStart).toBe(menuMeta.loopStart);
    expect(src.loopEnd).toBe(menuMeta.loopEnd);
    expect(src.started?.[1]).toBe(0); // dari awal berkas
    const g = ctx.gains[0] as FakeParam;
    expect(g.calls[0]).toEqual(['set', 0, src.started?.[0]]);
    expect(g.calls[1]?.[0]).toBe('ramp');
    expect(g.calls[1]?.[1]).toBe(1);
    expect((g.calls[1]?.[2] ?? 0) - (src.started?.[0] ?? 0)).toBeCloseTo(1.2, 5);
    expect(p.playing).toBe('menu');
  });

  it('OGG bila didukung; selain itu M4A. Decode OGG gagal → pindah ke M4A sekali', async () => {
    const a = setup({ canOgg: false });
    a.p.play('menu');
    await flush();
    expect(a.fetched).toEqual(['menu.m4a']);
    vi.unstubAllGlobals();

    const b = setup();
    b.ctx.failOgg = true;
    b.p.play('menu');
    await flush();
    await flush();
    expect(b.fetched).toEqual(['menu.ogg', 'menu.m4a']);
    expect(b.ctx.sources.length).toBe(1);
  });

  it('sebelum context berjalan (belum ada gestur): hanya dicatat, lalu dimulai saat kick()', async () => {
    const { p, ctx } = setup({ running: false });
    p.play('menu');
    await flush();
    expect(ctx.sources.length).toBe(0);
    expect(ctx.decodes.length).toBe(0);
    ctx.state = 'running';
    p.kick();
    await flush();
    expect(ctx.sources.length).toBe(1);
  });

  it('prefetch hanya mengunduh data terkompresi sekali; decode memakai salinan sehingga bisa di-decode ulang', async () => {
    const { p, ctx, fetched } = setup();
    void p.prefetch('game');
    void p.prefetch('game');
    await flush();
    expect(fetched).toEqual(['game.ogg']);
    expect(ctx.decodes.length).toBe(0); // belum di-decode
    p.play('game');
    await flush();
    p.play('menu', { fadeOut: 0.5 });
    await flush();
    vi.advanceTimersByTime(700);
    p.play('game');
    await flush();
    expect(fetched.filter((u) => u === 'game.ogg').length).toBe(1);
    expect(ctx.decodes.filter((t) => t === 'game.ogg').length).toBe(2); // PCM dilepas lalu di-decode ulang
  });
});

describe('MusicPlayer: transisi dan memori', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('ganti lagu: lagu lama ramp ke 0, lalu di-stop + disconnect, PCM-nya dilepas (hanya lagu aktif yang ditahan)', async () => {
    const { p, ctx } = setup();
    p.play('menu');
    await flush();
    p.play('game', { fadeOut: 1, fadeIn: 1 });
    await flush();
    const [menuSrc, gameSrc] = ctx.sources as [FakeSource, FakeSource];
    const menuGain = ctx.gains[0] as FakeParam;
    expect(menuGain.calls.at(-1)).toEqual(['ramp', 0, ctx.currentTime + 1]);
    expect(menuSrc.stopped).toBe(false);
    expect(Object.keys(p.memory()).sort()).toEqual(['game', 'menu']); // sesaat saat crossfade
    vi.advanceTimersByTime(1200);
    expect(menuSrc.stopped).toBe(true);
    expect(menuSrc.disconnected).toBe(true);
    expect(gameSrc.stopped).toBe(false);
    expect(Object.keys(p.memory())).toEqual(['game']);
  });

  it('hitung mundur: menu keluar 0,8 dtk dan lagu game di-decode (belum berbunyi); "Mulai!": game masuk 1 dtk dari awal', async () => {
    const { p, ctx } = setup();
    p.cue('menu');
    await flush();
    p.cue('countdown');
    await flush();
    expect((ctx.gains[0] as FakeParam).calls.at(-1)).toEqual(['ramp', 0, ctx.currentTime + MUSIC_FADE.countdownOut]);
    expect(ctx.decodes).toContain('game.ogg');
    expect(ctx.sources.length).toBe(1); // game belum diputar
    vi.advanceTimersByTime(1000);
    expect(Object.keys(p.memory())).toEqual(['game']); // PCM menu dilepas, game disiapkan
    p.cue('go');
    await flush();
    const game = ctx.sources[1] as FakeSource;
    expect(game.started?.[1]).toBe(0);
    const g = ctx.gains[1] as FakeParam;
    expect((g.calls[1]?.[2] ?? 0) - (game.started?.[0] ?? 0)).toBeCloseTo(MUSIC_FADE.gameIn, 5);
  });

  it('hitung mundur dibatalkan sebelum menu senyap → menu yang sama dinaikkan lagi (tidak ada source kedua)', async () => {
    const { p, ctx } = setup();
    p.cue('menu');
    await flush();
    p.cue('countdown');
    vi.advanceTimersByTime(300);
    p.cue('cancel');
    await flush();
    vi.advanceTimersByTime(2000);
    expect(ctx.sources.filter((s) => s.buffer?.tag === 'menu.ogg').length).toBe(1);
    expect((ctx.sources[0] as FakeSource).stopped).toBe(false);
    expect((ctx.gains[0] as FakeParam).calls.at(-1)?.[1]).toBe(1);
  });

  it('akhir permainan: game keluar sebelum fanfare, menu kembali 1,5 dtk kemudian dengan fade-in 1,5 dtk', async () => {
    const { p, ctx } = setup();
    p.cue('game');
    await flush();
    p.cue('after-game');
    await flush();
    expect((ctx.gains[0] as FakeParam).calls.at(-1)).toEqual(['ramp', 0, ctx.currentTime + MUSIC_FADE.leaveGameOut]);
    const menu = ctx.sources[1] as FakeSource;
    expect(menu.started?.[0]).toBeCloseTo(ctx.currentTime + MUSIC_FADE.menuReturnDelay, 5);
    const g = ctx.gains[1] as FakeParam;
    expect((g.calls[1]?.[2] ?? 0) - (menu.started?.[0] ?? 0)).toBeCloseTo(MUSIC_FADE.menuReturnIn, 5);
  });

  it("'ending' hanya memudarkan musik game; layar menu tidak terpengaruh", async () => {
    const { p, ctx } = setup();
    p.cue('menu');
    await flush();
    p.cue('ending');
    expect(p.wanted).toBe('menu');
    p.cue('game');
    await flush();
    p.cue('ending');
    expect(p.wanted).toBe(null);
    expect((ctx.gains[1] as FakeParam).calls.at(-1)).toEqual(['ramp', 0, ctx.currentTime + MUSIC_FADE.endingOut]);
  });

  it('lagu yang sama diminta lagi → tidak ada source baru (satu source per lagu)', async () => {
    const { p, ctx } = setup();
    p.play('menu');
    p.play('menu');
    await flush();
    p.cue('menu');
    await flush();
    expect(ctx.sources.length).toBe(1);
  });

  it('perkiraan memori decode: durasi × sample rate × kanal × 4 byte; aset mono < 25 MB per lagu pada 48 kHz', () => {
    for (const m of [menuMeta, gameMeta]) {
      expect(m.channels).toBe(1);
      expect(decodedBytes(m, 48000)).toBeLessThan(25e6);
      expect(m.loopStart).toBeGreaterThan(0);
      expect(m.loopEnd).toBeLessThanOrEqual(m.duration);
      expect(m.loopEnd - m.loopStart).toBeGreaterThan(60);
    }
    expect(decodedBytes({ duration: 100, channels: 2 }, 48000)).toBe(100 * 48000 * 2 * 4);
  });
});
