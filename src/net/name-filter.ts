/**
 * Penyaring nama panggilan siswa (port dari Pacuan-Kuda lib/filter.js): membuang karakter aneh, membatasi panjang,
 * dan menolak kata kasar (termasuk yang disamarkan, mis. "b4ngs4t"). Murni, dipakai klien (pesan cepat) dan server (resmi).
 */

export const NAME_MAX = 15;

/** Kata kasar yang dicari di mana saja dalam nama (cukup panjang dan jarang jadi nama orang). */
const RUDE_ANYWHERE = [
  'anjing', 'bangsat', 'bajingan', 'kontol', 'memek', 'ngentot', 'jancok', 'jancuk',
  'pepek', 'keparat', 'brengsek', 'kampret', 'sialan', 'pelacur', 'lonte', 'jembut',
  'bokep', 'goblok', 'tolol', 'pantek', 'ngewe', 'perek', 'cabul', 'bejat',
  'fuck', 'shit', 'bitch', 'porn', 'nigga', 'nigger', 'asshole', 'bastard', 'pussy',
];

/** Kata pendek: hanya ditolak bila seluruh nama atau satu kata utuh sama persis (supaya "Basuki" tidak terblokir). */
const RUDE_WHOLE_WORD = [
  'asu', 'babi', 'tai', 'taik', 'cuk', 'ngentod', 'anjir', 'anjg', 'anjrit', 'bodoh', 'idiot',
  'bego', 'setan', 'iblis', 'sex', 'seks', 'ass', 'dick', 'cock', 'xxx', 'bgst', 'kntl',
  'mmk', 'jnck', 'sinting', 'gila', 'bacot', 'sampah',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', $: 's', '!': 'i' };

const squeeze = (t: string): string => t.replace(/(.)\1+/g, '$1'); // "anjiiing" → "anjing"

export function isRudeName(name: string): boolean {
  const norm = name.toLowerCase().replace(/[0134578@$!]/g, (c) => LEET[c] ?? c);
  const words = norm.split(/[^a-z]+/).filter(Boolean);
  const joined = norm.replace(/[^a-z]/g, '');
  const joinedShort = squeeze(joined);
  if (RUDE_WHOLE_WORD.some((k) => words.includes(k) || joined === k)) return true;
  return RUDE_ANYWHERE.some((k) => joined.includes(k) || joinedShort.includes(squeeze(k)));
}

/** Membersihkan nama mentah. Mengembalikan string (bisa kosong). */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const t = raw
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '') // kontrol / karakter tersembunyi
    .replace(/[<>&"'`\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(t).slice(0, NAME_MAX).join('').trim();
}
