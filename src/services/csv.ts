/**
 * Ekspor hasil ke CSV di sisi klien (tanpa server). Fungsi murni (`resultsCsv`, `csvCell`, `resultsFileName`) bisa dites
 * tanpa DOM; `downloadCsv` membuat Blob + tautan unduh sementara.
 */

export interface CsvResultRow {
  rank: number;
  name: string;
  score: number;
}

/** Penanda urutan byte UTF-8: tanpa ini Excel (Windows) membaca huruf non-ASCII sebagai karakter acak. */
export const CSV_BOM = '﻿';

/**
 * Satu sel CSV. Teks yang diawali = + - @ (atau tab/CR) diawali tanda kutip tunggal supaya tidak dijalankan sebagai
 * rumus oleh spreadsheet (formula injection). Sel berisi koma, kutip, atau baris baru dibungkus kutip ganda dan kutip
 * di dalamnya digandakan. Angka ditulis apa adanya (tanpa pemisah ribuan).
 */
export function csvCell(value: string | number): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let s = value;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Isi CSV hasil: Peringkat, Nama, Skor (skor mentah). Baris dipisah CRLF (standar RFC 4180, cocok untuk Excel). */
export function resultsCsv(rows: readonly CsvResultRow[]): string {
  const lines = [['Peringkat', 'Nama', 'Skor'], ...rows.map((r) => [r.rank, r.name, r.score])];
  return lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** hasil-berat-mana-YYYY-MM-DD.csv (tanggal lokal perangkat guru). */
export function resultsFileName(date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `hasil-berat-mana-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.csv`;
}

/** Unduh teks CSV sebagai berkas (BOM UTF-8 ditambahkan di sini). */
export function downloadCsv(fileName: string, csv: string): void {
  const blob = new Blob([CSV_BOM, csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  // beri waktu browser memulai unduhan sebelum URL dilepas
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
