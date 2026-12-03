/**
 * Tata letak avatar (murni, tanpa DOM): menerjemahkan `src/config/avatar-config.json` ke koordinat kanvas SVG 100 × 100.
 * Dipakai komponen Avatar, alat kalibrasi (calibrate.html), dan scripts/check-avatars.mjs, jadi rumusnya hanya di sini.
 *
 * Satuan di berkas pengaturan:
 *  - accessories[aksesori].animalShiftY : geser hewan + aksesori ke bawah, % ukuran avatar (positif = turun)
 *  - accessories[aksesori].animalScale  : skala hewan + aksesori (1 = tetap), terhadap pusat avatar
 *  - accessories[aksesori].size         : lebar aksesori, % lebar hewan (pada scale 1)
 *  - accessories[aksesori].rotate       : derajat, searah jarum jam
 *  - placement[hewan][aksesori].x / .y  : pusat aksesori relatif ke pusat hewan, % lebar hewan (x+ kanan, y+ bawah)
 *  - placement[hewan][aksesori].scale   : opsional, pengali `size` (bawaan 1)
 *  - placement[hewan][aksesori].animalShiftY : opsional, menimpa animalShiftY aksesori untuk kombinasi ini saja
 *    (mis. kepala kucing lebih pendek, jadi dengan aksesori perlu turun lebih sedikit supaya tetap di tengah)
 * Lebar hewan = ANIMAL_W satuan kanvas (64% ukuran avatar) untuk semua hewan; pusat kotak ketat hewan = pusat avatar.
 */
import type { AccessoryId, AnimalId } from '../../game/avatar';

export const CANVAS = 100;
/** Lebar hewan di kanvas (sama dengan ANIMAL_WIDTH di scripts/build-avatars.mjs). */
export const ANIMAL_W = 64;

export type WornAccessory = Exclude<AccessoryId, 'none'>;

export interface AccessorySettings {
  size: number;
  rotate: number;
  animalShiftY: number;
  animalScale: number;
}

export interface Placement {
  x: number;
  y: number;
  scale?: number;
  animalShiftY?: number;
}

export interface AvatarConfig {
  accessories: Record<WornAccessory, AccessorySettings>;
  placement: Record<AnimalId, Record<WornAccessory, Placement>>;
}

/** Ukuran symbol aksesori di sprite (avatars.meta.json → box). */
export type AccessoryBoxes = Record<string, { w: number; h: number }>;

export const NO_SHIFT = { y: 0, scale: 1 } as const;

/**
 * Penyesuaian hewan (geser Y %, skala) untuk aksesori ini; tanpa aksesori = tepat di tengah. Geser Y bisa ditimpa per
 * kombinasi lewat `placement[hewan][aksesori].animalShiftY`.
 */
export function animalShift(cfg: AvatarConfig, accessory: AccessoryId, animal?: AnimalId): { y: number; scale: number } {
  if (accessory === 'none') return NO_SHIFT;
  const a = cfg.accessories[accessory];
  if (!a) return NO_SHIFT;
  const own = animal ? cfg.placement[animal]?.[accessory]?.animalShiftY : undefined;
  return { y: own ?? a.animalShiftY, scale: a.animalScale };
}

/** Atribut `transform` <use> aksesori di kanvas (sebelum penyesuaian hewan); null bila tanpa aksesori / tidak dikenal. */
export function accessoryTransform(cfg: AvatarConfig, boxes: AccessoryBoxes, animal: AnimalId, accessory: AccessoryId): { transform: string; w: number; h: number } | null {
  if (accessory === 'none') return null;
  const a = cfg.accessories[accessory];
  const p = cfg.placement[animal]?.[accessory];
  const b = boxes[accessory];
  if (!a || !p || !b) return null;
  const unit = ANIMAL_W / 100;
  const cx = CANVAS / 2 + p.x * unit;
  const cy = CANVAS / 2 + p.y * unit;
  const k = (a.size * unit * (p.scale ?? 1)) / b.w;
  const r = (n: number): number => Math.round(n * 10000) / 10000;
  return {
    transform: `translate(${r(cx)} ${r(cy)}) rotate(${a.rotate}) scale(${r(k)}) translate(${r(-b.w / 2)} ${r(-b.h / 2)})`,
    w: b.w,
    h: b.h,
  };
}

/** Transformasi penyesuaian hewan dalam atribut SVG (setara CSS translateY(y%) scale(s) terhadap pusat). */
export const shiftTransform = (s: { y: number; scale: number }): string => `translate(0 ${s.y}) translate(50 50) scale(${s.scale}) translate(-50 -50)`;
