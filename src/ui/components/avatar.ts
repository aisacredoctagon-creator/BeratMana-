/**
 * Avatar siswa: hewan + aksesori di atas kepala. Hanya dua id (`AvatarSpec`); gambar diambil dari sprite
 * `avatars.sprite.svg` (satu berkas, disisipkan sekali ke dokumen) lewat <use>, jadi tidak ada permintaan jaringan per
 * avatar. Penempatan aksesori per kombinasi dari `avatars.meta.json` (dibangun scripts/build-avatars.mjs).
 * Dipakai di ruang tunggu siswa, lobi dan papan skor guru, serta layar hasil. Lihat DESIGN.md §4.19.
 */
import meta from '../../assets/avatar/avatars.meta.json';
import spriteMarkup from '../../assets/avatar/avatars.sprite.svg?raw';
import { ACCESSORY_LABEL, ANIMAL_LABEL } from '../../game/avatar';
import type { AvatarSpec } from '../../game/avatar';
import { h } from '../dom';

export type AvatarSize = 'xs' | 'sm' | 'thumb' | 'lg' | 'hero';

interface Meta {
  box: Record<string, { w: number; h: number }>;
  transforms: Record<string, Record<string, { x: number; y: number; scale: number; rotate: number }>>;
}
const M = meta as Meta;

const NS = 'http://www.w3.org/2000/svg';
const SPRITE_ID = 'avatar-sprite';

/** Sisipkan sprite sekali (idempoten). */
function ensureSprite(): void {
  if (document.getElementById(SPRITE_ID)) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = spriteMarkup; // markup statis milik proyek ini, bukan masukan pengguna
  const svg = tpl.content.firstElementChild;
  if (!svg) return;
  svg.id = SPRITE_ID;
  svg.setAttribute('class', 'avatar-sprite');
  svg.setAttribute('aria-hidden', 'true');
  document.body.prepend(svg);
}

/** Cache simpul SVG per kombinasi hewan+aksesori; ukuran diatur CSS (kelas `avatar--*`), jadi tidak ikut kunci. */
const cache = new Map<string, SVGSVGElement>();

function build(spec: AvatarSpec): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  const animal = document.createElementNS(NS, 'use');
  animal.setAttribute('href', `#a-${spec.animal}`);
  svg.append(animal);
  const t = spec.accessory === 'none' ? undefined : M.transforms[spec.animal]?.[spec.accessory];
  const b = spec.accessory === 'none' ? undefined : M.box[spec.accessory];
  if (t && b) {
    const acc = document.createElementNS(NS, 'use');
    acc.setAttribute('href', `#x-${spec.accessory}`);
    acc.setAttribute('width', String(b.w));
    acc.setAttribute('height', String(b.h));
    acc.setAttribute('transform', `translate(${t.x} ${t.y}) rotate(${t.rotate}) scale(${t.scale}) translate(${-b.w / 2} ${-b.h / 2})`);
    svg.append(acc);
  }
  return svg;
}

function svgFor(spec: AvatarSpec): SVGSVGElement {
  const key = `${spec.animal}|${spec.accessory}`;
  let svg = cache.get(key);
  if (!svg) {
    svg = build(spec);
    cache.set(key, svg);
  }
  return svg.cloneNode(true) as SVGSVGElement;
}

/** Teks untuk pembaca layar, mis. "Kucing memakai Mahkota". */
export function avatarLabel(spec: AvatarSpec): string {
  return spec.accessory === 'none' ? ANIMAL_LABEL[spec.animal] : `${ANIMAL_LABEL[spec.animal]} memakai ${ACCESSORY_LABEL[spec.accessory]}`;
}

/** Ganti isi avatar yang sudah ada (tanpa membuat ulang elemen). */
export function setAvatar(el: HTMLElement, spec: AvatarSpec): void {
  const key = `${spec.animal}|${spec.accessory}`;
  if (el.dataset.avatar === key) return;
  el.dataset.avatar = key;
  el.replaceChildren(svgFor(spec));
  if (el.getAttribute('role') === 'img') el.setAttribute('aria-label', avatarLabel(spec));
}

/**
 * `label: true` = berdiri sendiri (role="img" + nama); bawaan dekoratif (aria-hidden) untuk avatar di samping nama teks.
 */
export function createAvatar(spec: AvatarSpec, size: AvatarSize = 'sm', label = false): HTMLSpanElement {
  ensureSprite();
  const el = h('span', { class: `avatar avatar--${size}`, ...(label ? { role: 'img' } : { 'aria-hidden': 'true' }) });
  setAvatar(el, spec);
  return el;
}
