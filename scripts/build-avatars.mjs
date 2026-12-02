// Membangun sprite avatar dari SVG mentah Fluent Emoji Flat (Microsoft, MIT).
//
//   node scripts/build-avatars.mjs --extract   salin SVG mentah dari paket npm
//                                              @iconify-json/fluent-emoji-flat ke assets/avatar/src/
//   node scripts/build-avatars.mjs             bangun src/assets/avatar/avatars.sprite.svg + avatars.meta.json
//
// Hanya dua berkas keluaran itu yang dimuat game. SVG mentah tidak ikut bundel.
// Aturan penempatan aksesori ada di ACCESSORIES di bawah (angka dapat disetel).
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(ROOT, 'package.json'));
const SRC_DIR = join(ROOT, 'assets/avatar/src');
const OUT_DIR = join(ROOT, 'src/assets/avatar');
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

/** Penyetelan khusus pasangan: `${hewan}/${aksesori}` → {dx, dy, scale, rotate} (dx/dy dalam × headWidth). */
export const OVERRIDES = {};

export const CANVAS = 100;
export const ANIMAL_WIDTH = 64;
export const ANIMAL_BASE_Y = 98;
export const ACCESSORY_MAX_H = 36;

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

/** Transformasi hewan mentah → kanvas 100 (lebar 64, tengah, dasar y=98). */
export function animalTransform(a) {
  const s = ANIMAL_WIDTH / a.box.w;
  const tx = CANVAS / 2 - s * (a.box.x + a.box.w / 2);
  const ty = ANIMAL_BASE_Y - s * (a.box.y + a.box.h);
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

export function computeMeta(an) {
  const transforms = {};
  for (const [aid] of ANIMALS) {
    transforms[aid] = {};
    for (const [xid, , cfg] of ACCESSORIES) {
      const l = layoutAccessory(an.animals[aid], an.accessories[xid], cfg, OVERRIDES[`${aid}/${xid}`]);
      transforms[aid][xid] = { x: l.x, y: l.y, scale: l.scale, rotate: l.rotate };
    }
  }
  const box = {};
  for (const [xid] of ACCESSORIES) box[xid] = { w: round(an.accessories[xid].w, 3), h: round(an.accessories[xid].h, 3) };
  return {
    animals: ANIMALS.map(([id]) => id),
    accessories: ACCESSORIES.map(([id]) => id),
    box,
    transforms,
  };
}

export function buildSpriteRaw(an) {
  const parts = [];
  for (const [id, icon] of ANIMALS) {
    const t = animalTransform(an.animals[id]);
    parts.push(`<symbol id="a-${id}" viewBox="0 0 ${CANVAS} ${CANVAS}"><g transform="translate(${round(t.tx, 3)} ${round(t.ty, 3)}) scale(${round(t.s, 5)})">${innerOf(icon)}</g></symbol>`);
  }
  for (const [id, icon] of ACCESSORIES) {
    const b = an.accessories[id];
    const pad = 0.08;
    parts.push(`<symbol id="x-${id}" viewBox="0 0 ${round(b.w + pad * 2, 3)} ${round(b.h + pad * 2, 3)}"><g transform="translate(${round(pad - b.x, 3)} ${round(pad - b.y, 3)})">${innerOf(icon)}</g></symbol>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

async function main() {
  if (process.argv.includes('--extract')) extractRaw();
  if (!existsSync(SRC_DIR)) throw new Error('assets/avatar/src/ belum ada. Jalankan dengan --extract dulu.');
  const { optimize } = require('svgo');
  const an = await analyzeAll();
  const meta = computeMeta(an);
  // kotak symbol aksesori memakai padding: simpan juga agar <use> memakai ukuran yang sama
  const pad = 0.08;
  for (const id of meta.accessories) {
    meta.box[id] = { w: round(an.accessories[id].w + pad * 2, 3), h: round(an.accessories[id].h + pad * 2, 3), pad };
  }
  // koreksi: layout dihitung dari kotak ketat; tambahkan padding agar pusat tetap sama (pusat kotak tidak berubah)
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
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
