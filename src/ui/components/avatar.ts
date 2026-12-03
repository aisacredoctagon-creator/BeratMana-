/**
 * Avatar siswa: SATU komponen untuk semua tempat (ruang tunggu + pemilih karakter, lobi guru, papan skor, podium, daftar
 * hasil). Gambar dari sprite `avatars.sprite.svg` (disisipkan sekali) lewat <use>; tata letak dari `avatars.meta.json`
 * (dibangun scripts/build-avatars.mjs). Semua dalam kanvas 100 × 100 = persen dari ukuran avatar, jadi hasilnya identik
 * dari 32px sampai lingkaran besar:
 *  - hewan: kotak ketatnya tepat di tengah (tanpa aksesori = geser 0, skala 1);
 *  - aksesori: ditempatkan relatif terhadap hewan, per kombinasi hewan × aksesori (`transforms`);
 *  - penyesuaian hewan per aksesori (`fit`: geser Y dalam %, skala) dikenakan ke hewan + aksesori sekaligus supaya
 *    keduanya muat utuh di lingkaran. Diterapkan lewat CSS transform (`.avatar__fig`) agar pergantian bertransisi halus.
 * Lihat DESIGN.md §4.19.
 */
import meta from '../../assets/avatar/avatars.meta.json';
import spriteMarkup from '../../assets/avatar/avatars.sprite.svg?raw';
import { ACCESSORY_LABEL, ANIMAL_LABEL } from '../../game/avatar';
import type { AccessoryId, AnimalId, AvatarSpec } from '../../game/avatar';
import { h } from '../dom';

export type AvatarSize = 'xs' | 'sm' | 'thumb' | 'lg' | 'hero';

/** Masukan komponen: aksesori opsional (bawaan "none"). */
export interface AvatarInput {
  animal: AnimalId;
  accessory?: AccessoryId;
}

interface Meta {
  box: Record<string, { w: number; h: number }>;
  transforms: Record<string, Record<string, { x: number; y: number; scale: number; rotate: number }>>;
  fit: Record<string, { y: number; scale: number }>;
}
const M = meta as Meta;
const NO_FIT = { y: 0, scale: 1 };

const NS = 'http://www.w3.org/2000/svg';
const SPRITE_ID = 'avatar-sprite';
const CANVAS = '100';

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

const specOf = (i: AvatarInput): AvatarSpec => ({ animal: i.animal, accessory: i.accessory ?? 'none' });

/** Kerangka tetap: <svg> > <g.avatar__fig> > hewan (+ aksesori). Dibuat sekali per elemen avatar. */
function skeleton(): { svg: SVGSVGElement; fig: SVGGElement; animal: SVGUseElement } {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${CANVAS} ${CANVAS}`);
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  const fig = document.createElementNS(NS, 'g');
  fig.setAttribute('class', 'avatar__fig');
  const animal = document.createElementNS(NS, 'use');
  animal.setAttribute('width', CANVAS);
  animal.setAttribute('height', CANVAS);
  fig.append(animal);
  svg.append(fig);
  return { svg, fig, animal };
}

/** Isi kerangka sesuai spec: id hewan, aksesori (atau tanpa), dan penyesuaian hewan dalam persen. */
function paint(svg: SVGSVGElement, spec: AvatarSpec): void {
  const fig = svg.querySelector<SVGGElement>('.avatar__fig');
  const animal = fig?.querySelector<SVGUseElement>('use');
  if (!fig || !animal) return;
  animal.setAttribute('href', `#a-${spec.animal}`);
  fig.querySelector('.avatar__acc')?.remove();
  const t = spec.accessory === 'none' ? undefined : M.transforms[spec.animal]?.[spec.accessory];
  const b = spec.accessory === 'none' ? undefined : M.box[spec.accessory];
  if (t && b) {
    const acc = document.createElementNS(NS, 'use');
    acc.setAttribute('class', 'avatar__acc');
    acc.setAttribute('href', `#x-${spec.accessory}`);
    acc.setAttribute('width', String(b.w));
    acc.setAttribute('height', String(b.h));
    acc.setAttribute('transform', `translate(${t.x} ${t.y}) rotate(${t.rotate}) scale(${t.scale}) translate(${-b.w / 2} ${-b.h / 2})`);
    fig.append(acc);
  }
  const fit = (t && b ? M.fit[spec.accessory] : undefined) ?? NO_FIT;
  fig.style.setProperty('--avatar-fig-y', `${fit.y}%`);
  fig.style.setProperty('--avatar-fig-scale', String(fit.scale));
}

/** Teks untuk pembaca layar, mis. "Kucing memakai Mahkota". */
export function avatarLabel(spec: AvatarSpec): string {
  return spec.accessory === 'none' ? ANIMAL_LABEL[spec.animal] : `${ANIMAL_LABEL[spec.animal]} memakai ${ACCESSORY_LABEL[spec.accessory]}`;
}

/** Ganti isi avatar yang sudah ada di tempat (elemen dan <svg> tetap, jadi tidak ada loncatan tata letak). */
export function setAvatar(el: HTMLElement, input: AvatarInput): void {
  const spec = specOf(input);
  const key = `${spec.animal}|${spec.accessory}`;
  if (el.dataset.avatar === key) return;
  el.dataset.avatar = key;
  let svg = el.querySelector<SVGSVGElement>(':scope > svg');
  if (!svg) {
    svg = skeleton().svg;
    el.replaceChildren(svg);
  }
  paint(svg, spec);
  if (el.getAttribute('role') === 'img') el.setAttribute('aria-label', avatarLabel(spec));
}

/**
 * Avatar dengan ukuran token (`avatar--{size}`). `label: true` = berdiri sendiri (role="img" + nama); bawaan dekoratif
 * (aria-hidden) untuk avatar di samping nama teks.
 */
export function createAvatar(input: AvatarInput, size: AvatarSize = 'sm', label = false): HTMLSpanElement {
  ensureSprite();
  const el = h('span', { class: `avatar avatar--${size}`, ...(label ? { role: 'img' } : { 'aria-hidden': 'true' }) });
  setAvatar(el, input);
  return el;
}
