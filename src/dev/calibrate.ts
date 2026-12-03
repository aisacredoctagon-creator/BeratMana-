/*
 * Alat kalibrasi avatar (HANYA dev; halaman calibrate.html di akar proyek, tidak ikut build produksi dan tidak ditautkan
 * dari game). Menyetel src/config/avatar-config.json secara visual:
 *  - placement[hewan][aksesori] x / y / scale  (posisi aksesori relatif ke hewan, % lebar hewan)
 *  - accessories[aksesori] animalShiftY / animalScale / size / rotate  (berlaku untuk semua hewan)
 * Memakai komponen Avatar ASLI (useAvatarConfig), jadi pratinjau = tampilan di game. Perubahan disimpan otomatis di
 * localStorage; hasil diekspor sebagai JSON (salin / unduh) lalu ditimpakan ke src/config/avatar-config.json.
 */
import '../styles/tokens.css';
import '../styles/components/avatar.css';
import meta from '../assets/avatar/avatars.meta.json';
import spriteMarkup from '../assets/avatar/avatars.sprite.svg?raw';
import defaultConfig from '../config/avatar-config.json';
import { ACCESSORY_IDS, ACCESSORY_LABEL, ANIMAL_IDS, ANIMAL_LABEL } from '../game/avatar';
import type { AnimalId } from '../game/avatar';
import { createAvatar, setAvatar, useAvatarConfig } from '../ui/components/avatar';
import { ANIMAL_W, accessoryTransform, animalShift, shiftTransform } from '../ui/components/avatar-layout';
import type { AccessoryBoxes, AvatarConfig, WornAccessory } from '../ui/components/avatar-layout';
import { h } from '../ui/dom';

const STORE_KEY = 'bm:avatar-calibration';
const FIT_RADIUS = 46; // sama dengan scripts/build-avatars.mjs (lingkaran avatar r = 50)
const BOXES = (meta as { box: AccessoryBoxes }).box;
const WORN = ACCESSORY_IDS.filter((a): a is WornAccessory => a !== 'none');
const FILE = defaultConfig as AvatarConfig;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const round = (n: number, d = 1): number => Math.round(n * 10 ** d) / 10 ** d;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/* ================= status (localStorage) =================
 * Simpanan hanya dipakai alat ini (game tidak pernah membaca localStorage untuk avatar; nilai game = berkas).
 * `base` = isi berkas saat simpanan dibuat: bila berkas sudah berubah (mis. koordinat final diterapkan), simpanan lama
 * dibuang supaya tidak menimpa nilai berkas yang lebih baru. */
const FILE_SIG = JSON.stringify(FILE);

interface Saved {
  base: string;
  cfg: AvatarConfig;
  animal: AnimalId;
  accessory: WornAccessory;
  fine: boolean;
}

/** Gabungkan simpanan dengan berkas: hanya kunci yang dikenal dan angka yang sah. */
function load(): Saved {
  const cfg = clone(FILE);
  let animal: AnimalId = 'cat';
  let accessory: WornAccessory = WORN[0] as WornAccessory;
  let fine = false;
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Partial<Saved> | null;
    if (raw?.cfg && raw.base === FILE_SIG) {
      for (const x of WORN) {
        const a = raw.cfg.accessories?.[x];
        if (a) for (const k of ['size', 'rotate', 'animalShiftY', 'animalScale'] as const) if (isNum(a[k])) cfg.accessories[x][k] = a[k];
        for (const an of ANIMAL_IDS) {
          const p = raw.cfg.placement?.[an]?.[x];
          if (p && isNum(p.x) && isNum(p.y)) cfg.placement[an][x] = { x: p.x, y: p.y, ...(isNum(p.scale) ? { scale: p.scale } : {}), ...(isNum(p.animalShiftY) ? { animalShiftY: p.animalShiftY } : {}) };
        }
      }
    }
    if (raw?.animal && (ANIMAL_IDS as readonly string[]).includes(raw.animal)) animal = raw.animal;
    if (raw?.accessory && (WORN as readonly string[]).includes(raw.accessory)) accessory = raw.accessory;
    fine = raw?.fine === true;
  } catch {
    /* simpanan rusak: mulai dari berkas */
  }
  return { base: FILE_SIG, cfg, animal, accessory, fine };
}

const state = load();
const save = (): void => localStorage.setItem(STORE_KEY, JSON.stringify(state));

/** Format berkas yang mudah diedit tangan (sama dengan formatConfig di scripts/build-avatars.mjs). */
function formatConfig(cfg: AvatarConfig): string {
  const one = (v: unknown): string => JSON.stringify(v).replace(/,/g, ', ').replace(/:/g, ': ');
  const acc = WORN.map((k) => `    "${k}": ${one(cfg.accessories[k])}`).join(',\n');
  const pl = ANIMAL_IDS.map((a) => `    "${a}": {\n${WORN.map((k) => `      "${k}": ${one(cfg.placement[a][k])}`).join(',\n')}\n    }`).join(',\n');
  return `{\n  "accessories": {\n${acc}\n  },\n  "placement": {\n${pl}\n  }\n}\n`;
}

/* ================= kerangka halaman ================= */
const root = document.getElementById('cal') as HTMLElement;
if (!import.meta.env.DEV) root.textContent = 'Alat kalibrasi hanya tersedia di dev server.';

const chipRow = <T extends string>(ids: readonly T[], label: (id: T) => string, onPick: (id: T) => void): { el: HTMLElement; sync: (cur: T) => void } => {
  const btns = ids.map((id) => {
    const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, label(id));
    b.addEventListener('click', () => onPick(id));
    return b;
  });
  return { el: h('div', { class: 'chips' }, ...btns), sync: (cur) => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(ids[i] === cur))) };
};

const animalChips = chipRow(ANIMAL_IDS, (id) => ANIMAL_LABEL[id], (id) => select(id, state.accessory));
const accChips = chipRow(WORN, (id) => ACCESSORY_LABEL[id], (id) => select(state.animal, id));

/* pratinjau besar (bisa digeser) + kecil (ukuran nyata di game) */
const big = createAvatar({ animal: state.animal, accessory: state.accessory }, 'hero', true);
const stage = h('div', { class: 'stage', tabindex: 0, 'aria-label': 'Pratinjau besar. Seret atau pakai tombol panah untuk menggeser aksesori.' }, big);
const fitNote = h('p', { class: 'fit', 'aria-live': 'polite' });
const cardAvatar = createAvatar({ animal: state.animal, accessory: state.accessory }, 'thumb');
const boardAvatar = createAvatar({ animal: state.animal, accessory: state.accessory }, 'sm');
boardAvatar.style.setProperty('--_size', 'var(--board-avatar)');
const xsAvatar = createAvatar({ animal: state.animal, accessory: state.accessory }, 'xs');
const smalls = h(
  'div',
  { class: 'smalls' },
  h('div', { class: 'small' }, h('div', { class: 'tile' }, cardAvatar, h('span', {}, 'Nama')), 'kartu siswa (lobi)'),
  h('div', { class: 'small' }, h('div', { class: 'circle' }, boardAvatar), 'papan skor'),
  h('div', { class: 'small' }, h('div', { class: 'circle' }, xsAvatar), 'tumpukan teman'),
);

/* kontrol angka: tombol − / +, ditahan = berulang */
function holdRepeat(btn: HTMLButtonElement, act: () => void): void {
  let delay = 0;
  let timer = 0;
  const stop = (): void => {
    window.clearTimeout(delay);
    window.clearInterval(timer);
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    act();
    delay = window.setTimeout(() => (timer = window.setInterval(act, 60)), 380);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) btn.addEventListener(ev, stop);
  btn.addEventListener('click', (e) => {
    if (e.detail === 0) act(); // keyboard (Enter/Spasi)
  });
}

interface Field {
  el: HTMLElement;
  input: HTMLInputElement;
}
function field(o: { label: string; hint: string; step: () => number; get: () => number; set: (v: number) => void; digits: number }): Field {
  const id = `f-${o.label.replace(/\W+/g, '-').toLowerCase()}`;
  const input = h('input', { id, type: 'number', inputmode: 'decimal', step: 'any' }) as HTMLInputElement;
  const minus = h('button', { type: 'button', class: 'step', 'aria-label': `${o.label} kurangi` }, '−') as HTMLButtonElement;
  const plus = h('button', { type: 'button', class: 'step', 'aria-label': `${o.label} tambah` }, '+') as HTMLButtonElement;
  holdRepeat(minus, () => change(o.get() - o.step()));
  holdRepeat(plus, () => change(o.get() + o.step()));
  input.addEventListener('input', () => {
    const v = Number(input.value.replace(',', '.'));
    if (Number.isFinite(v) && input.value.trim() !== '') {
      o.set(round(v, o.digits));
      refresh(false);
    }
  });
  function change(v: number): void {
    o.set(round(v, o.digits));
    refresh();
  }
  return { el: h('div', { class: 'row' }, h('label', { for: id }, o.label), minus, input, plus, h('small', {}, o.hint)), input };
}

const step = (): number => (state.fine ? 0.1 : 0.5);
const place = () => state.cfg.placement[state.animal][state.accessory];
const accCfg = () => state.cfg.accessories[state.accessory];

const fx = field({ label: 'X aksesori', hint: '% lebar hewan · + = kanan', step, digits: 1, get: () => place().x, set: (v) => (place().x = v) });
const fy = field({ label: 'Y aksesori', hint: '% lebar hewan · + = bawah', step, digits: 1, get: () => place().y, set: (v) => (place().y = v) });
const fs = field({
  label: 'Skala aksesori',
  hint: 'hanya kombinasi ini · 1 = ukuran dasar aksesori',
  step: () => (state.fine ? 0.01 : 0.05),
  digits: 2,
  get: () => place().scale ?? 1,
  set: (v) => {
    const p = place();
    if (Math.abs(v - 1) < 0.005) delete p.scale;
    else p.scale = Math.max(0.2, v);
  },
});
// geser hewan khusus kombinasi ini (menimpa nilai aksesori; mis. kucing yang kepalanya lebih pendek)
const fOwnShift = field({
  label: 'Geser hewan (kombinasi)',
  hint: '% ukuran avatar · hanya hewan ini dengan aksesori ini · "Ikuti aksesori" = hapus',
  step,
  digits: 1,
  get: () => place().animalShiftY ?? accCfg().animalShiftY,
  set: (v) => (place().animalShiftY = v),
});
const followAcc = h('button', { type: 'button', class: 'btn' }, 'Ikuti aksesori');
followAcc.addEventListener('click', () => {
  delete place().animalShiftY;
  refresh();
});
const fShift = field({ label: 'Geser hewan (Y)', hint: '% ukuran avatar · + = turun · semua hewan dengan aksesori ini', step, digits: 1, get: () => accCfg().animalShiftY, set: (v) => (accCfg().animalShiftY = v) });
const fScale = field({ label: 'Skala hewan', hint: 'hewan + aksesori · semua hewan dengan aksesori ini', step: () => (state.fine ? 0.01 : 0.02), digits: 2, get: () => accCfg().animalScale, set: (v) => (accCfg().animalScale = Math.min(1.5, Math.max(0.35, v))) });
const fSize = field({ label: 'Ukuran dasar', hint: '% lebar hewan · semua hewan dengan aksesori ini', step: () => (state.fine ? 0.2 : 1), digits: 1, get: () => accCfg().size, set: (v) => (accCfg().size = Math.max(5, v)) });
const fRot = field({ label: 'Rotasi', hint: 'derajat · semua hewan dengan aksesori ini', step: () => (state.fine ? 0.5 : 2), digits: 1, get: () => accCfg().rotate, set: (v) => (accCfg().rotate = v) });

/* bantalan panah (geser X/Y dengan sekali sentuh, ditahan = berulang) */
const arrow = (label: string, text: string, dx: number, dy: number): HTMLButtonElement => {
  const b = h('button', { type: 'button', class: 'step', 'aria-label': label }, text) as HTMLButtonElement;
  holdRepeat(b, () => nudge(dx, dy));
  return b;
};
const pad = h(
  'div',
  { class: 'pad', role: 'group', 'aria-label': 'Geser aksesori' },
  h('span', {}),
  arrow('Geser ke atas', '↑', 0, -1),
  h('span', {}),
  arrow('Geser ke kiri', '←', -1, 0),
  h('span', {}),
  arrow('Geser ke kanan', '→', 1, 0),
  h('span', {}),
  arrow('Geser ke bawah', '↓', 0, 1),
  h('span', {}),
);
function nudge(dx: number, dy: number): void {
  const p = place();
  p.x = round(p.x + dx * step());
  p.y = round(p.y + dy * step());
  refresh();
}

const fineBtn = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.fine) }, 'Langkah halus 0,1%') as HTMLButtonElement;
fineBtn.addEventListener('click', () => {
  state.fine = !state.fine;
  fineBtn.setAttribute('aria-pressed', String(state.fine));
  save();
});
const resetCombo = h('button', { type: 'button', class: 'btn' }, 'Reset kombinasi');
resetCombo.addEventListener('click', () => {
  state.cfg.placement[state.animal][state.accessory] = clone(FILE.placement[state.animal][state.accessory]);
  refresh();
});
const resetAcc = h('button', { type: 'button', class: 'btn' }, 'Reset geser hewan');
resetAcc.addEventListener('click', () => {
  state.cfg.accessories[state.accessory] = clone(FILE.accessories[state.accessory]);
  refresh();
});
const resetAll = h('button', { type: 'button', class: 'btn btn--warn' }, 'Reset semua');
resetAll.addEventListener('click', () => {
  if (!window.confirm('Kembalikan SEMUA nilai ke isi src/config/avatar-config.json?')) return;
  state.cfg = clone(FILE);
  refresh();
});

/* perbandingan: semua hewan dengan aksesori terpilih */
const compareBtns = ANIMAL_IDS.map((id) => {
  const av = createAvatar({ animal: id, accessory: state.accessory }, 'thumb');
  const b = h('button', { type: 'button', 'aria-pressed': 'false' }, h('span', { class: 'circle' }, av), ANIMAL_LABEL[id]);
  b.addEventListener('click', () => select(id, state.accessory));
  return { b, av, id };
});

/* keluaran */
const json = h('textarea', { readonly: true, spellcheck: false, 'aria-label': 'JSON avatar-config' }) as HTMLTextAreaElement;
const status = h('p', { class: 'status', 'aria-live': 'polite' });
const copyBtn = h('button', { type: 'button', class: 'btn btn--primary' }, 'Salin JSON');
copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(json.value);
    status.textContent = 'JSON tersalin.';
  } catch {
    json.select(); // HTTP (alamat LAN) tanpa Clipboard API: pilih teks supaya bisa disalin manual
    status.textContent = 'Clipboard tidak tersedia: teks sudah dipilih, salin manual.';
  }
});
const dlBtn = h('button', { type: 'button', class: 'btn' }, 'Unduh avatar-config.json');
dlBtn.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([json.value], { type: 'application/json' }));
  const a = h('a', { href: url, download: 'avatar-config.json' });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  status.textContent = 'Diunduh. Timpakan ke src/config/avatar-config.json.';
});
const table = h('table', {});

root.append(
  h('header', { class: 'card' }, h('h1', {}, 'Kalibrasi avatar'), h('p', { class: 'muted' }, 'Hanya dev. Perubahan tersimpan otomatis di browser ini. Ekspor JSON lalu timpakan ke src/config/avatar-config.json.')),
  h('section', { class: 'card' }, h('h2', {}, 'Hewan'), animalChips.el, h('div', { class: 'sep' }), h('h2', {}, 'Aksesori'), accChips.el),
  h(
    'div',
    { class: 'layout' },
    h('section', { class: 'card' }, h('h2', {}, 'Pratinjau'), stage, fitNote, smalls),
    h(
      'section',
      { class: 'card controls' },
      h('h2', {}, 'Posisi aksesori (kombinasi ini)'),
      pad,
      fx.el,
      fy.el,
      fs.el,
      fOwnShift.el,
      h('div', { class: 'toggles' }, fineBtn, followAcc, resetCombo),
      h('div', { class: 'sep' }),
      h('h2', {}, 'Geser hewan saat memakai aksesori ini'),
      fShift.el,
      fScale.el,
      fSize.el,
      fRot.el,
      h('div', { class: 'toggles' }, resetAcc, resetAll),
    ),
  ),
  h('section', { class: 'card' }, h('h2', {}, 'Perbandingan: semua hewan'), h('div', { class: 'compare' }, ...compareBtns.map((c) => c.b))),
  h('section', { class: 'card' }, h('h2', {}, 'Koordinat aksesori (x, y)'), h('p', { class: 'muted' }, 'Kuning = berbeda dari berkas. ×N = skala, ↓N = geser hewan khusus kombinasi. Ketuk sel untuk memilih kombinasi.'), h('div', { class: 'table-wrap' }, table)),
  h('section', { class: 'card controls' }, h('h2', {}, 'JSON (avatar-config.json)'), json, h('div', { class: 'toggles' }, copyBtn, dlBtn), status),
);

/* ================= geser langsung di pratinjau besar ================= */
let drag: { id: number; x: number; y: number; px: number; py: number } | null = null;
stage.addEventListener('pointerdown', (e) => {
  stage.setPointerCapture(e.pointerId);
  stage.classList.add('is-dragging');
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, px: place().x, py: place().y };
});
stage.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  // piksel → % lebar hewan: lebar hewan di layar = ukuran avatar × 64% × skala hewan
  const perPct = (big.getBoundingClientRect().width * (ANIMAL_W / 100) * animalShift(state.cfg, state.accessory, state.animal).scale) / 100;
  const p = place();
  p.x = round(drag.px + (e.clientX - drag.x) / perPct);
  p.y = round(drag.py + (e.clientY - drag.y) / perPct);
  refresh();
});
const endDrag = (): void => {
  drag = null;
  stage.classList.remove('is-dragging');
};
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);
stage.addEventListener('keydown', (e) => {
  const dir: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  const d = dir[e.key];
  if (!d) return;
  e.preventDefault();
  nudge(d[0], d[1]);
});

/* ================= cek "muat di lingkaran" (render piksel, sama dengan npm run check:avatars) ================= */
const spriteDefs = spriteMarkup.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
let fitTimer = 0;
function checkFit(): void {
  window.clearTimeout(fitTimer);
  fitTimer = window.setTimeout(async () => {
    const { animal, accessory } = state;
    const t = accessoryTransform(state.cfg, BOXES, animal, accessory);
    const inner = `<g transform="${shiftTransform(animalShift(state.cfg, accessory, animal))}"><use href="#a-${animal}" width="100" height="100"/>${t ? `<use href="#x-${accessory}" width="${t.w}" height="${t.h}" transform="${t.transform}"/>` : ''}</g>`;
    const S = 600; // kanvas -50..150 satuan → 3 piksel per satuan
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 200 200" width="${S}" height="${S}"><defs>${spriteDefs}</defs>${inner}</svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
      const c = document.createElement('canvas');
      c.width = S;
      c.height = S;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, S, S);
      const { data } = ctx.getImageData(0, 0, S, S);
      let far = 0;
      const k = 200 / S;
      for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) if ((data[(y * S + x) * 4 + 3] ?? 0) > 40) far = Math.max(far, Math.hypot(x * k - 100, y * k - 100));
      if (animal !== state.animal || accessory !== state.accessory) return;
      const ok = far <= FIT_RADIUS + 0.5;
      fitNote.className = `fit ${ok ? 'ok' : 'bad'}`;
      fitNote.textContent = ok
        ? `Muat di lingkaran (jarak terjauh ${round(far)}% dari pusat, batas ${FIT_RADIUS}%)`
        : `Keluar lingkaran: ${round(far)}% > ${FIT_RADIUS}%. Turunkan/perkecil hewan atau aksesori (check:avatars akan gagal).`;
    } finally {
      URL.revokeObjectURL(url);
    }
  }, 150);
}

/* ================= gambar ulang ================= */
function select(animal: AnimalId, accessory: WornAccessory): void {
  state.animal = animal;
  state.accessory = accessory;
  refresh();
}

function renderTable(): void {
  const head = h('tr', {}, h('th', {}, 'hewan \\ aksesori'), ...WORN.map((x) => h('th', {}, ACCESSORY_LABEL[x])));
  const rows = ANIMAL_IDS.map((a) =>
    h(
      'tr',
      {},
      h('th', {}, ANIMAL_LABEL[a]),
      ...WORN.map((x) => {
        const p = state.cfg.placement[a][x];
        const f = FILE.placement[a][x];
        const changed = p.x !== f.x || p.y !== f.y || (p.scale ?? 1) !== (f.scale ?? 1) || p.animalShiftY !== f.animalShiftY;
        const cell = h('td', { class: [changed ? 'changed' : '', a === state.animal && x === state.accessory ? 'current' : ''].filter(Boolean).join(' ') }, `${p.x}, ${p.y}${p.scale !== undefined ? ` ×${p.scale}` : ''}${p.animalShiftY !== undefined ? ` ↓${p.animalShiftY}` : ''}`);
        cell.addEventListener('click', () => select(a, x));
        return cell;
      }),
    ),
  );
  const shift = h('tr', {}, h('th', {}, 'geser hewan Y / skala'), ...WORN.map((x) => h('td', {}, `${state.cfg.accessories[x].animalShiftY} / ${state.cfg.accessories[x].animalScale}`)));
  table.replaceChildren(h('thead', {}, head), h('tbody', {}, ...rows, shift));
}

function refresh(syncInputs = true): void {
  useAvatarConfig(state.cfg);
  const spec = { animal: state.animal, accessory: state.accessory };
  for (const el of [big, cardAvatar, boardAvatar, xsAvatar]) setAvatar(el, spec, true);
  for (const c of compareBtns) {
    setAvatar(c.av, { animal: c.id, accessory: state.accessory }, true);
    c.b.setAttribute('aria-pressed', String(c.id === state.animal));
  }
  animalChips.sync(state.animal);
  accChips.sync(state.accessory);
  if (syncInputs) {
    fx.input.value = String(place().x);
    fy.input.value = String(place().y);
    fs.input.value = String(place().scale ?? 1);
    fShift.input.value = String(accCfg().animalShiftY);
    fOwnShift.input.value = String(place().animalShiftY ?? accCfg().animalShiftY);
    fScale.input.value = String(accCfg().animalScale);
    fSize.input.value = String(accCfg().size);
    fRot.input.value = String(accCfg().rotate);
  }
  json.value = formatConfig(state.cfg);
  renderTable();
  checkFit();
  save();
}

refresh();
