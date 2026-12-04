import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* Web Audio palsu secukupnya: mencatat oscillator, gain, dan kompresor yang dibuat. */
class FakeParam {
  value = 0;
  calls: Array<[string, number]> = [];
  setValueAtTime(v: number): void {
    this.value = v;
    this.calls.push(['set', v]);
  }
  setTargetAtTime(v: number): void {
    this.value = v;
    this.calls.push(['target', v]);
  }
  linearRampToValueAtTime(v: number): void {
    this.value = v;
    this.calls.push(['ramp', v]);
  }
  exponentialRampToValueAtTime(): void {}
  cancelScheduledValues(): void {}
}
class FakeNode {
  connected: unknown[] = [];
  connect(n: unknown): unknown {
    this.connected.push(n);
    return n;
  }
  disconnect(): void {}
}
const made = { osc: 0, comp: 0, gains: [] as FakeParam[] };
class FakeCtx {
  state = 'running';
  currentTime = 0;
  sampleRate = 22050;
  destination = new FakeNode();
  createGain() {
    const gain = new FakeParam();
    made.gains.push(gain);
    return Object.assign(new FakeNode(), { gain });
  }
  createOscillator() {
    made.osc++;
    return Object.assign(new FakeNode(), { type: '', frequency: new FakeParam(), start: vi.fn(), stop: vi.fn(), onended: null });
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), { type: '', frequency: new FakeParam(), Q: new FakeParam() });
  }
  createDynamicsCompressor() {
    made.comp++;
    const p = () => new FakeParam();
    return Object.assign(new FakeNode(), { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() });
  }
  createBuffer() {
    return { getChannelData: () => new Float32Array(8) };
  }
  createBufferSource() {
    return Object.assign(new FakeNode(), { buffer: null, start: vi.fn(), stop: vi.fn(), onended: null });
  }
  addEventListener(): void {}
  resume() {
    return Promise.resolve();
  }
  suspend() {
    return Promise.resolve();
  }
}

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { data, api: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } };
}

async function setup(initial: Record<string, string> = {}) {
  vi.resetModules();
  const st = fakeStorage(initial);
  vi.stubGlobal('window', { localStorage: st.api, AudioContext: FakeCtx, setInterval: () => 1, clearInterval: () => undefined });
  const audio = await import('./audio');
  const storage = await import('./storage');
  const a = new audio.AudioManager();
  a.prefs = { music: false, sfx: true };
  a.unlock();
  return { a, st, storage, audio };
}

describe('mesin audio: master, limiter, gerbang, throttle, batas suara, bisu', () => {
  beforeEach(() => {
    made.osc = 0;
    made.comp = 0;
    made.gains = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it('rantai master memakai DynamicsCompressor (limiter) bila tersedia', async () => {
    await setup();
    expect(made.comp).toBe(1);
  });

  it('rentetan siswa masuk (30× sekaligus) → satu bunyi "join" saja', async () => {
    const { a } = await setup();
    for (let i = 0; i < 30; i++) a.play('join');
    expect(made.osc).toBe(1);
  });

  it('satu gestur = satu bunyi antarmuka: "open" lalu "click" di gestur yang sama → hanya "open"', async () => {
    const { a } = await setup();
    a.play('open');
    const afterOpen = made.osc;
    expect(afterOpen).toBeGreaterThan(0);
    a.play('click');
    expect(made.osc).toBe(afterOpen);
  });

  it('claimUi (tombol data-sfx="none") menahan klik umum, tapi bunyi hasil (copied) tetap berbunyi', async () => {
    const { a } = await setup();
    a.claimUi();
    a.play('click');
    expect(made.osc).toBe(0);
    a.play('copied');
    expect(made.osc).toBeGreaterThan(0);
  });

  it('paling banyak 8 SFX berbunyi bersamaan', async () => {
    const { a } = await setup();
    const spy = vi.spyOn(a as unknown as { render: () => void }, 'render');
    const names = ['correct', 'copied', 'download', 'go', 'count', 'wrong', 'thud', 'tick', 'denied', 'join', 'gameover', 'podium'] as const;
    for (const n of names) a.play(n);
    expect(spy).toHaveBeenCalledTimes(8);
  });

  it('bisu global: master fade-out lalu context ditangguhkan; nyala lagi: resume lalu fade-in; tersimpan di bm.audio-mix', async () => {
    const suspend = vi.spyOn(FakeCtx.prototype, 'suspend');
    const resume = vi.spyOn(FakeCtx.prototype, 'resume');
    const { a, st } = await setup();
    a.setMuted(true);
    a.play('copied');
    expect(made.osc).toBe(0);
    const master = made.gains[3] as FakeParam; // urutan: musik, sfx, duck, master
    expect(master.value).toBe(0); // ramp ke 0 (bukan potongan mendadak)
    expect(master.calls.at(-1)?.[0]).toBe('ramp');
    expect(JSON.parse(st.data.get('bm.audio-mix') ?? '{}').muted).toBe(true);
    expect(a.prefs).toEqual({ music: false, sfx: true });
    await new Promise((r) => setTimeout(r, 300));
    expect(suspend).toHaveBeenCalledTimes(1);
    a.setMuted(false);
    expect(resume).toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 0));
    expect(master.value).toBe(1);
    expect(master.calls.at(-1)?.[0]).toBe('ramp');
    suspend.mockRestore();
    resume.mockRestore();
  });

  it('volume per bus dibatasi 0–1 dan menskalakan bus SFX', async () => {
    const { a } = await setup();
    a.setVolume('sfx', 0.5);
    expect(made.gains[1]?.value).toBeCloseTo(0.45, 5); // 0,9 × 0,5
    a.setVolume('sfx', 7);
    expect(a.mix.sfx).toBe(1);
  });

  it('bm.audio-mix rusak/sebagian → default per kolom; tidak pernah bisu tanpa pilihan eksplisit', async () => {
    for (const raw of ['bukan json', '{}', '{"muted":"ya","sfx":2,"music":-1}', 'null']) {
      const { storage } = await setup({ 'bm.audio-mix': raw });
      const m = storage.loadAudioMix();
      expect(m.muted).toBe(false);
      expect(m.master).toBe(1);
      expect(m.sfx).toBeLessThanOrEqual(1);
      expect(m.music).toBeGreaterThanOrEqual(0);
    }
  });

  it('semua SFX bisa dimainkan tanpa error (termasuk yang baru)', async () => {
    const { a, audio } = await setup();
    for (const n of audio.SFX_NAMES) {
      expect(() => (a as unknown as { render: (n: string, t: number, l: number) => void }).render(n, 0, 3)).not.toThrow();
    }
    expect(made.osc).toBeGreaterThan(audio.SFX_NAMES.length);
  });
});
