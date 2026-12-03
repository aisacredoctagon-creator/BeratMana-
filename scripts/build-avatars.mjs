// Membangun sprite avatar dari SVG mentah Fluent Emoji Flat (Microsoft, MIT).
//
//   node scripts/build-avatars.mjs --extract   salin SVG mentah dari paket npm
//                                              @iconify-json/fluent-emoji-flat ke assets/avatar/src/
//   node scripts/build-avatars.mjs             bangun src/assets/avatar/avatars.sprite.svg + avatars.meta.json
//   node scripts/build-avatars.mjs --seed-config [--force]
//                                              tulis src/config/avatar-config.json dari tata letak OTOMATIS di bawah
//                                              (titik awal; --force menimpa berkas yang sudah disetel tangan!)
//
// Hanya sprite + meta (ukuran symbol) yang dimuat game. Posisi aksesori dan penyesuaian hewan TIDAK lagi dihitung
// saat build: sumbernya src/config/avatar-config.json (disetel dengan alat kalibrasi calibrate.html, lihat README).
// ACCESSORIES / OVERRIDES / FIT_* di bawah hanya dipakai --seed-config.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(ROOT, 'package.json'));
const SRC_DIR = join(ROOT, 'assets/avatar/src');
const OUT_DIR = join(ROOT, 'src/assets/avatar');
export const CONFIG_FILE = join(ROOT, 'src/config/avatar-config.json');
const SIZE = 512; // piksel rasterisasi (kanvas Fluent 32 x 32 satuan)
const RAW_UNITS = 32;
const ALPHA = 40; // ambang "buram"

/** id → nama ikon Fluent. Urutan = urutan di UI. */
export const ANIMALS = [
  ['cat', 'cat-face'],
  ['dog', 'dog-face'],
  ['bear', 'bear'],
  ['panda', 'panda'],
  ['tiger', 'tiger-face'],
  ['monkey', 'monkey-face'],
  ['pig', 'pig-face'],
  ['koala', 'koala'],
];

/**
 * Aturan penempatan per aksesori (semua relatif terhadap kepala hewan):
 *  ratio   lebar aksesori = ratio × headWidth
 *  offsetX pergeseran pusat x = offsetX × headWidth
 *  overlap garis dasar aksesori masuk (overlap × tinggi aksesori) di bawah puncak tengkorak
 *  anchor  letak garis dasar di dalam kotak aksesori (0 = atas, 1 = bawah)
 *  rotate  derajat (searah jarum jam)
 */
export const ACCESSORIES = [
  ['graduation-cap', 'graduation-cap', { ratio: 0.95, overlap: 0.12, offsetX: 0, rotate: 0, anchor: 0.75 }],
  ['crown', 'crown', { ratio: 0.62, overlap: 0.1, offsetX: 0, rotate: 0, anchor: 1 }],
  ['top-hat', 'top-hat', { ratio: 0.66, overlap: 0.1, offsetX: 0, rotate: 0, anchor: 1 }],
  ['billed-cap', 'billed-cap', { ratio: 0.85, overlap: 0.1, offsetX: 0, rotate: 0, anchor: 1 }],
  ['womans-hat', 'womans-hat', { ratio: 1.0, overlap: 0.12, offsetX: 0, rotate: 0, anchor: 0.88 }],
  ['ribbon', 'ribbon', { ratio: 0.42, overlap: 0.35, offsetX: 0.24, rotate: 18, anchor: 1 }],
  ['flower', 'cherry-blossom', { ratio: 0.38, overlap: 0.4, offsetX: 0.26, rotate: 15, anchor: 1 }],
];

/**
 * Offset aksesori per kombinasi hewan × aksesori (relatif terhadap hewan, BUKAN lingkaran):
 * `${hewan}/${aksesori}` → {dx, dy, scale, rotate} (dx/dy dalam × headWidth). Kosong = tata letak otomatis.
 */
export const OVERRIDES = {};

/**
 * Penyesuaian hewan per aksesori (geser Y dalam % ukuran avatar, skala), diterapkan ke hewan + aksesori sekaligus.
 * Bawaan dihitung otomatis (FIT_RADIUS); isi di sini untuk menimpa, mis. { 'top-hat': { y: 12, scale: 0.8 } }.
 * "Tanpa aksesori" selalu { y: 0, scale: 1 }: hewan tepat di tengah.
 */
export const FIT_OVERRIDES = {};

export const CANVAS = 100;
export const ANIMAL_WIDTH = 64;
/** Hewan tanpa aksesori: kotak ketatnya tepat di tengah kanvas. */
export const ANIMAL_CENTER_Y = CANVAS / 2;
export const ACCESSORY_MAX_H = 36;
/** Semua piksel hewan + aksesori harus di dalam lingkaran berjari-jari ini (kanvas 100, lingkaran avatar r = 50). */
export const FIT_RADIUS = 46;
const FIT_RES = 4; // piksel per satuan saat mengukur kombinasi

const sharp = () => require('sharp');
const svgFile = (icon) => join(SRC_DIR, `${icon}.svg`);

export function extractRaw() {
  const pack = require('@iconify-json/fluent-emoji-flat/icons.json');
  mkdirSync(SRC_DIR, { recursive: true });
  const icons = [...ANIMALS, ...ACCESSORIES.map(([id, icon]) => [id, icon])].map(([, icon]) => icon);
  for (const icon of icons) {
    const ic = pack.icons[icon];
    if (!ic) throw new Error(`Ikon tidak ada di set Fluent Emoji Flat: ${icon}`);
    writeFileSync(svgFile(icon), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${RAW_UNITS} ${RAW_UNITS}">${ic.body}</svg>\n`);
  }
  console.log(`✓ ${icons.length} SVG mentah → assets/avatar/src/`);
}

/** Isi dalam (di antara <svg> dan </svg>) dari SVG mentah. */
function innerOf(icon) {
  const s = readFileSync(svgFile(icon), 'utf8').trim();
  return s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
}

async function rasterize(icon) {
  const { data, info } = await sharp()(readFileSync(svgFile(icon)), { density: 72 })
    .resize(SIZE, SIZE)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, ch: info.channels };
}

const u = (px) => (px / SIZE) * RAW_UNITS; // piksel → satuan mentah

/** Kotak ketat + (untuk hewan) lebar kepala, tengah, puncak tengkorak — semua dalam satuan mentah. */
async function analyzeIcon(icon, isAnimal) {
  const { data, w, h, ch } = await rasterize(icon);
  const op = (x, y) => data[(y * w + x) * ch + 3] > ALPHA;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const rowSpan = new Array(h).fill(null);
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (op(x, y)) { if (a < 0) a = x; b = x; }
    if (a >= 0) {
      rowSpan[y] = [a, b + 1];
      if (a < x0) x0 = a;
      if (b + 1 > x1) x1 = b + 1;
      if (y < y0) y0 = y;
      if (y + 1 > y1) y1 = y + 1;
    }
  }
  if (x1 < 0) throw new Error(`SVG kosong: ${icon}`);
  const box = { x: u(x0), y: u(y0), w: u(x1 - x0), h: u(y1 - y0) };
  if (!isAnimal) return { box };
  // puncak tengkorak: baris teratas yang buram di 40% lebar tengah (telinga samping diabaikan)
  const cx0 = Math.round(x0 + (x1 - x0) * 0.3);
  const cx1 = Math.round(x0 + (x1 - x0) * 0.7);
  let skull = -1;
  for (let y = y0; y < y1 && skull < 0; y++) for (let x = cx0; x < cx1; x++) if (op(x, y)) { skull = y; break; }
  // lebar kepala: bentang buram di baris 30% ke bawah dari puncak tengkorak (di bawah telinga atas)
  const ry = Math.min(y1 - 1, Math.round(skull + (y1 - skull) * 0.3));
  const span = rowSpan[ry];
  return {
    box,
    headWidth: u(span[1] - span[0]),
    centerX: u((span[0] + span[1]) / 2),
    skullTop: u(skull),
  };
}

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Transformasi hewan mentah → kanvas 100 (lebar 64, kotak ketat tepat di tengah). */
export function animalTransform(a) {
  const s = ANIMAL_WIDTH / a.box.w;
  const tx = CANVAS / 2 - s * (a.box.x + a.box.w / 2);
  const ty = ANIMAL_CENTER_Y - s * (a.box.y + a.box.h / 2);
  return { s, tx, ty };
}

/** Tata letak aksesori untuk satu hewan (koordinat kanvas 100). */
export function layoutAccessory(animal, accBox, cfg, ov = {}) {
  const t = animalTransform(animal);
  const head = animal.headWidth * t.s;
  const cx = t.tx + t.s * animal.centerX;
  const skull = t.ty + t.s * animal.skullTop;
  let scale = (cfg.ratio * (ov.scale ?? 1) * head) / accBox.w;
  if (scale * accBox.h > ACCESSORY_MAX_H) scale = ACCESSORY_MAX_H / accBox.h;
  const h = scale * accBox.h;
  const x = cx + ((cfg.offsetX ?? 0) + (ov.dx ?? 0)) * head;
  const base = skull + cfg.overlap * h + (ov.dy ?? 0) * head;
  const top = base - cfg.anchor * h;
  return {
    x: round(x),
    y: round(top + h / 2),
    scale: round(scale, 4),
    rotate: round((cfg.rotate ?? 0) + (ov.rotate ?? 0), 1),
    // info untuk verifikasi (tidak dipakai klien)
    _skull: skull,
    _h: h,
    _w: scale * accBox.w,
    _base: base,
    _head: head,
  };
}

export async function analyzeAll() {
  const animals = {};
  for (const [id, icon] of ANIMALS) animals[id] = await analyzeIcon(icon, true);
  const accessories = {};
  for (const [id, icon] of ACCESSORIES) accessories[id] = (await analyzeIcon(icon, false)).box;
  return { animals, accessories };
}

/** Tata letak otomatis (kanvas 100) per kombinasi; hanya untuk --seed-config. */
export function computeTransforms(an) {
  const transforms = {};
  for (const [aid] of ANIMALS) {
    transforms[aid] = {};
    for (const [xid, , cfg] of ACCESSORIES) {
      const l = layoutAccessory(an.animals[aid], an.accessories[xid], cfg, OVERRIDES[`${aid}/${xid}`]);
      transforms[aid][xid] = { x: l.x, y: l.y, scale: l.scale, rotate: l.rotate };
    }
  }
  return transforms;
}

/** Padding symbol aksesori (satuan mentah) supaya tepi gambar tidak terpangkas. */
const SYMBOL_PAD = 0.08;

/** Meta yang dimuat game: urutan id + ukuran symbol aksesori (termasuk padding). */
export function computeMeta(an) {
  const box = {};
  for (const [xid] of ACCESSORIES) box[xid] = { w: round(an.accessories[xid].w + SYMBOL_PAD * 2, 3), h: round(an.accessories[xid].h + SYMBOL_PAD * 2, 3) };
  return { animals: ANIMALS.map(([id]) => id), accessories: ACCESSORIES.map(([id]) => id), box };
}

export function buildSpriteRaw(an) {
  const parts = [];
  for (const [id, icon] of ANIMALS) {
    const t = animalTransform(an.animals[id]);
    parts.push(`<symbol id="a-${id}" viewBox="0 0 ${CANVAS} ${CANVAS}"><g transform="translate(${round(t.tx, 3)} ${round(t.ty, 3)}) scale(${round(t.s, 5)})">${innerOf(icon)}</g></symbol>`);
  }
  for (const [id, icon] of ACCESSORIES) {
    const b = an.accessories[id];
    const pad = SYMBOL_PAD;
    parts.push(`<symbol id="x-${id}" viewBox="0 0 ${round(b.w + pad * 2, 3)} ${round(b.h + pad * 2, 3)}"><g transform="translate(${round(pad - b.x, 3)} ${round(pad - b.y, 3)})">${innerOf(icon)}</g></symbol>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

/** Markup <use> aksesori dari transform tata letak otomatis (kanvas 100); hanya untuk --seed-config. */
function accessoryUse(meta, aid, t) {
  const b = meta.box[aid];
  return `<use href="#x-${aid}" width="${b.w}" height="${b.h}" transform="translate(${t.x} ${t.y}) rotate(${t.rotate}) scale(${t.scale}) translate(${-b.w / 2} ${-b.h / 2})"/>`;
}

/** Render kombinasi ke piksel RGBA. Kanvas diperluas `pad` satuan di tiap sisi supaya aksesori di atas kanvas tidak terpotong. */
export async function renderCombo(sprite, inner, px, pad = 0) {
  const defs = sprite.replace(/^<svg[^>]*>/, '<defs>').replace(/<\/svg>$/, '</defs>');
  const side = CANVAS + 2 * pad;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${side} ${side}" width="${px}" height="${px}">${defs}${inner}</svg>`;
  return sharp()(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

/** Titik buram (satuan kanvas) dari hasil render (`res` piksel per satuan, kanvas diperluas `pad`). */
function opaquePoints({ data, info }, res, pad = 0) {
  const pts = [];
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * info.channels + 3] > ALPHA) pts.push([(x + 0.5) / res - pad, (y + 0.5) / res - pad]);
  return pts;
}

/**
 * Penyesuaian hewan per aksesori: pusat vertikal rata-rata gabungan hewan + aksesori dibawa ke tengah lingkaran,
 * lalu diperkecil secukupnya agar SEMUA hewan dengan aksesori itu muat di lingkaran FIT_RADIUS.
 */
async function computeFit(sprite, meta) {
  const fit = { none: { y: 0, scale: 1 } };
  for (const xid of meta.accessories) {
    if (FIT_OVERRIDES[xid]) { fit[xid] = FIT_OVERRIDES[xid]; continue; }
    const sets = [];
    for (const aid of meta.animals) {
      const P = CANVAS / 2; // ruang ekstra: sebelum penyesuaian aksesori boleh di luar kanvas
      const pts = opaquePoints(await renderCombo(sprite, `<use href="#a-${aid}" width="${CANVAS}" height="${CANVAS}"/>${accessoryUse(meta, xid, meta.transforms[aid][xid])}`, (CANVAS + 2 * P) * FIT_RES, P), FIT_RES, P);
      let y0 = Infinity, y1 = -Infinity;
      for (const [, y] of pts) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
      sets.push({ pts, cy: (y0 + y1) / 2 });
    }
    const cy = sets.reduce((a, b) => a + b.cy, 0) / sets.length;
    let far = 0;
    for (const { pts } of sets) for (const [x, y] of pts) far = Math.max(far, Math.hypot(x - CANVAS / 2, y - cy));
    const scale = Math.min(1, FIT_RADIUS / far);
    fit[xid] = { y: round(scale * (CANVAS / 2 - cy)), scale: round(scale, 4) };
  }
  return fit;
}

/** Format avatar-config.json yang mudah diedit tangan: satu baris per aksesori / kombinasi. */
export function formatConfig(cfg) {
  const one = (v) => JSON.stringify(v).replace(/,/g, ', ').replace(/:/g, ': ');
  const acc = Object.entries(cfg.accessories).map(([k, v]) => `    "${k}": ${one(v)}`).join(',\n');
  const pl = Object.entries(cfg.placement)
    .map(([a, xs]) => `    "${a}": {\n${Object.entries(xs).map(([k, v]) => `      "${k}": ${one(v)}`).join(',\n')}\n    }`)
    .join(',\n');
  return `{\n  "accessories": {\n${acc}\n  },\n  "placement": {\n${pl}\n  }\n}\n`;
}

/** avatar-config.json dari tata letak otomatis: size = median lebar aksesori, scale per kombinasi hanya bila berbeda ≥ 3%. */
async function seedConfig(an, meta, sprite) {
  const transforms = computeTransforms(an);
  const fit = await computeFit(sprite, { ...meta, transforms });
  const pct = (units) => (units / ANIMAL_WIDTH) * 100;
  const cfg = { accessories: {}, placement: {} };
  const size = {};
  for (const [xid, , rule] of ACCESSORIES) {
    const ws = ANIMALS.map(([aid]) => pct(transforms[aid][xid].scale * meta.box[xid].w)).sort((a, b) => a - b);
    size[xid] = Math.round((ws[(ws.length - 1) >> 1] + ws[ws.length >> 1]) / 2);
    cfg.accessories[xid] = { size: size[xid], rotate: rule.rotate ?? 0, animalShiftY: round(fit[xid].y, 1), animalScale: round(fit[xid].scale, 2) };
  }
  for (const [aid] of ANIMALS) {
    cfg.placement[aid] = {};
    for (const [xid] of ACCESSORIES) {
      const t = transforms[aid][xid];
      const p = { x: round(pct(t.x - CANVAS / 2), 1) || 0, y: round(pct(t.y - CANVAS / 2), 1) };
      if (Math.abs(p.x) < 0.5) p.x = 0;
      const k = round(pct(t.scale * meta.box[xid].w) / size[xid], 2);
      if (Math.abs(k - 1) >= 0.03) p.scale = k;
      cfg.placement[aid][xid] = p;
    }
  }
  return cfg;
}

async function main() {
  if (process.argv.includes('--extract')) extractRaw();
  if (!existsSync(SRC_DIR)) throw new Error('assets/avatar/src/ belum ada. Jalankan dengan --extract dulu.');
  const { optimize } = require('svgo');
  const an = await analyzeAll();
  const meta = computeMeta(an);
  const svg = optimize(buildSpriteRaw(an), {
    multipass: true,
    floatPrecision: 2, // 2 desimal cukup di kanvas 100×100 yang tampil ≤ 200px
    plugins: [
      { name: 'preset-default', params: { overrides: { cleanupIds: false, removeHiddenElems: false, removeUselessDefs: false, collapseGroups: false } } },
    ],
  }).data;
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'avatars.sprite.svg'), svg);
  writeFileSync(join(OUT_DIR, 'avatars.meta.json'), JSON.stringify(meta));
  console.log(`✓ avatars.sprite.svg ${(svg.length / 1024).toFixed(1)} KB, avatars.meta.json → src/assets/avatar/`);
  if (process.argv.includes('--seed-config')) {
    if (existsSync(CONFIG_FILE) && !process.argv.includes('--force')) throw new Error(`${CONFIG_FILE} sudah ada (mungkin sudah disetel tangan). Pakai --force untuk menimpa.`);
    writeFileSync(CONFIG_FILE, formatConfig(await seedConfig(an, meta, svg)));
    console.log('✓ src/config/avatar-config.json (tata letak otomatis)');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
