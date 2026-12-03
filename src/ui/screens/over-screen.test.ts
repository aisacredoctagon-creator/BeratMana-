import { describe, expect, it } from 'vitest';
import { OVER_TITLE } from './over-screen';

describe('panel akhir siswa', () => {
  it('judul sesuai alasan selesai', () => {
    expect(OVER_TITLE.time).toBe('Waktu Habis!');
    expect(OVER_TITLE.host).toBe('Permainan Selesai');
    expect(OVER_TITLE['all-left']).toBe('Permainan Selesai');
  });
});
