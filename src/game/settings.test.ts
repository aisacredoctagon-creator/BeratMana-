import { describe, expect, it } from 'vitest';
import { QCHOICES, QTYPES, ROOM, typesFor } from '../config/difficulty';
import { DEFAULT_SETTINGS, durationLabel, isValidSettings, sanitizeSettings, settingsSummary } from './settings';

describe('pengaturan ruangan', () => {
  it('bawaan: Medium, Campuran, 2 menit', () => {
    expect(sanitizeSettings(null)).toEqual({ difficulty: 'medium', qtype: 'mix', duration: 120 });
    expect(DEFAULT_SETTINGS.duration).toBe(ROOM.defaultDuration);
  });

  it('jenis soal: 6 tipe + Campuran; Campuran = keenam tipe', () => {
    expect(QCHOICES).toHaveLength(7);
    expect(typesFor('mix')).toEqual([...QTYPES]);
    expect(typesFor('fraction')).toEqual(['fraction']);
  });

  it('durasi 1/2/3/5 menit', () => {
    expect(ROOM.durations).toEqual([60, 120, 180, 300]);
    expect(ROOM.durations.map(durationLabel)).toEqual(['1 menit', '2 menit', '3 menit', '5 menit']);
  });

  it('ringkasan', () => {
    expect(settingsSummary({ difficulty: 'hard', qtype: 'mul', duration: 180 })).toBe('Hard • Perkalian • 3 menit');
    expect(settingsSummary({ difficulty: 'easy', qtype: 'mix', duration: 60 })).toBe('Easy • Campuran • 1 menit');
  });

  it('sanitize: nilai asing jatuh ke bawaan; data lama (types[]) dipetakan', () => {
    expect(sanitizeSettings({ difficulty: 'super', qtype: 'x', duration: 7 })).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ difficulty: 'hard', types: ['div'] })).toMatchObject({ difficulty: 'hard', qtype: 'div' });
    expect(sanitizeSettings({ types: ['add', 'mul'] }).qtype).toBe('mix');
  });

  it('validasi server ketat: hanya nilai yang dikenal', () => {
    expect(isValidSettings({ difficulty: 'easy', qtype: 'add', duration: 60 })).toBe(true);
    expect(isValidSettings({ difficulty: 'easy', qtype: 'add', duration: 61 })).toBe(false);
    expect(isValidSettings({ difficulty: 'easy', qtype: 'mix' })).toBe(false);
    expect(isValidSettings(null)).toBe(false);
  });
});
