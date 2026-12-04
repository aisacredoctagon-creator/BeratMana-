/**
 * Pipeline musik latar (BGM): MP3 sumber di asset/ → aset loop siap pakai di src/assets/audio/.
 *
 *   npm run audio:build            (butuh ffmpeg di PATH, atau set FFMPEG=<path ke ffmpeg>)
 *
 * Langkah per lagu (semua deterministik, hasil di-commit; script ini tidak ikut bundle):
 *  1. Decode MP3 → PCM float 44,1 kHz (ffmpeg). MP3 hanya sumber, tidak pernah dipakai sebagai loop
 *     (encoder delay/padding MP3 membuat jeda saat looping).
 *  2. Analisis: durasi, silence awal/akhir (−55 dBFS), korelasi stereo, BPM (amplop onset → autokorelasi →
 *     pencarian halus dengan "folding" fase), ketukan pertama birama (downbeat).
 *  3. Titik loop di batas birama: loopStart = downbeat pertama setelah 1 birama pre-roll, loopEnd = loopStart +
 *     N birama penuh (sebelum bagian penutup yang melemah). Keduanya digeser bersama ke zero-crossing terdekat.
 *  4. Render loop mulus: birama terakhir sebelum loopEnd di-crossfade (equal-power) ke birama yang mendahului
 *     loopStart, sehingga sampel tepat sebelum loopEnd menyambung ke loopStart seperti musik aslinya. Setelah loopEnd
 *     ditambah ekor pendek (lanjutan dari loopStart) supaya artefak codec di ujung file berada di luar loop.
 *  5. Loudness dua pass (ffmpeg loudnorm, linear): −18 LUFS integrated, true peak ≤ −1 dBTP.
 *  6. Encode OGG Vorbis + M4A AAC (cadangan Safari lama), lalu decode ulang dan verifikasi numerik sambungan loop,
 *     loudness, true peak, ukuran, dan perkiraan memori hasil decode.
 *  7. Tulis metadata loop (detik) ke bgm-<id>.json di samping aset.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT, 'asset');
const OUT_DIR = path.join(ROOT, 'src', 'assets', 'audio');

/** Sumber (jangan diubah/dihapus). `channels`: 1 = downmix mono (hemat memori decode, lihat laporan). */
const TRACKS = [
  {
    id: 'menu',
    file: 'Why Did The Crow Cross The Road_ - RoccoW _ Chiptune [No Copyright Music].mp3',
    title: 'Why Did The Crow Cross The Road?',
    artist: 'RoccoW',
  },
  {
    id: 'game',
    file: "Party's Cancelled - RoccoW _ Chiptune [No Copyright Music].mp3",
    title: "Party's Cancelled",
    artist: 'RoccoW',
  },
];

const SR = 44100;
const TARGET_LUFS = -18;
const TARGET_TP = -1.5; // target loudnorm; batas akhir yang diverifikasi: ≤ −1 dBTP setelah encode lossy
const LIMIT_TP = -1;
const BITRATE = '96k';
const SILENCE_DB = -55;
/** Memori decode maksimum per lagu (byte, pada 48 kHz — sample rate AudioContext terburuk yang umum). */
const DECODE_BUDGET = 25e6;
const TAIL_SEC = 0.5;
/** Limiter puncak (sebelum loudnorm): batas sampel, attack/release ms. Batas sampel di bawah target TP memberi ruang
 *  untuk inter-sample peak dan overshoot codec lossy. */
const LIMITER_DB = -3.5;
const LIMITER_ATTACK = 5;
const LIMITER_RELEASE = 80;
const CROSSFADE_BARS = 1;
/** Panjang frase (birama): loopStart dan panjang loop mengikuti kelipatannya supaya sambungan jatuh di batas frase. */
const PHRASE_BARS = 4;

/* ---------------- ffmpeg ---------------- */
async function findFfmpeg() {
  for (const c of [process.env.FFMPEG, 'ffmpeg']) {
    if (!c) continue;
    const r = spawnSync(c, ['-version'], { encoding: 'utf8' });
    if (r.status === 0) return { bin: c, version: r.stdout.split('\n')[0] };
  }
  try {
    const m = await import('ffmpeg-static'); // devDependency opsional
    if (m.default) return { bin: m.default, version: 'ffmpeg-static' };
  } catch {
    /* tidak terpasang */
  }
  console.error('ffmpeg tidak ditemukan. Instal salah satu:\n  winget install ffmpeg   (Windows)\n  brew install ffmpeg     (macOS)\n  npm i -D ffmpeg-static\natau set FFMPEG=<path ke ffmpeg>.');
  process.exit(1);
}

let FF = 'ffmpeg';
function ff(args, opts = {}) {
  const r = spawnSync(FF, ['-hide_banner', '-nostdin', ...args], { maxBuffer: 1 << 30, ...opts });
  if (r.status !== 0) throw new Error(`ffmpeg gagal: ${args.join(' ')}\n${r.stderr?.toString().slice(-2000)}`);
  return r;
}

/** Decode berkas apa pun → Float32Array per channel (44,1 kHz). */
function decode(file, channels) {
  const r = ff(['-v', 'error', '-i', file, '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', String(channels), '-ar', String(SR), 'pipe:1']);
  const buf = r.stdout;
  const all = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  const n = all.length / channels;
  const out = Array.from({ length: channels }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) out[c][i] = all[i * channels + c];
  return out;
}

function writeWav(file, chans) {
  const n = chans[0].length;
  const ch = chans.length;
  const data = Buffer.alloc(n * ch * 4);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) data.writeFloatLE(chans[c][i], (i * ch + c) * 4);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20); // IEEE float
  h.writeUInt16LE(ch, 22);
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * ch * 4, 28);
  h.writeUInt16LE(ch * 4, 32);
  h.writeUInt16LE(32, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}

const lastJson = (text) => JSON.parse(text.slice(text.lastIndexOf('{'), text.lastIndexOf('}') + 1));

/** loudnorm pass 1 (ukur). */
function measureLoudnorm(file) {
  const r = ff(['-i', file, '-af', `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=20:print_format=json`, '-f', 'null', '-']);
  return lastJson(r.stderr.toString());
}

/** EBU R128 (integrated + true peak) dari berkas hasil akhir. */
function ebur128(file) {
  const r = ff(['-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const s = r.stderr.toString();
  const sum = s.slice(s.lastIndexOf('Summary:'));
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(sum)?.[1]), truePeak: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(sum.slice(sum.indexOf('True peak')))?.[1]) };
}

/* ---------------- analisis ---------------- */
const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const rms = (a, from, to) => {
  let s = 0;
  const f = Math.max(0, Math.floor(from));
  const t = Math.min(a.length, Math.floor(to));
  for (let i = f; i < t; i++) s += a[i] * a[i];
  return Math.sqrt(s / Math.max(1, t - f));
};

function trimPoints(mono) {
  const win = Math.round(SR * 0.01);
  const thr = 10 ** (SILENCE_DB / 20);
  let start = 0;
  let end = mono.length;
  for (let i = 0; i + win <= mono.length; i += win) {
    if (rms(mono, i, i + win) > thr) {
      start = i;
      break;
    }
  }
  for (let i = mono.length - win; i >= 0; i -= win) {
    if (rms(mono, i, i + win) > thr) {
      end = i + win;
      break;
    }
  }
  return { start, end };
}

function stereoInfo(L, R) {
  let sm = 0;
  let ss = 0;
  let lr = 0;
  let ll = 0;
  let rr = 0;
  for (let i = 0; i < L.length; i++) {
    const m = (L[i] + R[i]) / 2;
    const s = (L[i] - R[i]) / 2;
    sm += m * m;
    ss += s * s;
    lr += L[i] * R[i];
    ll += L[i] * L[i];
    rr += R[i] * R[i];
  }
  return { corr: lr / Math.sqrt(ll * rr), sideDb: 10 * Math.log10(ss / sm) };
}

/** Amplop onset (≈172 fps): log-energi pita penuh + pita tinggi (selisih orde-1) + pita rendah, half-wave rectified. */
function onsetEnvelopes(mono) {
  const hop = 256;
  const n = Math.floor(mono.length / hop);
  const full = new Float32Array(n);
  const high = new Float32Array(n);
  const low = new Float32Array(n);
  let lp = 0;
  const a = Math.exp((-2 * Math.PI * 150) / SR);
  for (let f = 0; f < n; f++) {
    let ef = 0;
    let eh = 0;
    let el = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) {
      const x = mono[i];
      const d = x - (i > 0 ? mono[i - 1] : 0);
      lp = (1 - a) * x + a * lp;
      ef += x * x;
      eh += d * d;
      el += lp * lp;
    }
    full[f] = Math.log(1e-9 + ef);
    high[f] = Math.log(1e-9 + eh);
    low[f] = Math.log(1e-9 + el);
  }
  const diff = (e) => {
    const o = new Float32Array(e.length);
    for (let i = 1; i < e.length; i++) o[i] = Math.max(0, e[i] - e[i - 1]);
    return o;
  };
  const df = diff(full);
  const dh = diff(high);
  const all = new Float32Array(n);
  for (let i = 0; i < n; i++) all[i] = df[i] + dh[i];
  return { fps: SR / hop, all, low: diff(low) };
}

/** Skor tempo: amplop dilipat modulo periode ketukan; puncak tajam = tempo dan fase tepat. */
function foldScore(env, fps, bpm, bins = 48) {
  const period = (60 / bpm) * fps;
  const h = new Float64Array(bins);
  for (let i = 0; i < env.length; i++) h[Math.floor(((i % period) / period) * bins) % bins] += env[i];
  let best = 0;
  let at = 0;
  let sum = 0;
  for (let b = 0; b < bins; b++) {
    sum += h[b];
    if (h[b] > best) {
      best = h[b];
      at = b;
    }
  }
  return { score: best / (sum / bins), phase: ((at + 0.5) / bins) * period / fps };
}

function detectTempo(env, fps) {
  // autokorelasi kasar 70–190 BPM
  const mean = env.reduce((s, v) => s + v, 0) / env.length;
  const z = env.map((v) => v - mean);
  const cands = [];
  for (let bpm = 70; bpm <= 190; bpm += 0.5) {
    const lag = (60 / bpm) * fps;
    const l0 = Math.floor(lag);
    const fr = lag - l0;
    let s = 0;
    for (let i = 0; i + l0 + 1 < z.length; i++) s += z[i] * (z[i + l0] * (1 - fr) + z[i + l0 + 1] * fr);
    cands.push({ bpm, ac: s });
  }
  cands.sort((p, q) => q.ac - p.ac);
  // pencarian halus di sekitar 5 kandidat teratas (beserta kelipatan ½ dan 2×)
  const seeds = new Set();
  for (const c of cands.slice(0, 5)) for (const k of [0.5, 1, 2]) if (c.bpm * k >= 70 && c.bpm * k <= 190) seeds.add(c.bpm * k);
  let best = { bpm: 0, score: 0, phase: 0 };
  const table = [];
  for (const s of seeds) {
    let local = { bpm: 0, score: 0, phase: 0 };
    for (let b = s - 1.5; b <= s + 1.5; b += 0.01) {
      const r = foldScore(env, fps, b);
      if (r.score > local.score) local = { bpm: b, ...r };
    }
    table.push(local);
    if (local.score > best.score) best = local;
  }
  // tempo DAW biasanya bulat: pakai angka bulat bila skornya ≥ 98% skor terbaik
  const round = Math.round(best.bpm);
  const r = foldScore(env, fps, round);
  if (r.score >= best.score * 0.98) best = { bpm: round, ...r };
  return { ...best, table: table.sort((p, q) => q.score - p.score).slice(0, 4) };
}

/** Downbeat: dari 4 kemungkinan ketukan pertama birama, pilih yang onset pita rendah (bass/kick)-nya terkuat. */
function detectDownbeat(low, fps, bpm, beatPhase, from, to) {
  const beat = 60 / bpm;
  const scores = [0, 0, 0, 0];
  const at = (t) => {
    const i = Math.round(t * fps);
    let m = 0;
    for (let k = i - 2; k <= i + 2; k++) m = Math.max(m, low[k] ?? 0);
    return m;
  };
  for (let k = 0, t = beatPhase; t < to; k++, t = beatPhase + k * beat) if (t >= from) scores[k % 4] += at(t);
  const j = scores.indexOf(Math.max(...scores));
  return { barPhase: beatPhase + j * beat, scores };
}

function nearestRisingZero(mono, i, radius) {
  for (let d = 0; d <= radius; d++) {
    for (const k of [i + d, i - d]) if (k > 0 && mono[k - 1] <= 0 && mono[k] > 0) return k;
  }
  return i;
}

/* ---------------- verifikasi sambungan ---------------- */
function seamReport(chans, ls, le) {
  const n = Math.round(SR * 0.02);
  const w = Math.round(SR * 0.05);
  let worst = null;
  for (const x of chans) {
    const song = rms(x, 0, x.length);
    // 1) bentuk gelombang 20 ms sebelum loopEnd vs 20 ms yang secara alami mendahului loopStart (dB relatif RMS lagu)
    let e = 0;
    for (let k = 1; k <= n; k++) e += (x[le - k] - x[ls - k]) ** 2;
    const contErrDb = db(Math.sqrt(e / n)) - db(song);
    // 2) loncatan sampel di sambungan vs langkah alami di titik yang sama dan persentil-99 seluruh lagu
    const step = Math.abs(x[ls] - x[le - 1]);
    const naturalStep = Math.abs(x[ls] - x[ls - 1]);
    const steps = [];
    for (let i = 1; i < x.length; i += 7) steps.push(Math.abs(x[i] - x[i - 1]));
    steps.sort((a, b) => a - b);
    const p99 = steps[Math.floor(steps.length * 0.99)];
    // 3) RMS 50 ms sebelum sambungan vs 50 ms yang secara alami mendahului loopStart (dBFS, lantai −90)
    const fl = (v) => Math.max(-90, db(v));
    const before = fl(rms(x, le - w, le));
    const natural = fl(rms(x, ls - w, ls));
    const r = { contErrDb, step, naturalStep, p99, before, natural };
    if (!worst || r.contErrDb > worst.contErrDb) worst = r;
  }
  return worst;
}

/** Keselarasan ritme birama crossfade (sebelum loopEnd vs sebelum loopStart): lag (ms) korelasi amplop terbaik. */
function rhythmLag(x, ls, le, len, hop = 64, range = 20) {
  const envOf = (from) => {
    const e = [];
    for (let i = from; i + hop <= from + len; i += hop) e.push(rms(x, i, i + hop));
    return e;
  };
  const a = envOf(le - len);
  const b = envOf(ls - len);
  let best = -Infinity;
  let at = 0;
  for (let lag = -range; lag <= range; lag++) {
    let s = 0;
    for (let i = range; i < a.length - range; i++) s += a[i] * b[i + lag];
    if (s > best) {
      best = s;
      at = lag;
    }
  }
  return at * hop; // sampel
}

/** Selisih waktu (sampel) berkas hasil encode terhadap render, via korelasi silang (cek priming codec). */
function alignOffset(ref, test) {
  const from = Math.floor(ref.length / 2);
  const len = 8192;
  let best = 0;
  let at = 0;
  for (let lag = -3000; lag <= 3000; lag++) {
    let s = 0;
    let e = 0;
    for (let i = 0; i < len; i++) {
      const v = test[from + i + lag] ?? 0;
      s += ref[from + i] * v;
      e += v * v;
    }
    s /= Math.sqrt(e) || 1; // korelasi ternormalisasi (energi jendela uji berubah menurut lag)
    if (s > best) {
      best = s;
      at = lag;
    }
  }
  return at;
}

const fmtT = (sec) => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(3).padStart(6, '0')}`;
const kb = (b) => `${(b / 1024).toFixed(0)} KB`;
const mb = (b) => `${(b / 1e6).toFixed(1)} MB`;

/* ---------------- utama ---------------- */
async function main() {
  const found = await findFfmpeg();
  FF = found.bin;
  console.log(`ffmpeg: ${found.version}`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-audio-'));
  const summary = [];

  for (const t of TRACKS) {
    const src = path.join(SRC_DIR, t.file);
    if (!fs.existsSync(src)) throw new Error(`Sumber tidak ada: ${src}`);
    console.log(`\n=== bgm-${t.id}: ${t.title} — ${t.artist}`);
    const [L, R] = decode(src, 2);
    const mono = new Float32Array(L.length);
    for (let i = 0; i < L.length; i++) mono[i] = (L[i] + R[i]) / 2;
    const dur = L.length / SR;
    const { start, end } = trimPoints(mono);
    const st = stereoInfo(L.subarray(start, end), R.subarray(start, end));
    console.log(`durasi ${fmtT(dur)} · silence awal ${(start / SR).toFixed(3)} dtk, akhir ${((L.length - end) / SR).toFixed(3)} dtk`);
    console.log(`stereo: korelasi L/R ${st.corr.toFixed(3)}, energi side ${st.sideDb.toFixed(1)} dB terhadap mid`);

    const env = onsetEnvelopes(mono);
    const tempo = detectTempo(env.all, env.fps);
    console.log(`BPM ${tempo.bpm.toFixed(2)} (skor lipat ${tempo.score.toFixed(2)}; kandidat lain: ${tempo.table.map((c) => `${c.bpm.toFixed(2)}→${c.score.toFixed(2)}`).join(', ')})`);
    const beat = 60 / tempo.bpm;
    const bar = beat * 4;
    const down = detectDownbeat(env.low, env.fps, tempo.bpm, tempo.phase, start / SR, end / SR);
    console.log(`downbeat pertama ${down.barPhase.toFixed(3)} dtk (skor ketukan 1–4: ${down.scores.map((s) => s.toFixed(1)).join(' / ')})`);

    // kanal keluaran: mono bila memori decode stereo lagu penuh melewati anggaran
    const xfade = Math.round(bar * CROSSFADE_BARS * SR);
    // loopStart = awal frase (kelipatan PHRASE_BARS birama dari downbeat pertama) yang punya pre-roll ≥ 1 birama
    let k0 = PHRASE_BARS;
    while (down.barPhase + k0 * bar < start / SR + bar * CROSSFADE_BARS) k0 += PHRASE_BARS;
    let ls = Math.round((down.barPhase + k0 * bar) * SR);
    // RMS per birama sesudah loopStart → buang bagian penutup yang melemah (< median − 4 dB), lalu bulatkan ke frase
    const bars = [];
    for (let b = 0; ; b++) {
      const a = ls + Math.round(b * bar * SR);
      const z = ls + Math.round((b + 1) * bar * SR);
      if (z > end) break;
      bars.push(db(rms(mono, a, z)));
    }
    const med = [...bars].sort((a, b) => a - b)[Math.floor(bars.length / 2)];
    let nBars = bars.length;
    while (nBars > 1 && bars[nBars - 1] < med - 4) nBars--;
    nBars -= nBars % PHRASE_BARS;
    console.log(`birama penuh setelah loopStart: ${bars.length}; RMS 6 birama terakhir: ${bars.slice(-6).map((v) => v.toFixed(1)).join(' ')} dBFS (median ${med.toFixed(1)}) → loop ${nBars} birama`);
    const shift = nearestRisingZero(mono, ls, Math.round(SR * 0.002)) - ls;
    ls += shift;
    // panjang loop = N birama menurut BPM terdeteksi, lalu dihaluskan (±15 ms) supaya ritme birama sebelum loopEnd
    // berimpit dengan birama sebelum loopStart (mengoreksi sisa galat tempo; penting untuk BPM tidak bulat)
    let le = ls + Math.round(nBars * bar * SR);
    const lagBefore = rhythmLag(mono, ls, le, xfade, 32, 20);
    le -= rhythmLag(mono, ls, le, xfade, 8, 80);
    const L0 = le - ls;
    const lagAfter = rhythmLag(mono, ls, le, xfade, 8, 80);
    const fullBytes48 = ((le + TAIL_SEC * SR - start) / SR) * 48000 * 2 * 4;
    const channels = fullBytes48 > DECODE_BUDGET ? 1 : 2;
    console.log(`zero-crossing: geser ${shift} sampel · memori decode stereo ${mb(fullBytes48)} @48 kHz → ${channels === 1 ? 'downmix MONO' : 'tetap stereo'}`);

    // render: [start, le) + ekor; crossfade equal-power di birama terakhir sebelum le
    const srcCh = channels === 1 ? [mono] : [L, R];
    const len = le - start + Math.round(TAIL_SEC * SR);
    const out = srcCh.map(() => new Float32Array(len));
    const fadeIn = Math.round(SR * 0.005);
    for (let c = 0; c < srcCh.length; c++) {
      const s = srcCh[c];
      const o = out[c];
      for (let i = 0; i < len; i++) {
        const g = i + start; // indeks pada sumber
        let v;
        if (g < le - xfade) v = s[g];
        else if (g < le) {
          const p = (g - (le - xfade)) / xfade;
          v = s[g] * Math.cos((p * Math.PI) / 2) + s[g - L0] * Math.sin((p * Math.PI) / 2);
        } else v = s[g - L0]; // lanjutan setelah loopStart (di luar loop)
        o[i] = i < fadeIn ? v * (i / fadeIn) : v;
      }
    }
    // indeks relatif berkas keluaran
    const LS = ls - start;
    const LE = le - start;
    const naive = seamReport(srcCh, ls, le);
    const rendered = seamReport(out, LS, LE);

    // loudness: lagu sumber dimaster pelan dengan puncak tajam (PLR > 17 dB), jadi −18 LUFS dan TP ≤ −1 dBTP tidak bisa
    // dicapai dengan gain linear saja. Urutan: ukur → gain ke target + limiter puncak transparan (alimiter, latensi
    // dikompensasi, tanpa auto-level) → loudnorm dua pass mode LINEAR (gain statis: tidak ada perubahan level di sambungan
    // loop; mode dynamic loudnorm menggeser sinyal dan gainnya berubah-ubah, jadi ditolak).
    const rawWav = path.join(tmp, `${t.id}-raw.wav`);
    const limWav = path.join(tmp, `${t.id}-lim.wav`);
    const normWav = path.join(tmp, `${t.id}-norm.wav`);
    writeWav(rawWav, out);
    const m0 = measureLoudnorm(rawWav);
    // gain awal dinaikkan bertahap sampai hasil limiter ≥ target − 0,2 LU (loudnorm linear lalu hanya menurunkan sedikit)
    let pre = TARGET_LUFS - Number(m0.input_i);
    let lim;
    for (let iter = 0; iter < 5; iter++) {
      ff(['-y', '-i', rawWav, '-af', `volume=${pre.toFixed(2)}dB,alimiter=limit=${(10 ** (LIMITER_DB / 20)).toFixed(4)}:attack=${LIMITER_ATTACK}:release=${LIMITER_RELEASE}:level=0:latency=1:asc=0`, '-ar', String(SR), '-c:a', 'pcm_f32le', limWav]);
      const mi = Number(measureLoudnorm(limWav).input_i);
      if (mi >= TARGET_LUFS - 0.2) break;
      pre += TARGET_LUFS - mi + 0.1;
    }
    lim = decode(limWav, channels);
    const limOff = alignOffset(out[0], lim[0]);
    if (limOff !== 0) throw new Error(`limiter menggeser sinyal ${limOff} sampel`);
    // statistik reduksi gain limiter (per 10 ms): seberapa sering dan seberapa dalam puncak ditekan
    {
      const g = 10 ** (pre / 20);
      const win = Math.round(SR * 0.01);
      let n = 0;
      let over1 = 0;
      let over3 = 0;
      let maxGr = 0;
      for (let i = 0; i + win <= lim[0].length; i += win) {
        let pa = 0;
        let pb = 0;
        for (let c = 0; c < channels; c++)
          for (let k = i; k < i + win; k++) {
            pa = Math.max(pa, Math.abs(out[c][k] * g));
            pb = Math.max(pb, Math.abs(lim[c][k]));
          }
        if (pa < 1e-4) continue;
        const gr = db(pa) - db(pb);
        n++;
        if (gr > 1) over1++;
        if (gr > 3) over3++;
        maxGr = Math.max(maxGr, gr);
      }
      console.log(`limiter: gain awal ${pre.toFixed(2)} dB, batas ${LIMITER_DB} dBFS · reduksi > 1 dB di ${((over1 / n) * 100).toFixed(1)}% waktu, > 3 dB di ${((over3 / n) * 100).toFixed(1)}%, maks ${maxGr.toFixed(1)} dB`);
    }
    const m1 = measureLoudnorm(limWav);
    const p2 = ff([
      '-y',
      '-i',
      limWav,
      '-af',
      `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=20:measured_I=${m1.input_i}:measured_TP=${m1.input_tp}:measured_LRA=${m1.input_lra}:measured_thresh=${m1.input_thresh}:offset=${m1.target_offset}:linear=true:print_format=json`,
      '-ar',
      String(SR),
      '-c:a',
      'pcm_f32le',
      normWav,
    ]);
    const m2 = lastJson(p2.stderr.toString());
    console.log(`loudnorm: pass1 ${m1.input_i} LUFS / TP ${m1.input_tp} dBTP → pass2 ${m2.output_i} LUFS / TP ${m2.output_tp} (${m2.normalization_type})`);
    const norm = decode(normWav, channels);
    const normOff = alignOffset(out[0], norm[0]);
    if (m2.normalization_type !== 'linear') throw new Error(`loudnorm tidak linear (${m2.normalization_type})`);
    if (normOff !== 0) throw new Error(`loudnorm menggeser sinyal ${normOff} sampel`);

    // encode
    const base = path.join(OUT_DIR, `bgm-${t.id}`);
    ff(['-y', '-i', normWav, '-map_metadata', '-1', '-c:a', 'libvorbis', '-b:a', BITRATE, '-ar', String(SR), `${base}.ogg`]);
    ff(['-y', '-i', normWav, '-map_metadata', '-1', '-c:a', 'aac', '-b:a', BITRATE, '-ar', String(SR), '-movflags', '+faststart', `${base}.m4a`]);

    // verifikasi hasil encode
    const enc = {};
    for (const ext of ['ogg', 'm4a']) {
      const f = `${base}.${ext}`;
      const dec = decode(f, channels);
      const off = alignOffset(norm[0], dec[0]);
      const seam = seamReport(dec, LS + off, LE + off);
      // pembanding: galat codec biasa (hasil decode vs PCM sebelum encode) pada 20 ms yang sama sebelum loopStart
      const nw = Math.round(SR * 0.02);
      let ce = 0;
      for (let k = 1; k <= nw; k++) ce += (dec[0][LS + off - k] - norm[0][LS - k]) ** 2;
      const codecErrDb = db(Math.sqrt(ce / nw)) - db(rms(norm[0], 0, norm[0].length));
      const loud = ebur128(f);
      enc[ext] = { bytes: fs.statSync(f).size, off, seam, loud, codecErrDb, len: dec[0].length };
    }

    const meta = {
      id: t.id,
      title: t.title,
      artist: t.artist,
      sampleRate: SR,
      channels,
      duration: +(len / SR).toFixed(6),
      loopStart: +(LS / SR).toFixed(6),
      loopEnd: +(LE / SR).toFixed(6),
      bpm: +tempo.bpm.toFixed(2),
      beatsPerBar: 4,
      loopBars: nBars,
      crossfadeBars: CROSSFADE_BARS,
      lufs: enc.ogg.loud.lufs,
      truePeak: Math.max(enc.ogg.loud.truePeak, enc.m4a.loud.truePeak),
    };
    fs.writeFileSync(`${base}.json`, `${JSON.stringify(meta, null, 2)}\n`);

    const mem = (rate) => len * (rate / SR) * channels * 4;
    const show = (name, s) =>
      `${name.padEnd(16)} kontinuitas ${s.contErrDb.toFixed(1).padStart(6)} dB · loncatan ${s.step.toFixed(4)} (alami ${s.naturalStep.toFixed(4)}, p99 lagu ${s.p99.toFixed(4)}) · RMS 50 ms sebelum sambungan ${s.before.toFixed(1)} dBFS (alami ${s.natural.toFixed(1)})`;
    console.log(`loop ${fmtT(meta.loopStart)} → ${fmtT(meta.loopEnd)} (birama ${k0}–${k0 + nBars} dari downbeat pertama; ${nBars} birama × ${bar.toFixed(4)} dtk = ${(L0 / SR).toFixed(3)} dtk), crossfade ${CROSSFADE_BARS} birama, keselarasan ritme birama crossfade ${((lagBefore * 1000) / SR).toFixed(1)} ms → ${((lagAfter * 1000) / SR).toFixed(1)} ms (panjang loop dikoreksi ${(((L0 - nBars * bar * SR) * 1000) / SR).toFixed(1)} ms)`);
    console.log('sambungan loop (kontinuitas = selisih 20 ms sebelum loopEnd vs 20 ms alami sebelum loopStart, dB relatif RMS lagu; makin negatif makin mulus):');
    console.log(`  ${show('tanpa crossfade', naive)}`);
    console.log(`  ${show('render (PCM)', rendered)}`);
    for (const ext of ['ogg', 'm4a']) console.log(`  ${show(`${ext} (decode)`, enc[ext].seam)} · galat codec biasa ${enc[ext].codecErrDb.toFixed(1)} dB · offset codec ${enc[ext].off} sampel`);
    console.log(`berkas: ogg ${kb(enc.ogg.bytes)} · m4a ${kb(enc.m4a.bytes)} · loudness ogg ${enc.ogg.loud.lufs} LUFS / TP ${enc.ogg.loud.truePeak} dBTP, m4a ${enc.m4a.loud.lufs} LUFS / TP ${enc.m4a.loud.truePeak} dBTP`);
    console.log(`memori decode: ${mb(mem(44100))} @44,1 kHz · ${mb(mem(48000))} @48 kHz (${channels} kanal × ${meta.duration.toFixed(1)} dtk × 4 byte)`);
    for (const ext of ['ogg', 'm4a']) {
      if (enc[ext].bytes > 1.5e6) console.warn(`PERINGATAN: ${ext} > 1,5 MB`);
      if (enc[ext].loud.truePeak > LIMIT_TP) console.warn(`PERINGATAN: true peak ${ext} ${enc[ext].loud.truePeak} > ${LIMIT_TP} dBTP`);
      if (enc[ext].off !== 0) console.warn(`PERINGATAN: ${ext} bergeser ${enc[ext].off} sampel setelah decode ffmpeg`);
    }
    summary.push({ ...meta, ogg: enc.ogg.bytes, m4a: enc.m4a.bytes, mem48: mem(48000) });
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  const total = summary.reduce((s, m) => s + m.mem48, 0);
  console.log(`\nSelesai. Memori decode bila kedua lagu termuat bersamaan (hanya sesaat saat crossfade): ${mb(total)} @48 kHz.`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
