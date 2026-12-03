// Verifikasi avatar untuk SEMUA kombinasi hewan × aksesori, dari berkas yang dimuat game:
// sprite + meta (src/assets/avatar/) dan pengaturan posisi src/config/avatar-config.json. Rumus tata letak diambil dari
// src/ui/components/avatar-layout.ts (sama persis dengan komponen Avatar), karena itu dijalankan lewat tsx.
//
//   node --import tsx scripts/check-avatars.mjs            cek saja (keluar 1 bila ada yang gagal)
//   node --import tsx scripts/check-avatars.mjs --sheet    juga tulis lembar kontak ke .shots/_avatars.png
//
// Yang dicek:
//  1. pengaturan lengkap: tiap aksesori punya size/rotate/animalShiftY/animalScale, tiap hewan × aksesori punya x/y
//  2. hewan: lebar sama (64 satuan) dan kotak ketatnya tepat di tengah kanvas (tanpa aksesori = tepat di tengah)
//  3. dengan penyesuaian hewan diterapkan, SEMUA piksel hewan + aksesori di dalam lingkaran FIT_RADIUS
//     (tidak terpotong lingkaran avatar)
//  4. aksesori menempel: ada piksel aksesori yang bertumpuk dengan hewan (tidak melayang)
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANIMALS, ACCESSORIES, ANIMAL_CENTER_Y, ANIMAL_WIDTH, CANVAS, FIT_RADIUS } from './build-avatars.mjs';
import { accessoryTransform, animalShift, shiftTransform } from '../src/ui/components/avatar-layout.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(ROOT, 'package.json'));
const sharp = require('sharp');
const sprite = readFileSync(join(ROOT, 'src/assets/avatar/avatars.sprite.svg'), 'utf8');
const meta = JSON.parse(readFileSync(join(ROOT, 'src/assets/avatar/avatars.meta.json'), 'utf8'));
const config = JSON.parse(readFileSync(join(ROOT, 'src/config/avatar-config.json'), 'utf8'));
const defs = sprite.replace(/^<svg[^>]*>/, '<defs>').replace(/<\/svg>$/, '</defs>');
const R = 4; // px per satuan → 400 px
const ALPHA = 40;

const wrap = (inner, size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}" width="${size}" height="${size}">${defs}${inner}</svg>`;
const render = (inner, size = CANVAS * R) => sharp(Buffer.from(wrap(inner, size))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const animalUse = (aid) => `<use href="#a-${aid}" width="${CANVAS}" height="${CANVAS}"/>`;
function accUse(aid, xid) {
  const t = accessoryTransform(config, meta.box, aid, xid);
  return t ? `<use href="#x-${xid}" width="${t.w}" height="${t.h}" transform="${t.transform}"/>` : '';
}
const shifted = (aid, xid, inner) => `<g transform="${shiftTransform(animalShift(config, xid, aid))}">${inner}</g>`;

const errors = [];
const fail = (m) => errors.push(m);
const report = [];
const num = (v) => typeof v === 'number' && Number.isFinite(v);

// 1. kelengkapan pengaturan
for (const [xid] of ACCESSORIES) {
  const a = config.accessories?.[xid];
  if (!a || !num(a.size) || !num(a.rotate) || !num(a.animalShiftY) || !num(a.animalScale)) fail(`accessories.${xid}: size/rotate/animalShiftY/animalScale wajib angka`);
  else if (a.animalScale <= 0.3 || a.animalScale > 1.5) fail(`accessories.${xid}.animalScale ${a.animalScale} di luar (0,3; 1,5]`);
  for (const [aid] of ANIMALS) {
    const p = config.placement?.[aid]?.[xid];
    if (!p || !num(p.x) || !num(p.y) || (p.scale !== undefined && !num(p.scale)) || (p.animalShiftY !== undefined && !num(p.animalShiftY))) fail(`placement.${aid}.${xid}: x/y wajib angka (scale, animalShiftY opsional)`);
  }
}

// 2. hewan konsisten dan di tengah
function bboxOf({ data, info }) {
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * info.channels + 3] > ALPHA) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0: x0 / R, y0: y0 / R, x1: (x1 + 1) / R, y1: (y1 + 1) / R };
}
for (const [aid] of ANIMALS) {
  const bb = bboxOf(await render(animalUse(aid)));
  if (Math.abs(bb.x1 - bb.x0 - ANIMAL_WIDTH) > 0.6) fail(`${aid}: lebar ${(bb.x1 - bb.x0).toFixed(2)} ≠ ${ANIMAL_WIDTH}`);
  if (Math.abs((bb.y0 + bb.y1) / 2 - ANIMAL_CENTER_Y) > 0.6) fail(`${aid}: tidak di tengah vertikal`);
  if (Math.abs((bb.x0 + bb.x1) / 2 - CANVAS / 2) > 0.6) fail(`${aid}: tidak di tengah horizontal`);
}

// 3 + 4. muat di lingkaran, aksesori menempel
let worst = { r: 0, key: '' };
if (!errors.length) {
  for (const [aid] of ANIMALS) {
    for (const xid of ['none', ...ACCESSORIES.map(([id]) => id)]) {
      const key = `${aid}/${xid}`;
      const all = await render(shifted(aid, xid, animalUse(aid) + accUse(aid, xid)));
      let far = 0;
      const { data, info } = all;
      for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > ALPHA) far = Math.max(far, Math.hypot((x + 0.5) / R - 50, (y + 0.5) / R - 50));
      if (far > worst.r) worst = { r: far, key };
      if (far > FIT_RADIUS + 0.5) fail(`${key}: keluar lingkaran (r=${far.toFixed(1)} > ${FIT_RADIUS}); turunkan/perkecil lewat alat kalibrasi`);
      if (xid === 'none') continue;
      const animalImg = await render(shifted(aid, xid, animalUse(aid)));
      const accImg = await render(shifted(aid, xid, accUse(aid, xid)));
      let overlap = 0;
      for (let i = 0; i < info.width * info.height; i++) if (accImg.data[i * 4 + 3] > ALPHA && animalImg.data[i * 4 + 3] > ALPHA) overlap++;
      if (overlap < 10) fail(`${key}: aksesori tidak menyentuh hewan (melayang), ${overlap}px`);
      report.push(`${key.padEnd(22)} r=${far.toFixed(1).padStart(4)} tumpuk=${overlap}px`);
    }
  }
  report.push(`terjauh dari pusat: ${worst.key} r=${worst.r.toFixed(1)} (batas ${FIT_RADIUS})`);
}

if (process.argv.includes('--sheet')) {
  const cols = ACCESSORIES.length + 1; // +1 = tanpa aksesori
  const S = 160;
  const tiles = [];
  for (let r = 0; r < ANIMALS.length; r++) {
    const aid = ANIMALS[r][0];
    for (let c = 0; c < cols; c++) {
      const xid = c === 0 ? 'none' : ACCESSORIES[c - 1][0];
      const inner = `<circle cx="50" cy="50" r="49" fill="#e0f2fe" stroke="#bae6fd"/>${shifted(aid, xid, animalUse(aid) + accUse(aid, xid))}`;
      tiles.push({ input: await sharp(Buffer.from(wrap(inner, S))).png().toBuffer(), left: c * (S + 6) + 6, top: r * (S + 6) + 6 });
    }
  }
  mkdirSync(join(ROOT, '.shots'), { recursive: true });
  await sharp({ create: { width: cols * (S + 6) + 6, height: ANIMALS.length * (S + 6) + 6, channels: 4, background: '#dfe8f3' } })
    .composite(tiles).png().toFile(join(ROOT, '.shots/_avatars.png'));
  console.log('Lembar kontak: .shots/_avatars.png');
}

if (process.argv.includes('--verbose')) console.log(report.join('\n'));
if (errors.length) {
  console.error(`✗ ${errors.length} masalah avatar:\n` + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log(`✓ ${ANIMALS.length} hewan × ${ACCESSORIES.length} aksesori = ${ANIMALS.length * ACCESSORIES.length} kombinasi lolos (+ ${ANIMALS.length} tanpa aksesori)`);
