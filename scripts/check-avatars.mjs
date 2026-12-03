// Verifikasi sprite avatar untuk SEMUA kombinasi hewan × aksesori.
//
//   node scripts/check-avatars.mjs            cek saja (keluar 1 bila ada yang gagal)
//   node scripts/check-avatars.mjs --sheet    juga tulis lembar kontak ke .shots/_avatars.png (sementara; hapus setelah dilihat)
//
// Yang dicek (dari berkas keluaran, bukan dari konfigurasi):
//  1. aksesori sepenuhnya di dalam kanvas 100×100 setelah penyesuaian hewan (meta.fit) diterapkan
//  2. aksesori menempel di kepala: garis dasar masuk ke kepala (> 0) dan tidak lebih dari 40% tinggi aksesori;
//     dan ada piksel aksesori yang bertumpuk dengan piksel hewan (tidak melayang)
//  3. ukuran avatar konsisten: lebar hewan sama di semua hewan (64 satuan), kotak ketatnya tepat di tengah kanvas
//  4. penyesuaian hewan per aksesori (meta.fit): tanpa aksesori = {y 0, skala 1}; dengan fit diterapkan, SEMUA piksel
//     hewan + aksesori ada di dalam lingkaran FIT_RADIUS (tidak terpotong lingkaran avatar)
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCESSORIES, ANIMALS, ANIMAL_CENTER_Y, ANIMAL_WIDTH, CANVAS, FIT_RADIUS, analyzeAll, computeFit, fitTransform, layoutAccessory, OVERRIDES } from './build-avatars.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(ROOT, 'package.json'));
const sharp = require('sharp');
const sprite = readFileSync(join(ROOT, 'src/assets/avatar/avatars.sprite.svg'), 'utf8');
const meta = JSON.parse(readFileSync(join(ROOT, 'src/assets/avatar/avatars.meta.json'), 'utf8'));
const defs = sprite.replace(/^<svg[^>]*>/, '<defs>').replace(/<\/svg>$/, '</defs>');
const R = 8; // px per satuan → 800 px
const ALPHA = 40;

function useAccessory(aid, t) {
  const b = meta.box[aid];
  return `<use href="#x-${aid}" width="${b.w}" height="${b.h}" transform="translate(${t.x} ${t.y}) rotate(${t.rotate}) scale(${t.scale}) translate(${-b.w / 2} ${-b.h / 2})"/>`;
}
const wrap = (inner, size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}" width="${size}" height="${size}">${defs}${inner}</svg>`;
const render = (inner, size = CANVAS * R) => sharp(Buffer.from(wrap(inner, size))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

function bboxOf({ data, info }) {
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * info.channels + 3] > ALPHA) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0: x0 / R, y0: y0 / R, x1: (x1 + 1) / R, y1: (y1 + 1) / R };
}

const an = await analyzeAll();
const errors = [];
const fail = (m) => errors.push(m);
const report = [];

// 3. ukuran hewan konsisten
for (const [aid] of ANIMALS) {
  const bb = bboxOf(await render(`<use href="#a-${aid}"/>`));
  const w = bb.x1 - bb.x0;
  if (Math.abs(w - ANIMAL_WIDTH) > 0.6) fail(`${aid}: lebar ${w.toFixed(2)} ≠ ${ANIMAL_WIDTH}`);
  if (Math.abs((bb.y0 + bb.y1) / 2 - ANIMAL_CENTER_Y) > 0.6) fail(`${aid}: tidak di tengah vertikal (pusat y=${((bb.y0 + bb.y1) / 2).toFixed(2)})`);
  if (Math.abs((bb.x0 + bb.x1) / 2 - CANVAS / 2) > 0.6) fail(`${aid}: tidak di tengah`);
}

for (const [aid] of ANIMALS) {
  for (const [xid, , cfg] of ACCESSORIES) {
    const key = `${aid}/${xid}`;
    const t = meta.transforms[aid][xid];
    // meta di berkas harus sama dengan hitungan ulang dari konfigurasi saat ini
    const l = layoutAccessory(an.animals[aid], an.accessories[xid], cfg, OVERRIDES[key]);
    if (Math.abs(l.x - t.x) > 0.01 || Math.abs(l.y - t.y) > 0.01 || Math.abs(l.scale - t.scale) > 0.0002 || l.rotate !== t.rotate) fail(`${key}: meta.json usang, jalankan build-avatars`);
    // dirender dengan penyesuaian hewan (sama seperti di layar)
    const g = (inner) => `<g transform="${fitTransform(meta.fit[xid])}">${inner}</g>`;
    const accImg = await render(g(useAccessory(xid, t)));
    const animalFit = await render(g(`<use href="#a-${aid}"/>`));
    const bb = bboxOf(accImg);
    const hAcc = bb.y1 - bb.y0;
    // 1. di dalam kanvas
    if (bb.x0 <= 0.2 || bb.y0 <= 0.2 || bb.x1 >= CANVAS - 0.2 || bb.y1 >= CANVAS - 0.2) fail(`${key}: aksesori menyentuh/keluar kanvas (${bb.x0.toFixed(1)},${bb.y0.toFixed(1)}–${bb.x1.toFixed(1)},${bb.y1.toFixed(1)})`);
    // 2. menempel: overlap garis dasar 0 < o ≤ 0.40, dan ada piksel yang bertumpuk
    const o = (l._base - l._skull) / l._h;
    if (!(o > 0 && o <= 0.4 + 1e-9)) fail(`${key}: overlap ${(o * 100).toFixed(0)}% di luar (0, 40%]`);
    let overlapPx = 0;
    const n = animalFit.info.width * animalFit.info.height;
    for (let i = 0; i < n; i++) if (accImg.data[i * 4 + 3] > ALPHA && animalFit.data[i * 4 + 3] > ALPHA) overlapPx++;
    if (overlapPx < 20) fail(`${key}: aksesori tidak bertumpuk dengan kepala (melayang), ${overlapPx}px`);
    report.push(`${key.padEnd(22)} h=${hAcc.toFixed(1).padStart(4)} overlap=${(o * 100).toFixed(0).padStart(2)}% px=${overlapPx}`);
  }
}

// 4. penyesuaian hewan + muat di lingkaran
const fit = meta.fit ?? {};
const fresh = await computeFit(sprite, meta);
for (const [xid, f] of Object.entries(fresh)) {
  const m = fit[xid];
  if (!m || Math.abs(m.y - f.y) > 0.01 || Math.abs(m.scale - f.scale) > 0.0002) fail(`fit ${xid}: meta.json usang, jalankan build-avatars`);
}
if (fit.none?.y !== 0 || fit.none?.scale !== 1) fail('fit none harus {y: 0, scale: 1} (hewan tepat di tengah)');
let worst = { r: 0, key: '' };
for (const [aid] of ANIMALS) {
  for (const xid of ['none', ...ACCESSORIES.map(([id]) => id)]) {
    const f = fit[xid];
    if (!f) continue;
    const inner = `<g transform="${fitTransform(f)}"><use href="#a-${aid}"/>${xid === 'none' ? '' : useAccessory(xid, meta.transforms[aid][xid])}</g>`;
    const { data, info } = await render(inner, CANVAS * 4);
    let far = 0;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > ALPHA) far = Math.max(far, Math.hypot((x + 0.5) / 4 - 50, (y + 0.5) / 4 - 50));
    if (far > worst.r) worst = { r: far, key: `${aid}/${xid}` };
    if (far > FIT_RADIUS + 0.5) fail(`${aid}/${xid}: keluar lingkaran (r=${far.toFixed(1)} > ${FIT_RADIUS})`);
  }
}
report.push(`terjauh dari pusat: ${worst.key} r=${worst.r.toFixed(1)} (batas ${FIT_RADIUS})`);

if (process.argv.includes('--sheet')) {
  const cols = ACCESSORIES.length + 1; // +1 = tanpa aksesori
  const S = 160;
  const tiles = [];
  for (let r = 0; r < ANIMALS.length; r++) {
    const aid = ANIMALS[r][0];
    for (let c = 0; c < cols; c++) {
      const xid = c === 0 ? null : ACCESSORIES[c - 1][0];
      const f = fit[xid ?? 'none'];
      const inner = `<circle cx="50" cy="50" r="49" fill="#e0f2fe" stroke="#bae6fd"/><g transform="${fitTransform(f)}"><use href="#a-${aid}"/>${xid ? useAccessory(xid, meta.transforms[aid][xid]) : ''}</g>`;
      const png = await sharp(Buffer.from(wrap(inner, S))).png().toBuffer();
      tiles.push({ input: png, left: c * (S + 6) + 6, top: r * (S + 6) + 6 });
    }
  }
  mkdirSync(join(ROOT, '.shots'), { recursive: true });
  await sharp({ create: { width: cols * (S + 6) + 6, height: ANIMALS.length * (S + 6) + 6, channels: 4, background: '#dfe8f3' } })
    .composite(tiles).png().toFile(join(ROOT, '.shots/_avatars.png'));
  console.log('Lembar kontak: .shots/_avatars.png');
}

if (process.argv.includes('--verbose')) console.log(report.join('\n'));
if (errors.length) {
  console.error(`✗ ${errors.length} masalah:\n` + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log(`✓ ${ANIMALS.length} hewan × ${ACCESSORIES.length} aksesori = ${ANIMALS.length * ACCESSORIES.length} kombinasi lolos (+ ${ANIMALS.length} tanpa aksesori)`);
