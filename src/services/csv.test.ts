import { describe, expect, it } from 'vitest';
import { csvCell, resultsCsv, resultsFileName } from './csv';

describe('csvCell', () => {
  it('teks biasa dan angka apa adanya (tanpa pemisah ribuan)', () => {
    expect(csvCell('Ani')).toBe('Ani');
    expect(csvCell(12345678)).toBe('12345678');
    expect(csvCell(0)).toBe('0');
  });

  it('koma, kutip, dan baris baru dibungkus kutip ganda', () => {
    expect(csvCell('Budi, S.')).toBe('"Budi, S."');
    expect(csvCell('Si "Kancil"')).toBe('"Si ""Kancil"""');
    expect(csvCell('baris\nbaru')).toBe('"baris\nbaru"');
    expect(csvCell('cr\rlf')).toBe('"cr\rlf"');
  });

  it('menetralkan awalan rumus = + - @ (dan tab/CR) dengan kutip tunggal', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+62812')).toBe("'+62812");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tx')).toBe("'\tx");
    expect(csvCell('=HYPERLINK("x","y")')).toBe('"\'=HYPERLINK(""x"",""y"")"');
  });

  it('angka negatif tidak dianggap rumus', () => {
    expect(csvCell(-5)).toBe('-5');
  });
});

describe('resultsCsv', () => {
  it('header + baris urut peringkat, CRLF, skor mentah', () => {
    const csv = resultsCsv([
      { rank: 1, name: 'Ani', score: 12345678 },
      { rank: 2, name: 'Budi, S.', score: 900 },
      { rank: 2, name: '=cmd', score: 900 },
    ]);
    expect(csv).toBe("Peringkat,Nama,Skor\r\n1,Ani,12345678\r\n2,\"Budi, S.\",900\r\n2,'=cmd,900\r\n");
  });

  it('tanpa peserta: hanya header', () => {
    expect(resultsCsv([])).toBe('Peringkat,Nama,Skor\r\n');
  });
});

describe('resultsFileName', () => {
  it('memakai tanggal lokal YYYY-MM-DD', () => {
    expect(resultsFileName(new Date(2026, 0, 5, 23, 59))).toBe('hasil-berat-mana-2026-01-05.csv');
    expect(resultsFileName(new Date(2026, 11, 4))).toBe('hasil-berat-mana-2026-12-04.csv');
  });
});
