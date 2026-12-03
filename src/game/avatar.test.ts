import { describe, expect, it } from 'vitest';
import meta from '../assets/avatar/avatars.meta.json';
import config from '../config/avatar-config.json';
import { ACCESSORY_IDS, ANIMAL_IDS, parseAvatar, randomAvatar, sameAvatar } from './avatar';

describe('avatar', () => {
  it('id sama dengan sprite hasil build-avatars dan avatar-config.json (8 hewan, 8 aksesori termasuk "none")', () => {
    expect(ANIMAL_IDS).toHaveLength(8);
    expect(ACCESSORY_IDS).toHaveLength(8);
    expect([...ANIMAL_IDS]).toEqual(meta.animals);
    expect(ACCESSORY_IDS.filter((a) => a !== 'none')).toEqual(meta.accessories);
    expect(Object.keys(config.accessories)).toEqual(meta.accessories);
    for (const a of ANIMAL_IDS) for (const x of meta.accessories) expect(config.placement[a as keyof typeof config.placement]).toHaveProperty(x);
  });

  it('tidak ada aksesori terlarang (kacamata/headphone)', () => {
    expect(ACCESSORY_IDS.join()).not.toMatch(/glass|headphone/);
  });

  it('parseAvatar menolak data tak sah', () => {
    expect(parseAvatar({ animal: 'cat', accessory: 'crown' })).toEqual({ animal: 'cat', accessory: 'crown' });
    for (const bad of [null, 1, 'cat', {}, { animal: 'cat' }, { animal: 'rabbit', accessory: 'none' }, { animal: 'cat', accessory: 'glasses' }]) expect(parseAvatar(bad)).toBeNull();
  });

  it('randomAvatar selalu sah dan menjangkau semua nilai', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const a = randomAvatar();
      expect(parseAvatar(a)).not.toBeNull();
      seen.add(a.animal).add(a.accessory);
    }
    expect(seen.size).toBe(16);
    expect(randomAvatar(() => 0.999999)).toEqual({ animal: 'koala', accessory: 'flower' });
    expect(sameAvatar({ animal: 'cat', accessory: 'none' }, { animal: 'cat', accessory: 'none' })).toBe(true);
  });
});
