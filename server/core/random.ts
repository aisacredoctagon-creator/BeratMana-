/**
 * Acak kriptografis lewat Web Crypto (tersedia di Node 18+ dan Cloudflare Workers), jadi inti server tidak
 * bergantung pada modul Node.
 */
import { CODE_ALPHABET, CODE_LENGTH } from '../../src/net/protocol';

/** Web Crypto global (tipe minimal supaya berlaku di Node maupun Workers tanpa lib DOM). */
const webCrypto = (globalThis as unknown as { crypto: { getRandomValues<T extends Uint8Array | Uint32Array>(a: T): T } }).crypto;

const bytes = (n: number): Uint8Array => webCrypto.getRandomValues(new Uint8Array(n));

/** Token rahasia (hex 24 karakter) untuk guru dan sambung ulang siswa. */
export function token(): string {
  return Array.from(bytes(12), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Kode ruangan 6 karakter. `taken` dipakai untuk menghindari kode yang sedang aktif. */
export function roomCode(taken: (code: string) => boolean = () => false): string {
  for (let i = 0; i < 1000; i++) {
    const code = Array.from(bytes(CODE_LENGTH), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
    if (!taken(code)) return code;
  }
  throw new Error('Gagal membuat kode ruangan');
}

/** Seed 32-bit untuk urutan soal satu ronde. */
export function seed(): number {
  return webCrypto.getRandomValues(new Uint32Array(1))[0] as number;
}

/** Perbandingan string waktu-konstan (mencegah tebak token lewat waktu respons). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
