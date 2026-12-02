/*
 * Karakter siswa: hanya dua parameter, `animal` (8 pilihan) dan `accessory` (8 pilihan, termasuk "none").
 * Murni data (tanpa DOM) supaya dipakai bersama klien dan server. Id harus sama dengan sprite
 * (`src/assets/avatar/avatars.sprite.svg`, dibangun oleh `scripts/build-avatars.mjs`).
 */

export const ANIMAL_IDS = ['cat', 'dog', 'bear', 'panda', 'tiger', 'monkey', 'pig', 'koala'] as const;
export const ACCESSORY_IDS = ['none', 'graduation-cap', 'crown', 'top-hat', 'billed-cap', 'womans-hat', 'ribbon', 'flower'] as const;

export type AnimalId = (typeof ANIMAL_IDS)[number];
export type AccessoryId = (typeof ACCESSORY_IDS)[number];

/** Dua id pendek; inilah satu-satunya yang dikirim lewat jaringan. */
export interface AvatarSpec {
  animal: AnimalId;
  accessory: AccessoryId;
}

export const ANIMAL_LABEL: Record<AnimalId, string> = {
  cat: 'Kucing',
  dog: 'Anjing',
  bear: 'Beruang',
  panda: 'Panda',
  tiger: 'Harimau',
  monkey: 'Monyet',
  pig: 'Babi',
  koala: 'Koala',
};

export const ACCESSORY_LABEL: Record<AccessoryId, string> = {
  none: 'Tanpa aksesori',
  'graduation-cap': 'Topi wisuda',
  crown: 'Mahkota',
  'top-hat': 'Topi tinggi',
  'billed-cap': 'Topi baseball',
  'womans-hat': 'Topi wanita',
  ribbon: 'Pita',
  flower: 'Bunga',
};

export const isAnimalId = (v: unknown): v is AnimalId => typeof v === 'string' && (ANIMAL_IDS as readonly string[]).includes(v);
export const isAccessoryId = (v: unknown): v is AccessoryId => typeof v === 'string' && (ACCESSORY_IDS as readonly string[]).includes(v);

/** Baca avatar dari data tak tepercaya (jaringan / localStorage); null bila tidak sah. */
export function parseAvatar(v: unknown): AvatarSpec | null {
  if (typeof v !== 'object' || v === null) return null;
  const { animal, accessory } = v as Record<string, unknown>;
  return isAnimalId(animal) && isAccessoryId(accessory) ? { animal, accessory } : null;
}

/** Avatar acak: siswa tidak pernah masuk tanpa karakter. */
export function randomAvatar(rng: () => number = Math.random): AvatarSpec {
  const pick = <T>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(rng() * list.length))] as T;
  return { animal: pick(ANIMAL_IDS), accessory: pick(ACCESSORY_IDS) };
}

export const sameAvatar = (a: AvatarSpec, b: AvatarSpec): boolean => a.animal === b.animal && a.accessory === b.accessory;
