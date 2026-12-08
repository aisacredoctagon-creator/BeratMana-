import { describe, expect, it } from 'vitest';
import { QTYPES, ROOM } from '../config/difficulty';
import { DEFAULT_SETTINGS, canonicalSettings, durationLabel, isValidSettings, sanitizeSettings, settingsSummaryLines } from './settings';

describe('pengaturan ruangan', () => {
  it('bawaan: Medium, Penjumlahan + Perkalian, 2 menit', () => {
    expect(sanitizeSettings(null)).toEqual({ difficulty: 'medium', types: ['add', 'mul'], duration: 120 });
    expect(DEFAULT_SETTINGS.duration).toBe(ROOM.defaultDuration);
  });

  it('durasi 1/2/3/5 menit', () => {
    expect(ROOM.durations).toEqual([60, 120, 180, 300]);
    expect(ROOM.durations.map(durationLabel)).toEqual(['1 menit', '2 menit', '3 menit', '5 menit']);
  });

  it('ringkasan: dua baris, nama jenis soal selalu lengkap (tidak disingkat)', () => {
    expect(settingsSummaryLines({ difficulty: 'hard', types: ['mul'], duration: 180 })).toEqual(['Hard • 3 menit', 'Perkalian']);
    expect(settingsSummaryLines({ difficulty: 'easy', types: ['add', 'mul', 'div', 'fraction'], duration: 60 })).toEqual([
      'Easy • 1 menit',
      'Penjumlahan, Perkalian, Pembagian, Pecahan',
    ]);
    expect(settingsSummaryLines({ difficulty: 'easy', types: [...QTYPES], duration: 60 })[1]).toBe(
      'Penjumlahan, Pengurangan, Perkalian, Pembagian, Pecahan, Desimal',
    );
  });

  it('sanitize: nilai asing jatuh ke bawaan; urutan dibakukan; duplikat dibuang', () => {
    expect(sanitizeSettings({ difficulty: 'super', types: ['x'], duration: 7 })).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ types: ['div', 'add', 'add', 'zzz'] }).types).toEqual(['add', 'div']);
    expect(sanitizeSettings({ types: [] }).types).toEqual(DEFAULT_SETTINGS.types);
  });

  it('sanitize: data lama (qtype tunggal / mix / types[]) dipetakan', () => {
    expect(sanitizeSettings({ difficulty: 'hard', qtype: 'div' })).toMatchObject({ difficulty: 'hard', types: ['div'] });
    expect(sanitizeSettings({ qtype: 'mix' }).types).toEqual([...QTYPES]);
    expect(sanitizeSettings({ types: ['mul', 'add'] }).types).toEqual(['add', 'mul']);
  });

  it('validasi server ketat: hanya nilai yang dikenal, tidak kosong, tanpa duplikat', () => {
    expect(isValidSettings({ difficulty: 'easy', types: ['add'], duration: 60 })).toBe(true);
    expect(isValidSettings({ difficulty: 'easy', types: ['add', 'fraction', 'decimal'], duration: 60 })).toBe(true);
    expect(isValidSettings({ difficulty: 'easy', types: ['add'], duration: 61 })).toBe(false);
    expect(isValidSettings({ difficulty: 'easy', duration: 60 })).toBe(false);
    expect(isValidSettings({ difficulty: 'easy', types: [], duration: 60 })).toBe(false);
    expect(isValidSettings({ difficulty: 'easy', types: ['add', 'add'], duration: 60 })).toBe(false);
    expect(isValidSettings({ difficulty: 'easy', types: ['mix'], duration: 60 })).toBe(false);
    expect(isValidSettings({ difficulty: 'easy', qtype: 'add', duration: 60 })).toBe(false);
    expect(isValidSettings(null)).toBe(false);
  });

  it('canonicalSettings: urutan tipe dibakukan (klien dan server memakai daftar yang sama)', () => {
    expect(canonicalSettings({ difficulty: 'easy', types: ['decimal', 'add'], duration: 60 }).types).toEqual(['add', 'decimal']);
  });
});
