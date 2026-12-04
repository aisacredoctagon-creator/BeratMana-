/*
 * Halaman tes suara (HANYA dev; sound-test.html di akar proyek, tidak ikut build produksi dan tidak ditautkan dari game).
 * Memakai AudioManager ASLI (bunyi, bus, limiter, throttle, batas suara sama persis dengan game). Volume/bisu yang
 * disetel di sini tersimpan di localStorage (`bm.audio-mix`), jadi ikut terpakai di game pada browser yang sama.
 */
import { AudioManager, SFX_NAMES } from '../services/audio';
import type { AudioBus, Sfx } from '../services/audio';
import { MUSIC_TRACKS, decodedBytes } from '../services/music';
import type { MusicCue, MusicTrack } from '../services/music';
import { h } from '../ui/dom';

/** Keterangan: kapan bunyi ini dipicu di game. */
const WHERE: Record<Sfx, string> = {
  click: 'tombol sekunder/netral (lama)',
  press: 'tombol utama (Mulai, Gabung, Main Lagi, …)',
  back: 'Keluar / Tutup Ruangan',
  select: 'pilih opsi, toggle, karakter',
  open: 'pop-up / panel terbuka',
  close: 'pop-up / panel tertutup',
  copied: 'Salin Link berhasil',
  download: 'unduh CSV',
  join: 'siswa masuk (layar guru)',
  leave: 'siswa keluar (layar guru)',
  count: 'hitung mundur 3-2-1',
  go: '"Mulai!"',
  thud: 'pilih sisi jawaban / judul jatuh (lama)',
  correct: 'jawaban benar (lama)',
  wrong: 'jawaban salah (lama)',
  combo: 'combo (lama, tingkat di bawah)',
  tick: 'waktu menipis (lama)',
  gameover: 'waktu habis (lama)',
  podium: 'podium hasil (layar guru)',
  denied: 'aksi ditolak',
};

const audio = new AudioManager();
audio.armGestureUnlock();

let comboLevel = 3;
const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' }, 'Klik tombol mana pun untuk membuka audio (aturan autoplay).');

const sfxButtons = SFX_NAMES.map((name) => {
  const b = h('button', { type: 'button' }, name, h('small', {}, WHERE[name]));
  b.addEventListener('click', () => {
    audio.play(name, comboLevel);
    status.textContent = `▶ ${name}${name === 'combo' ? ` (tingkat ${comboLevel})` : ''}`;
  });
  return b;
});

const levelButtons = [1, 2, 3, 4, 5].map((lv) => {
  const b = h('button', { type: 'button', 'aria-pressed': String(lv === comboLevel) }, `Combo ${lv}`);
  b.addEventListener('click', () => {
    comboLevel = lv;
    for (const x of levelButtons) x.setAttribute('aria-pressed', String(x === b));
    audio.play('combo', lv);
  });
  return b;
});

const slider = (bus: AudioBus, label: string): HTMLElement => {
  const out = h('output', {}, `${Math.round(audio.mix[bus] * 100)}`);
  const input = h('input', { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(audio.mix[bus] * 100)), 'aria-label': `Volume ${label}` });
  input.addEventListener('input', () => {
    audio.setVolume(bus, Number(input.value) / 100);
    out.textContent = input.value;
  });
  return h('label', { class: 'row' }, h('span', {}, label), input, out);
};

const toggle = (label: string, get: () => boolean, set: (on: boolean) => void): HTMLButtonElement => {
  const b = h('button', { type: 'button', 'aria-pressed': String(get()) }, label);
  b.addEventListener('click', () => {
    set(!get());
    b.setAttribute('aria-pressed', String(get()));
  });
  return b;
};

/* ---------- musik latar (berkas) ---------- */
const TRACKS: MusicTrack[] = ['menu', 'game'];
const LABEL: Record<MusicTrack, string> = { menu: 'bgm-menu', game: 'bgm-game' };
const btn = (label: string, note: string, fn: () => void): HTMLButtonElement => {
  const b = h('button', { type: 'button' }, label, h('small', {}, note));
  b.addEventListener('click', fn);
  return b;
};
const trackButtons = TRACKS.flatMap((t) => {
  const m = MUSIC_TRACKS[t].meta;
  return [
    btn(`▶ ${LABEL[t]}`, `${m.title} — ${m.artist} · ${m.bpm} BPM`, () => {
      audio.music.play(t, { fadeIn: 1.2, fadeOut: 0.8 });
      status.textContent = `▶ ${LABEL[t]} (fade-in 1,2 dtk)`;
    }),
    btn(`⟲ sambungan ${LABEL[t]}`, `lompat ke 3 dtk sebelum loopEnd (${m.loopEnd.toFixed(2)} dtk)`, () => {
      audio.player.restart(t, Math.max(0, m.loopEnd - 3));
      status.textContent = `⟲ ${LABEL[t]}: dengarkan sambungan loop dalam ±3 dtk (kembali ke ${m.loopStart.toFixed(2)} dtk)`;
    }),
  ];
});
const stopBtn = btn('■ Stop musik', 'fade-out 0,8 dtk', () => audio.music.stop(0.8));

/** Simulasi transisi memakai isyarat yang sama dengan game (MusicPlayer.cue). */
let simTimers: number[] = [];
const sim = (steps: Array<[number, () => void]>, text: string): void => {
  for (const t of simTimers) window.clearTimeout(t);
  simTimers = steps.map(([at, fn]) => window.setTimeout(fn, at));
  status.textContent = text;
};
const cue = (c: MusicCue) => (): void => audio.player.cue(c);
const simButtons = [
  btn('Menu → game', 'hitung mundur 3-2-1 → "Mulai!"', () =>
    sim(
      [
        [0, cue('menu')],
        [0, cue('countdown')],
        [0, () => audio.play('count')],
        [1000, () => audio.play('count')],
        [2000, () => audio.play('count')],
        [3000, () => audio.play('go')],
        [3000, cue('go')],
      ],
      'menu keluar 0,8 dtk saat hitung mundur; game masuk 1 dtk saat "Mulai!" (musik diredam ±5 dB oleh SFX)',
    ),
  ),
  btn('Game → hasil', 'detik terakhir → podium → menu', () =>
    sim(
      [
        [0, cue('game')],
        [0, cue('ending')],
        [1000, () => audio.play('podium')],
        [1000, cue('after-game')],
      ],
      'game keluar 1 dtk sebelum waktu habis; podium + fanfare; menu kembali 1,5 dtk kemudian (fade-in 1,5 dtk)',
    ),
  ),
  btn('Keluar di tengah game', 'guru tutup ruangan / siswa keluar', () => sim([[0, cue('after-game')]], 'game keluar 0,7 dtk; menu kembali setelah 1,5 dtk')),
  btn('Crossfade langsung', 'menu ↔ game, 1 dtk', () => {
    const next: MusicTrack = audio.player.playing === 'menu' ? 'game' : 'menu';
    audio.music.play(next, { fadeIn: 1, fadeOut: 1 });
    status.textContent = `crossfade 1 dtk → ${LABEL[next]}`;
  }),
];

/* perkiraan memori hasil decode + yang sedang ditahan */
const fmtMb = (b: number): string => `${(b / 1e6).toFixed(1)} MB`;
const memInfo = h('pre', { class: 'mem' });
const renderMem = (): void => {
  const rate = audio.sampleRate ?? 48000; // sample rate AudioContext (umumnya 48 kHz)
  const lines = TRACKS.map((t) => {
    const m = MUSIC_TRACKS[t].meta;
    return `${LABEL[t].padEnd(9)} ${m.channels} kanal × ${m.duration.toFixed(1)} dtk · loop ${m.loopStart.toFixed(3)}–${m.loopEnd.toFixed(3)} dtk (${m.loopBars} birama @ ${m.bpm} BPM)
          decode @44,1 kHz (dipakai) ${fmtMb(decodedBytes(m, m.sampleRate))} · bila di-resample ke ${rate / 1000} kHz ${fmtMb(decodedBytes(m, rate))}`;
  });
  const held = audio.player.memory();
  const heldTxt = TRACKS.filter((t) => held[t]).map((t) => `${LABEL[t]} ${fmtMb(held[t] ?? 0)}`);
  const pos = audio.player.position();
  lines.push(
    `ditahan sekarang: ${heldTxt.length ? heldTxt.join(' + ') : '—'} · berbunyi: ${audio.player.playing ?? '—'}${pos !== null ? ` @ ${pos.toFixed(2)} dtk` : ''}`,
  );
  memInfo.textContent = lines.join('\n');
};
renderMem();
window.setInterval(renderMem, 250);
const muteBtn = toggle('Bisu global', () => audio.mix.muted, (on) => audio.setMuted(on));
const sfxBusBtn = toggle('Bus SFX nyala', () => audio.prefs.sfx, (on) => audio.setSfx(on));
const musicBusBtn = toggle('Bus Musik nyala', () => audio.prefs.music, (on) => audio.setMusic(on));

/* uji beban: throttle dan batas suara */
const burstJoin = h('button', { type: 'button' }, '30 siswa masuk', h('small', {}, 'dalam 3 detik → hanya beberapa pop'));
burstJoin.addEventListener('click', () => {
  for (let i = 0; i < 30; i++) window.setTimeout(() => audio.play('join'), i * 100);
  status.textContent = '30× join dalam 3 detik (throttle 600 ms)';
});
const burstVoices = h('button', { type: 'button' }, '12 bunyi sekaligus', h('small', {}, 'maks 8 suara, tanpa clipping'));
burstVoices.addEventListener('click', () => {
  const list: Sfx[] = ['correct', 'copied', 'download', 'go', 'count', 'wrong', 'thud', 'tick', 'denied', 'join', 'gameover', 'podium'];
  for (const n of list) audio.play(n, 5);
  status.textContent = '12 SFX berbeda dalam satu waktu';
});
const sequence = h('button', { type: 'button' }, 'Alur guru', h('small', {}, 'hitung mundur → Mulai → podium'));
sequence.addEventListener('click', () => {
  const steps: Array<[number, Sfx]> = [
    [0, 'count'],
    [1000, 'count'],
    [2000, 'count'],
    [3000, 'go'],
    [4500, 'podium'],
  ];
  for (const [at, n] of steps) window.setTimeout(() => audio.play(n), at);
});

document.getElementById('app')?.append(
  h('h1', {}, 'Tes suara Berat Mana? (dev)'),
  h(
    'p',
    {},
    'SFX disintesis Web Audio (tanpa berkas); bunyi bertanda "lama" sudah ada sebelumnya dan tidak diubah. Musik latar = dua lagu RoccoW (loop gapless). Setel volume di bawah; nilainya tersimpan dan ikut dipakai game di browser ini.',
  ),
  status,
  h('section', {}, h('h2', {}, 'Efek suara'), h('div', { class: 'grid' }, ...sfxButtons)),
  h('section', {}, h('h2', {}, 'Tingkat combo'), h('div', { class: 'grid' }, ...levelButtons)),
  h('section', {}, h('h2', {}, 'Volume'), slider('master', 'Master'), slider('sfx', 'SFX'), slider('music', 'Musik')),
  h(
    'section',
    {},
    h('h2', {}, 'Musik latar'),
    h('div', { class: 'grid' }, ...trackButtons, stopBtn),
    h('h3', {}, 'Simulasi transisi (aturan yang sama dengan game)'),
    h('div', { class: 'grid' }, ...simButtons),
    h('h3', {}, 'Memori hasil decode'),
    memInfo,
  ),
  h('section', {}, h('h2', {}, 'Saklar'), h('div', { class: 'grid' }, muteBtn, sfxBusBtn, musicBusBtn)),
  h('section', {}, h('h2', {}, 'Uji beban'), h('div', { class: 'grid' }, burstJoin, burstVoices, sequence)),
);

document.addEventListener('visibilitychange', () => audio.setActive(!document.hidden));
