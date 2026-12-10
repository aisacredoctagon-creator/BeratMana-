# CLAUDE.md — Berat Mana?

Kuis kelas berbasis ruangan (guru membuat ruangan, siswa bergabung). Klien: Vite + TypeScript strict + CSS, tanpa framework. Server ruangan: TypeScript + WebSocket (adaptor Node dan Cloudflare). UI berbahasa Indonesia.

## Aturan UI (WAJIB)
**Semua UI baru wajib memakai token di `src/styles/tokens.css` dan komponen di `DESIGN.md`. Dilarang hardcode warna atau ukuran.**

- Sumber kebenaran visual: frame Figma `Html → Body` (node `17:248`; tautan file tidak dicantumkan karena repo publik). Bila ada perbedaan, Figma menang; catat keputusan turunan di `DESIGN.md` §10.
- Warna, ukuran (px/rem/vw/dvh/…), durasi, z-index, bobot/tinggi baris/tracking font: hanya lewat variabel `--*` dari `tokens.css`. Ukuran desain = `calc(N * var(--u))`.
- Butuh nilai baru? Tambahkan token di `tokens.css` dulu (tandai "turunan" bila tidak dari Figma) dan dokumentasikan di `DESIGN.md`.
- Pakai/komposisikan komponen yang ada (`src/ui/components/`, `src/styles/components/`). Jangan membuat gaya tombol/kartu/pil baru di luar sana.
- Tombol: semua memakai `--radius-button`; tombol 3D wajib mengompensasi kedalaman bayangannya dengan `margin-block-end` (`--_depth`, lihat DESIGN.md §4) — jangan menambal jarak per layar.
- Wajib: area sentuh ≥ 48px, kontras teks ≥ 4,5:1. Feedback jawaban memakai overlay warna pada jawaban yang dipilih, tanpa ikon. State salah: overlay merah pada jawaban yang dipilih, sisi benar di-fade out (tanpa overlay hijau). State benar: overlay hijau pada jawaban yang dipilih. Isyarat nonvisual (aria-live, gerak, SFX, haptic) wajib menyertai. Hormati `prefers-reduced-motion`, animasi hanya `transform`/`opacity`.
- `npm run lint:tokens` harus lulus (ikut `npm test` dan `npm run build`).
- Selalu cek padding dan spacing untuk kerapian, dan optimalkan supaya ringan dimainkan serta responsif di berbagai jenis perangkat/platform.

## Deploy (GitHub Pages)
- **Push ke `main` = deploy ke produksi** (https://aisacredoctagon-creator.github.io/BeratMana-/). Jalankan `npm run build` dan `npm test` sebelum push.
- Jangan commit `.env`, `references/`, `feedback/`, atau `asset/` (MP3 sumber musik) (repo publik; sudah di `.gitignore`).
- Semua path aset memakai `import.meta.env.BASE_URL` (atau `%BASE_URL%` di `index.html`); jangan tulis path absolut `/…` atau `./…` di kode.
- Nama repo adalah **`BeratMana-`** (dengan tanda hubung); itu ikut di `base` (`vite.config.ts`), URL, dan tag Open Graph.
- Cek setelah deploy: `node scripts/visual/deploy-check.mjs` (set `APP_URL` ke URL produksi).

## Perintah
- `npm run dev:all` (server ruangan :8787 + Vite :5173; atau `npm run server` + `npm run dev`) · `npm run build` (lint token + tsc klien/server/Worker + vite) · `npm run build:root` (base `/`) · `npm test` (lint token + vitest, termasuk tes ruangan dan integrasi WebSocket) · `npm run typecheck`
- Server internal: `npm run build:root && npm start` (`PORT`, `HOST`, `STATIC_DIR`). Cloudflare: `npm run cf:dev` / `npm run cf:deploy` (butuh `wrangler login` oleh pemilik akun).
- Avatar siswa (hewan + aksesori, Fluent Emoji Flat): `node scripts/build-avatars.mjs` (SVG mentah di `assets/avatar/src/`; keluaran `src/assets/avatar/avatars.sprite.svg` + `avatars.meta.json`), `npm run check:avatars` (ikut `npm test`; `--sheet` untuk lembar kontak). Posisi aksesori/geser hewan: `src/config/avatar-config.json`, disetel dengan alat dev `/BeratMana-/calibrate.html` (tidak ikut build). Lihat README, "Karakter siswa (avatar)", dan CREDITS.md.
- Objek jungkat-jungkit: `FLUENT_DIR=<clone fluentui-emoji> node scripts/build-objects.mjs` (lihat README, "Menambah atau mengganti objek"). Penumpu/tanah/awan = SVG inline di `src/ui/components/seesaw-art.ts` (tanpa aset).
- Musik latar: `npm run audio:build` (butuh ffmpeg) mengolah MP3 sumber di `asset/` (tidak di-commit) → `src/assets/audio/bgm-{menu,game}.{ogg,m4a,json}` (di-commit). Pemutar + aturan transisi: `src/services/music.ts`. Dengarkan di `/BeratMana-/sound-test` (dev saja). Lihat README "Audio".
- Satu tes: `npx vitest run src/game/settings.test.ts` (atau `-t "nama tes"`); `npm run test:watch` untuk mode pantau. Skrip e2e lain: `e2e:stage`, `e2e:resilience`, `e2e:load`.
- Debug layar: buka `/BeratMana-/?debug` (dev saja; `src/debug/debug-jump.ts`) untuk melompat ke layar G1–G5 / S1–S6 dengan ruangan dan bot siswa tiruan. Server dev mati tiap sesi baru: nyalakan ulang `dev` dan `room-server` dari `.claude/launch.json`.
- Verifikasi: `npm run e2e` (butuh `npm run dev:all` berjalan + Chrome; 1 guru + 3 siswa, ±3 menit), `node scripts/visual/shot.mjs <nama> <lebar> <tinggi> <skenario>` untuk screenshot piksel-akurat ke `.shots/`. Setelah mengubah UI, tangkap layar di 1280×992 dan 360×740 dan bandingkan dengan `references/Figma_17-248_game.png` (berkas lokal, tidak di-commit; ambil ulang dari Figma `17:248` bila tidak ada).

## Arsitektur singkat
- `src/config/` — `difficulty.ts` (DIFFICULTY_CONFIG, semua tuning), `items.ts` (benda).
- `src/generator/` — pembuat soal murni (tanpa DOM), aritmetika rasional eksak, tes Vitest.
- `src/generator/sequence.ts` — urutan soal ber-seed: soal ke-n sama untuk semua siswa; level dari nomor soal.
- `src/game/` — engine (skor, combo, `applyAnswer` dipakai klien DAN server; tanpa timer), settings (`RoomSettings`), `avatar.ts` (id hewan/aksesori + validasi, dipakai klien DAN server).
- `src/net/` — `protocol.ts` (tipe pesan bersama klien/server), `client.ts` (WebSocket + sambung ulang), `session-store.ts` (token guru/siswa).
- `src/services/` — storage, audio (Web Audio), haptics, clipboard.
- `src/ui/` — `host-controller.ts` (alur guru), `student-controller.ts` (alur siswa), `game-view.ts`, `screens/`, `components/` (pabrik DOM yang dapat dipakai ulang).
- `server/core/` — `room.ts`: logika ruangan bebas transport (status lobby → countdown → playing → ended, penilaian, peringkat, waktu). `server/node/` dan `server/cloudflare/` hanya adaptor tipis.
- `src/styles/` — `tokens.css` (satu-satunya sumber nilai), `components/`, `screens/`, `motion.css`.

## Konvensi
- Setiap perubahan UI dicatat sebagai baris `A<nomor>` baru di tabel keputusan `DESIGN.md` §10 (nomor berikutnya = terbesar + 1).
- Server adalah acuan: waktu, skor resmi, dan status ruangan hanya dari server. Klien boleh menilai lokal untuk umpan balik instan, lalu menyamakan diri dengan statistik server (`GameView.sync`). Aturan ruangan baru masuk ke `server/core/room.ts` (+ tes di `room.test.ts`), bukan ke adaptor.
- Pesan baru: tambahkan ke `Requests`/`Events` di `src/net/protocol.ts` dulu; teks error untuk pengguna di `ERROR_TEXT`.
- Kode ruangan tidak ditampilkan di UI mana pun dan tidak ada kolom input kode: siswa masuk hanya lewat link/QR `?room=KODE` (guru: QR + Salin Link). `#lobby-code` tersembunyi dipertahankan untuk skrip verifikasi/debug. Jangan menambahkan tampilan atau input kode kembali tanpa permintaan.
- Tidak ada mode nyawa, pilihan mode, maupun rekor pribadi; jangan menambahkannya kembali tanpa permintaan.
- Logika game tidak boleh menyentuh DOM; UI tidak boleh berisi aturan game.
- Komentar dan teks UI berbahasa Indonesia; identifier berbahasa Inggris.
