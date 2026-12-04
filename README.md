# Berat Mana?

Kuis hitung cepat untuk kelas. Dua benda di jungkat-jungkit, masing-masing diberi **hitungan**. **Berat = hasil hitungan, bukan ukuran gambar.** Tekan tombol biru (panah kiri) bila sisi kiri lebih berat, tombol merah (panah kanan) bila sisi kanan.

**Mode ruangan:** guru membuat ruangan, siswa bergabung lewat QR, link, atau kode, semua mengerjakan urutan soal yang sama dalam satu waktu bersama, dan skor masuk ke layar guru secara langsung.

Klien: Vite + TypeScript (strict) tanpa framework. UI dibangun dari komponen DOM + CSS bertoken (design system dari Figma, lihat [DESIGN.md](DESIGN.md)), animasi hanya `transform`/`opacity`, audio disintesis dengan Web Audio API (tanpa file audio). Server ruangan: TypeScript, WebSocket polos, satu logika ruangan dengan dua adaptor (Node dan Cloudflare).

## Menjalankan secara lokal

Butuh Node.js 20+.

```bash
npm install
npm run dev:all    # server ruangan (port 8787) + dev server (http://localhost:5173/BeratMana-/)
```

Atau di dua terminal: `npm run server` lalu `npm run dev`. Dev server meneruskan `/api` dan `/ws` ke server ruangan, jadi cukup buka satu alamat.

- **Guru:** buka `http://localhost:5173/BeratMana-/`.
- **Siswa di komputer yang sama:** buka link dari lobi di tab lain. Sesi siswa tersimpan per tab, jadi beberapa tab = beberapa siswa.
- **Siswa di HP (WiFi yang sama):** lobi otomatis memakai IP LAN komputer guru pada QR dan link (`http://192.168.x.x:5173/BeratMana-/?room=KODE`). Izinkan Node.js di firewall bila HP tidak bisa membukanya.

| Perintah | Fungsi |
| --- | --- |
| `npm run dev:all` | server ruangan + dev server sekaligus |
| `npm run server` | server ruangan saja (Node, hot reload, port `PORT` atau 8787) |
| `npm run dev` | dev server klien (hot reload) |
| `npm run build` | lint token + cek tipe (klien, server, Worker) + build ke `dist/` dengan base `/BeratMana-/` |
| `npm run build:root` | sama, dengan base `/` (untuk Cloudflare dan server internal) |
| `npm start` | server ruangan + menyajikan `dist/` (produksi di server internal) |
| `npm test` | lint token + seluruh unit test, termasuk tes ruangan dan tes integrasi WebSocket (1 guru + 3 siswa) |
| `npm run e2e` | uji end-to-end di Chrome headless: 1 guru + 3 siswa + tampilan gameplay (jalankan `npm run dev:all` dulu; ±3 menit) |
| `npm run e2e:stage` | papan skor live + podium (guru dan siswa) dengan 8 siswa, di 4 lebar layar |
| `npm run e2e:resilience` | refresh/putus siswa dan guru, ambil alih nama, pesan error (kode salah, nama kembar, sudah mulai) |
| `npm run e2e:load` | simulasi kelas penuh: 1 guru + 30 siswa (1 browser + 29 bot): frekuensi pesan, kelancaran, tata letak lobi |
| `npm run audit` | audit tata letak semua layar di 360/768/1280/1920: overflow, teks terpotong, tumpang tindih, target sentuh, skala 4px |
| `npm run bots -- KODE` | 30 bot siswa untuk uji beban/demo (lihat *Bot siswa*) |
| `npm run cf:dev` / `npm run cf:deploy` | Worker Cloudflare lokal / deploy |
| `npm run typecheck` | hanya cek tipe |

### Panel debug (dev saja)

Buka `http://localhost:5173/BeratMana-/?debug` (atau tekan ` di dev server) untuk lompat ke state layar mana pun dengan kode G1–G5 (guru) dan S1–S6 (siswa), misalnya G4b = papan skor saat bermain, S3c = jawaban salah. Panel menjalankan alur asli secara otomatis (klik tombol + guru/siswa tiruan lewat WebSocket), jadi state yang tampil sungguhan. Umpan balik jawaban dan combo (S3b–S3d) **dibekukan** supaya bisa diamati; tombol **Lanjutkan** melepasnya. Selama dan setelah lompat, panel mengecil jadi tombol "Debug" di pojok kiri bawah. Kode: [`src/debug/debug-jump.ts`](src/debug/debug-jump.ts); tidak ikut build produksi.

## Alur guru dan siswa

**Guru**

1. Beranda berisi tombol **Buat Ruangan** dan tombol sekunder **Ikut Ruangan** (membuka form gabung siswa, sama dengan link `?join`).
2. **Buat Ruangan** langsung membuka lobi: kode ruangan besar, QR, **Salin Link**, dan kisi avatar + nama siswa yang masuk secara langsung. Soal awalnya belum diatur.
3. **Atur** (bagian "Soal:") membuka pop-up **Atur Permainan**: **Tingkat kesulitan** (Easy / Medium / Hard), **Jenis soal** (centang satu atau lebih: Penjumlahan, Pengurangan, Perkalian, Pembagian, Pecahan, Desimal; bila lebih dari satu, soal diacak di antara jenis yang dicentang), dan **Durasi** (1 / 2 / 3 / 5 menit), lalu **Simpan**. Pilihan awal = pengaturan terakhir guru; ringkasannya tampil di lobi dan bisa diubah lewat tombol pensil selama belum mulai. **Mulai** aktif setelah soal diatur dan ada minimal satu siswa. **Keluar** menutup ruangan (dengan konfirmasi).
4. Setelah hitung mundur 3 detik, layar guru hanya menampilkan **papan skor live** (semua siswa dengan avatar, nama, dan skor, bisa di-scroll; peringkat 1–3 emas/perak/perunggu; baris meluncur halus saat peringkat bertukar dengan kilau dan lencana ▲/▼), ikon jam + sisa waktu, dan tombol kecil **Akhiri** yang menghentikan permainan kapan saja.
5. Layar hasil menampilkan **podium** (juara 1 di tengah, 2 kiri, 3 kanan) dan daftar peringkat 4 dst., dengan pilihan **Main Lagi** (kembali ke lobi dengan kode dan pengaturan soal yang sama; siswa tetap di ruangan) atau **Tutup Ruangan**.

Token guru disimpan di `localStorage` (`bm:host`): refresh halaman guru kembali ke ruangan yang sama.

**Siswa**

1. Pindai QR atau buka link (`?room=KODE` mengisi kode otomatis), atau buka `?join` dan ketik kode.
2. Isi **nama panggilan** lalu **Gabung**. Pesan error tampil di kolomnya: kode tidak ditemukan, permainan sudah dimulai, nama sudah dipakai (tidak membedakan huruf besar/kecil), atau nama tidak pantas.
3. Ruang tunggu: siswa langsung mendapat karakter acak (hewan + aksesori di atas kepala) dan boleh menggantinya lewat tab **Hewan** (8 pilihan) dan **Aksesori** (tanpa aksesori + 7), lengkap dengan kode ruangan, sapaan, teman yang sudah masuk, dan Cara Main. Karakter terakhir disimpan di perangkat (`localStorage` `bm:avatar`) sebagai bawaan saat masuk ruangan berikutnya, dan terkunci begitu guru menekan Mulai. Lalu hitung mundur.
4. Bermain dengan urutan soal yang sama dengan teman sekelas, dengan kecepatan masing-masing. Tombol menu (`P`/`Esc`) berisi Musik, SFX, dan **Keluar dari Ruangan**; waktu tetap berjalan.
5. Layar selesai: "Kamu peringkat N dari M siswa" di atas podium 3 besar (skor tiap siswa ada di podium/daftar), lalu daftar peringkat 4 dst. Tampilan podium yang sama dipakai guru.

Token siswa disimpan di `sessionStorage` (`bm:student`): refresh atau koneksi putus masuk lagi dengan skor dan nomor soal yang sama. Bila tab ditutup (token hilang), **nama yang sama mengambil alih siswa yang sedang terputus** di status apa pun selain selesai, termasuk saat permainan berjalan; siswa yang masih online tidak bisa diambil alih ("nama sudah dipakai"), dan siswa yang menekan Keluar tidak bisa kembali setelah permainan dimulai.

**Pesan error** (satu kalimat pendek di bawah kolom): kode tidak ditemukan / ruangan ditutup, permainan sudah dimulai, ruangan penuh, nama sudah dipakai, nama tidak pantas. Teksnya ada di `ERROR_TEXT` (`src/net/protocol.ts`).

## Karakter siswa (avatar)

Karakter hanya dua parameter: `animal` (kucing, anjing, beruang, panda, harimau, monyet, babi, koala) dan `accessory` (`none`, topi wisuda, mahkota, topi tinggi, topi baseball, topi wanita, pita, bunga). Yang dikirim lewat jaringan hanya dua id pendek itu (`{animal, accessory}`); server memvalidasinya (`src/game/avatar.ts`), memberi avatar acak saat siswa masuk tanpa pilihan, dan mengunci perubahan setelah permainan dimulai (`student:avatar` → `avatar-locked`).

Gambar: sprite SVG tunggal + ukuran symbol, dibangun dari SVG mentah Microsoft Fluent Emoji (`assets/avatar/src/`, lihat [CREDITS.md](CREDITS.md)). Semua hewan dinormalkan ke lebar 64 pada kanvas 100×100 dengan kotak ketat tepat di tengah:

```
npm run build:avatars   # → src/assets/avatar/avatars.sprite.svg + avatars.meta.json
npm run check:avatars   # semua 8×7 kombinasi: hewan di tengah, aksesori menempel, semuanya muat di lingkaran
npm run check:avatars -- --sheet   # + lembar kontak ke .shots/_avatars.png untuk dilihat mata
```

### Posisi aksesori: `src/config/avatar-config.json`

Satu-satunya sumber posisi (komponen Avatar, alat kalibrasi, dan `check:avatars` membacanya; rumus di `src/ui/components/avatar-layout.ts`):

- `accessories.<aksesori>`: `animalShiftY` (hewan + aksesori turun, % ukuran avatar), `animalScale` (1 = tetap), `size` (lebar aksesori, % lebar hewan), `rotate` (derajat). Berlaku untuk semua hewan.
- `placement.<hewan>.<aksesori>`: `x`, `y` = pusat aksesori relatif ke pusat hewan, % lebar hewan (x positif = kanan, y positif = bawah); `scale` opsional (bawaan 1); `animalShiftY` opsional = geser hewan khusus kombinasi ini, menimpa nilai aksesori (dipakai kucing: kepalanya lebih pendek, jadi dengan aksesori cukup turun sedikit supaya tetap di tengah).
- Tanpa aksesori hewan selalu tepat di tengah (tidak ada entri).

Nilai awal dibuat otomatis oleh `node scripts/build-avatars.mjs --seed-config` (aturan `ACCESSORIES` di skrip: kepala diukur, aksesori menempel di puncak tengkorak); berkas yang sudah disetel tangan tidak ditimpa kecuali dengan `--force`.

### Alat kalibrasi (dev saja)

1. Jalankan `npm run dev` (atau `npm run dev:all`), lalu buka **http://localhost:5173/BeratMana-/calibrate.html**. Dari HP di WiFi yang sama: ganti `localhost` dengan IP LAN komputer (Vite menampilkannya sebagai "Network"). Halaman ini tidak ikut `npm run build` dan tidak ditautkan dari game.
2. Pilih hewan dan aksesori (chip di atas). Pratinjau besar = lingkaran avatar; di bawahnya ukuran nyata kartu siswa, papan skor, dan tumpukan teman.
3. Geser aksesori: seret langsung di pratinjau besar (mouse atau jari), tombol panah (ditahan = berulang), tombol panah keyboard saat pratinjau difokus, atau ketik angka X/Y. Langkah 0,5%; nyalakan **Langkah halus 0,1%** untuk penyetelan akhir. "Skala aksesori" hanya untuk kombinasi itu.
4. "Geser hewan saat memakai aksesori ini" (`animalShiftY`, `animalScale`, ukuran dasar, rotasi) berlaku untuk semua hewan dengan aksesori itu. Bagian **Perbandingan** menampilkan semua hewan dengan aksesori terpilih (ketuk untuk memilih). Keterangan di bawah pratinjau memberi tahu bila gambar keluar lingkaran (sama dengan `check:avatars`).
5. Semua perubahan tersimpan otomatis di localStorage browser itu. **Reset kombinasi** / **Reset geser hewan** / **Reset semua** mengembalikan nilai berkas. Tabel koordinat menandai sel yang berubah (kuning).
6. Ekspor: **Salin JSON** atau **Unduh avatar-config.json**, timpakan ke `src/config/avatar-config.json`, lalu jalankan `npm run check:avatars` dan `npm test` sebelum commit. (Di alamat LAN tanpa HTTPS, clipboard bisa ditolak browser: teks JSON otomatis dipilih untuk disalin manual, atau pakai Unduh.)

**Menambah hewan/aksesori:** tambahkan baris di `ANIMALS`/`ACCESSORIES` (`build-avatars.mjs`) dan id-nya di `src/game/avatar.ts` (+ label Indonesia), jalankan `node scripts/build-avatars.mjs --extract`, tambahkan entrinya di `src/config/avatar-config.json` (atau buat ulang dengan `--seed-config --force` lalu kalibrasi), lalu `npm run check:avatars -- --sheet`. Grid pemilih berisi 8 sel; mengubah jumlah pilihan berarti menyesuaikan UI pemilih juga. Tidak ada kacamata/headphone/kelinci/katak.

## Bot siswa

Untuk uji beban atau demo tanpa 30 HP: `server/tools/bots.ts`. Tiap bot membuka WebSocket sendiri, masuk dengan nama unik, lalu menjawab dengan ketepatan dan kecepatan acak (jawaban benar dihitung dari seed ruangan, sama seperti klien).

```bash
npm run bots -- ABC234                    # 30 bot masuk ke ruangan guru yang sudah dibuka
npm run bots -- ABC234 -n 30 -a 0.7       # jumlah bot dan rata-rata ketepatan (0–1)
npm run bots -- --create --start          # bot membuat ruangan sendiri, jadi guru, dan memulai otomatis
npm run bots -- --help                    # semua opsi
```

**Klik dua kali (Windows):** [`scripts/Bot-Kelas.cmd`](scripts/Bot-Kelas.cmd) menanyakan kode ruangan (kosong = bot membuat ruangan sendiri), jumlah bot (bawaan 30), dan alamat server, menyalakan server lokal bila belum jalan, lalu menjalankan bot. Buat shortcut Desktop ke berkas itu supaya cukup satu klik.

Server ruangan harus berjalan (`npm run dev:all`). Bot mencetak ringkasan tiap 2 detik (jumlah jawaban, benar/salah, galat, sambung ulang, tiga teratas) dan papan akhir dari server. Opsi lain: `--min`/`--max` (jeda antar jawaban, detik), `-u` (alamat server), `--prefix`, dan untuk `--create`: `-d` (kesulitan), `-t` (jenis soal), `--duration`. Maksimal 60 bot per ruangan.

## Aturan permainan

- **Satu waktu bersama** per ruangan, dipegang server. Permainan selesai bila waktu habis, guru menekan **Akhiri**, atau semua siswa keluar / terputus lebih dari 60 detik.
- **Salah** hanya mereset combo (tanpa penalti poin atau waktu).
- **Skor** = 10 × combo × pengali kesulitan (Easy ×1, Medium ×1,5, Hard ×2), dibulatkan. Combo: ×2 di streak 5, ×3 di 10, ×4 di 15, ×5 di 20 (maksimum). Notifikasi combo muncul di streak 3 dan tiap kelipatan 5.
- **Soal sama untuk semua siswa:** server membuat seed acak saat **Mulai**; klien dan server membangkitkan urutan yang sama (`src/generator/sequence.ts`). Level intensitas naik tiap `LEVEL_EVERY` **nomor soal** (bukan jumlah benar), jadi soal ke-n identik untuk semua.
- **Server yang menilai:** klien menilai jawaban secara lokal untuk umpan balik instan, lalu mengirim `{no, side}`; server menilai ulang dengan fungsi yang sama (`applyAnswer`), dan skor resmi selalu dari server.
- **Peringkat:** skor, lalu jumlah benar, lalu salah paling sedikit. Seri penuh (skor dan benar sama) berbagi nomor.
- Kontrol: `←` `→` atau `A` `D` menjawab, `P`/`Esc` membuka menu.

## Server ruangan

Logika ruangan ada di [`server/core/room.ts`](server/core/room.ts) dan tidak bergantung pada transport. Dua adaptor tipis memakai protokol yang sama ([`src/net/protocol.ts`](src/net/protocol.ts)):

| Adaptor | Berkas | Dipakai untuk |
| --- | --- | --- |
| Node (`ws` + HTTP + `dist/`) | `server/node/` | dev lokal, tes, **server internal** |
| Cloudflare Worker + Durable Object (satu objek per kode ruangan) | `server/cloudflare/worker.ts`, `wrangler.toml` | produksi gratis |

Pesan ke guru dibatasi: server menggabungkan perubahan dan mengirim `host:state` paling sering tiap 250 md (≤ 4/detik), dan selalu membawa semua siswa (±15–20 KB/detik untuk 30 siswa) supaya papan skor bisa di-scroll sampai siswa terakhir. Papan skor guru memakai baris tetap yang berpindah dengan `transform` (FLIP), dan kisi lobi diperbarui per baris (hanya kartu yang berubah yang diganti).

Protokol: `POST /api/rooms {settings}` → `{code, hostToken}`; WebSocket `/ws?room=KODE` dengan pesan JSON `{id, op, data}` → `{t:'res', id, ok, data | error}` dan event `{t:'ev', ev, data}`. Lain-lain: `GET /api/info` (IP LAN), `GET /healthz`.

Batas dan pengaman: kode 6 karakter tanpa huruf/angka yang mirip (O/0/I/1), ruangan terkunci setelah **Mulai**, maksimal 200 siswa per ruangan, pembuatan ruangan dibatasi per IP, jawaban yang terlalu rapat ditolak, nama disaring (maks 15 karakter, kata kasar ditolak), dan ruangan yang menganggur 2 jam ditutup otomatis.

### Deploy ke Cloudflare

Butuh akun Cloudflare. Paket gratis cukup, karena Durable Object berbasis SQLite tersedia di paket gratis.

```bash
npx wrangler login
npm run cf:deploy          # build dengan base / lalu deploy Worker + aset statis
```

Hasilnya satu alamat `https://berat-mana.<akun>.workers.dev` yang menyajikan game sekaligus server ruangan. Uji lokal tanpa akun: `npm run cf:dev`.

### Server internal

```bash
npm ci
npm run build:root
PORT=8080 npm start        # menyajikan dist/ + /api + /ws di satu port
```

Variabel: `PORT` (bawaan 8787), `HOST` (bawaan semua antarmuka), `STATIC_DIR` (bawaan `dist`, `none` = hanya API). Pasang di belakang reverse proxy (nginx, Caddy) yang mendukung WebSocket (`Upgrade`/`Connection`), dan pakai HTTPS bila diakses dari luar LAN. Semua ruangan disimpan di memori proses, jadi restart server menutup ruangan yang sedang berjalan.

### GitHub Pages (opsional)

GitHub Pages hanya menyajikan berkas statis, jadi butuh server ruangan terpisah. Isi variabel repo `VITE_SERVER_URL` (mis. alamat Worker Cloudflare) di *Settings → Secrets and variables → Actions → Variables*; workflow [`deploy.yml`](.github/workflows/deploy.yml) memakainya saat build. **Push ke `main` = deploy ke produksi** (https://aisacredoctagon-creator.github.io/BeratMana-/). Cek hasilnya dengan `APP_URL=https://aisacredoctagon-creator.github.io/BeratMana-/ node scripts/visual/deploy-check.mjs`. Rollback: `git revert <commit>` lalu push.

- Jangan commit rahasia (`.env`), `references/`, atau `feedback/` (repo publik, sudah di `.gitignore`).
- Semua path aset memakai `import.meta.env.BASE_URL` (atau `%BASE_URL%` di `index.html`).
- `public/sw.js` memuat halaman dari jaringan dulu dan tidak pernah menyimpan `/api`, `/ws`, atau `/healthz`. Naikkan `VERSION` bila perlu membuang cache lama.
- Gambar OG: `public/og-image.png` (1200 × 630).

## Struktur

```
src/
  config/difficulty.ts   DIFFICULTY_CONFIG, jenis soal (QTYPES), durasi ruangan (ROOM)
  config/items.ts        daftar benda (36 objek Fluent Emoji Flat), pasangan ber-seed, preload
  config/avatar-config.json  posisi aksesori per hewan + geser hewan per aksesori (disetel dengan calibrate.html)
  dev/calibrate.ts       alat kalibrasi avatar (hanya dev, halaman calibrate.html; tidak ikut build)
  dev/sound-test.ts      halaman tes suara (hanya dev, /sound-test → sound-test.html; tidak ikut build)
  assets/audio/          musik latar bgm-menu/bgm-game (.ogg, .m4a, .json metadata loop; hasil npm run audio:build)
  dev/board-sim.ts       simulasi papan skor guru G4b (hanya dev, halaman board-sim.html; tidak ikut build)
  generator/             PURE, tanpa DOM, dipakai klien DAN server
    sequence.ts            urutan soal ber-seed (soal ke-n sama untuk semua siswa)
    rational.ts  expression.ts  types/  index.ts  *.test.ts
  game/                  engine.ts (skor, combo, applyAnswer), scoring.ts, settings.ts (RoomSettings), avatar.ts (id hewan/aksesori)
  net/                   protocol.ts (tipe pesan bersama), client.ts (WebSocket + sambung ulang), session-store.ts, name-filter.ts
  services/              storage.ts (pengaturan, audio), audio.ts, haptics.ts, clipboard.ts
  ui/
    host-controller.ts     alur guru (beranda → pengaturan → lobi → pantau → hasil)
    student-controller.ts  alur siswa (gabung → tunggu → bermain → selesai)
    game-view.ts hud.ts seesaw.ts effects.ts
    components/            button, pill, controls, text-field, qr, avatar, player-list, expression-card, modal, toast, icons
    screens/               host-screens, student-screens, game-screen, over-screen, overlays, router
  styles/                tokens.css (SATU-SATUNYA sumber nilai), components/, screens/, motion.css
server/
  core/                  room.ts (logika ruangan), room-manager.ts, random.ts, room.test.ts
  node/                  server.ts (HTTP + ws + static), index.ts, integration.test.ts
  cloudflare/            worker.ts (Worker + Durable Object)
public/                  favicon, manifest, ikon, sw.js, fonts/, assets/objects/
scripts/                 build-objects.mjs, build-avatars.mjs, check-avatars.mjs, make-icons.mjs, check-tokens.mjs, audio-build.mjs,
                         visual/ (e2e, stage, resilience, load, audit, shot, deploy-check)
assets/avatar/src/       SVG mentah Fluent Emoji untuk avatar (tidak ikut bundel; lihat CREDITS.md)
DESIGN.md                dokumentasi design system  ·  CLAUDE.md  aturan kerja
```

## Design system

Seluruh tampilan mengikuti satu frame Figma (`Html → Body`, node `17:248`). Nilai visual hidup di [`src/styles/tokens.css`](src/styles/tokens.css); komponen, state, aturan boleh/tidak boleh, dan daftar **asumsi desain** untuk layar yang tidak ada di Figma ada di [DESIGN.md](DESIGN.md). Semua ukuran = `N * var(--u)` (`--u` = 1px pada kanvas 1280 × 992, mengecil otomatis sampai 360px). Menulis warna/ukuran langsung di CSS/TS akan menggagalkan `npm run lint:tokens`.

## Menyesuaikan `DIFFICULTY_CONFIG`

Semua parameter ada di [`src/config/difficulty.ts`](src/config/difficulty.ts); tidak ada angka kesulitan di logika.

```ts
medium: {
  minDiffRatio: 0.1,      // selisih relatif minimum: |a-b| / max(a,b)
  minDiffAbs: 1,          // selisih absolut minimum (untuk dua sisi bernilai bulat)
  scoreMultiplier: 1.5,
  levelMax: 10,           // level intensitas tertinggi
  gap: { start: 0.5, end: 0.2 },  // batas ATAS selisih relatif: level 0 → levelMax
  magnitudeStart: 0.4,    // porsi rentang nilai yang dipakai di level 0 (naik ke 1)
  ranges: { add, sub, mul, div, fraction, decimal },  // rentang angka per tipe
}
```

Contoh: agar Hard lebih manusiawi, naikkan `minDiffRatio` ke `0.05` atau perbesar `gap.end` ke `0.12`. Pilihan durasi dan hitung mundur ada di `ROOM`, tangga combo di `SCORING` pada file yang sama. `LEVEL_EVERY` mengatur tiap berapa nomor soal level naik.

Catatan tentang "selisih absolut minimal 1": syarat ini hanya berlaku bila **kedua sisi bilangan bulat**. Untuk pecahan/desimal syaratnya relatif saja (mis. 3/4 vs 5/8 selisihnya 0,125, yang mustahil bila harus ≥ 1). Nilai kedua sisi tidak pernah sama.

## Menambah tipe soal baru

Contoh: tipe "persen". Ada empat langkah.

1. **Daftarkan id** di `src/config/difficulty.ts`: tambahkan `'percent'` ke `type QType`, ke `QTYPES`, dan ke `QTYPE_INFO` (nama lengkap + nama singkat untuk ringkasan).
2. **Rentang** (opsional): tambahkan `percent: {...}` ke `ranges` di tiap kesulitan dan ke tipe `DifficultyConfig`.
3. **Buat `src/generator/types/percent.ts`** yang mengekspor `QuestionTypeDef`:
   ```ts
   export const percentType: QuestionTypeDef = {
     id: 'percent',
     span: (cfg) => ({ min: 1, max: 200 }),           // rentang nilai alami
     build({ cfg, rng }, target) {                     // buat ekspresi ≈ target
       // ... hitung nilai sebagai Rat eksak, lalu:
       return makeExpr('percent', rat(nilai), [txt('25% × 80')]);
     },
   };
   ```
   `build` harus **selalu** mengembalikan ekspresi (jepit target ke jangkauan tipe), dan nilai harus berupa `Rat` (`rat(n, d)`) agar perbandingan eksak.
4. **Daftarkan** di `src/generator/types/registry.ts` (`TYPE_DEFS`). Kotak centang Jenis soal di layar pengaturan guru dan ringkasan otomatis mengikuti `QTYPES`/`QTYPE_INFO` (tambahkan juga ikonnya di `QTYPE_ICON`, `src/ui/screens/host-screens.ts`, dan SVG-nya di `icons.ts`).

Lalu tambahkan `percent` ke daftar di `TYPE_SETS` pada `generator.test.ts`; semua tes aturan wajib (tidak pernah sama, hasil benar, selisih sesuai kesulitan, dst.) langsung berlaku untuk tipe baru. Bila ada label baru, perluas parser kecil `evaluate()` di file tes tersebut.

## Menambah atau mengganti objek

Benda di jungkat-jungkit adalah **36 objek Microsoft Fluent Emoji gaya Flat** (MIT; lihat Kredit). SVG ada di `public/assets/objects/<id>.svg`, datanya di [`src/config/items.data.ts`](src/config/items.data.ts) (dihasilkan skrip, jangan diedit tangan) dan dipakai oleh [`src/config/items.ts`](src/config/items.ts).

Langkah menambah objek baru:

1. Ambil SVG-nya dengan clone ringan di luar proyek (hanya gaya **Flat**, tanpa varian skin tone):
   ```bash
   GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 --filter=blob:none --sparse https://github.com/microsoft/fluentui-emoji /tmp/fluent
   git -C /tmp/fluent sparse-checkout set "assets/<Nama emoji>/Flat" ...   # tambahkan folder yang dipakai (nama folder persis, mis. "Soccer ball")
   ```
2. Tambahkan satu baris ke daftar `OBJECTS` di [`scripts/build-objects.mjs`](scripts/build-objects.mjs): `id` (slug unik), `folder` (nama folder Fluent persis), `name` (label Indonesia), `category` (berat / ringan / menengah, **murni kosmetik**), `size` (lg / md / sm) dan, bila perlu, `tone` (`dark` bawaan atau `soft` untuk kontur lebih terang) atau `outline` (warna kontur).
3. Jalankan `FLUENT_DIR=/tmp/fluent node scripts/build-objects.mjs` (butuh Chrome terpasang). Skrip menyelaraskan warna ke palet game (lebih lembut), menambah kontur seperti objek lama, mengoptimasi lewat SVGO, merapatkan `viewBox` ke isi (dasar objek menyentuh papan, terpusat), lalu menulis SVG dan `items.data.ts`.
4. `npm test` (memeriksa jumlah objek 28–36, id unik, berkas ada, total di bawah 150 KB, konten terlarang, dan aturan pasangan) lalu cek visual. Skrip tidak ikut build.

Aturan pasangan: kedua sisi tidak boleh objek yang sama, dan objek tidak boleh sama dengan objek di sisi yang sama pada ronde sebelumnya. Pemilihan murni acak: kategori objek tidak pernah memengaruhi sisi yang menang. Hanya pasangan ronde berikutnya yang di-decode lebih dulu (bukan seluruh daftar). Konten yang **dikecualikan**: orang dan bagian tubuh, bendera, simbol agama atau politik, senjata, bom, alkohol, rokok, tengkorak, simbol bahaya, dan apa pun yang tidak ramah anak. Detail gaya dan ukuran di DESIGN.md §9.

## Ketahanan dan performa

Hasil uji terakhir (Chrome headless di laptop pengembangan, server Node lokal):

- **30 siswa** (`npm run e2e:load`): semua masuk lobi ≈ 2 dtk; kisi 30 kartu rapi di 360/768/1280/1920 tanpa overflow atau tumpang tindih; saat bermain guru menerima ≈ 3,6 pesan/dtk (≈ 1 KB/pesan, ≈ 3,7 KB/dtk); layar guru dan siswa 0% frame lambat (p95 8,4 md/frame), nol tugas panjang, nol error console.
- **Ketahanan** (`npm run e2e:resilience`): refresh siswa di lobi dan saat bermain mempertahankan skor; tab baru dengan nama yang sama mengambil alih siswa terputus tanpa membuat siswa kembar; refresh guru di lobi, saat bermain (waktu terus berjalan, papan skor kembali), dan di layar hasil memulihkan layar yang sama.
- **Tata letak** (`npm run audit`): 0 temuan overflow/terpotong/tumpang tindih di semua layar dan 4 lebar; target sentuh ≥ 44 px di HP (tombol ikon memperluas area sentuh lewat `::after`).
- **Papan skor live (G4b)**: simulasi dev **http://localhost:5173/BeratMana-/board-sim.html?n=40** (layar asli, 30–45 siswa tiruan menjawab tiap 200–1000 ms dengan banyak skor seri, dikirim tiap 250 ms seperti server; `&burst=1` = sesekali satu siswa melonjak jauh; panel ukur di pojok, R = reset, Spasi = jeda). `node scripts/visual/board-sim.mjs [detik] [lebar] [tinggi] [n]` (butuh `npm run dev`) mengukur render/dtk, baris/avatar dibuat ulang, baris berkedip (fade masuk diputar ulang), animasi yang dimulai, dan frame > 50 md; gagal bila ada baris berkedip, baris/avatar dibuat ulang, atau frame > 100 md. Hasil terakhir (40 siswa, 60 dtk, 1280×800): 0 baris/avatar dibuat ulang, 0 kedip, 7 frame > 50 md (maks 58 md); sebelum perbaikan A93: 1372 kedip, 195 frame > 50 md (maks 167 md).
- **Aset:** sprite avatar ±17 KB (presisi path 2 desimal); animasi hanya `transform`/`opacity`, kecuali satu: pembukaan baris nilai kartu setelah menjawab (`grid-template-rows`, 200 md, lihat DESIGN.md §10).

## Audio

Dua toggle terpisah (Musik, SFX), masing-masing hanya mute/unmute dan tersimpan. SFX disintesis di `src/services/audio.ts` (benar, salah, combo, game over, klik, tick 10 detik terakhir; nada arpeggio combo di `src/services/combo-sfx.ts`, volume di `src/config/combo.ts`). **Default Musik ON dan SFX ON** (key `bm.audio` yang belum ada = ON; hanya pilihan mute eksplisit yang disimpan, membaca tidak menulis, dan bila `localStorage` tidak tersedia dipakai memori dengan default ON). Browser memblokir audio sebelum interaksi, jadi `AudioContext` dibuat dan di-`resume()` DI DALAM handler gestur pertama (tap/klik/tombol apa pun; `click`, `touchend`, dan `keydown` — `touchend` wajib untuk iOS Safari): musik fade-in ±1,2 detik dan SFX berfungsi tanpa menyentuh toggle. Bila gestur belum dianggap browser, pembuka tetap terpasang dan mencoba lagi di gestur berikutnya. Saat tab disembunyikan atau bisu global dinyalakan, master memudar (0,2 dtk) lalu `AudioContext` ditangguhkan; saat kembali, context dilanjutkan dan master naik perlahan (±0,3 dtk).

**Mesin (A108):** bus Musik → peredam (duck) dan bus SFX → master → `DynamicsCompressor` (limiter) → speaker. Tombol speaker kecil di lobi guru (bisu global; siswa lewat toggle di pop-up Menu) dan volume tiap bus tersimpan di `bm.audio-mix`. API: `audio.sfx.play('nama')`, `audio.music.play('menu'|'game')/stop()`, `setMuted`, `setVolume('master'|'sfx'|'music', 0–1)`. Satu gestur = satu bunyi antarmuka (gerbang 40 ms; tombol bisa memilih bunyinya lewat `data-sfx`), rentetan dibatasi (mis. siswa masuk maks satu bunyi per 600 ms), maks 8 SFX bersamaan, node dilepas setelah selesai. Puncak SFX baru ≤ −6 dBFS. Bunyi "Mulai!" dan fanfare podium meredam bus musik ±5 dB sebentar.

**SFX baru** (palet sama dengan bunyi lama: sine/triangle, C mayor): `press` (tombol utama), `back` (Keluar/Tutup Ruangan), `select` (opsi, toggle, karakter), `open`/`close` (pop-up), `copied` (Salin Link), `download` (CSV), `join`/`leave` (siswa masuk/keluar, layar guru), `count`/`go` (hitung mundur 3-2-1 dan "Mulai!", guru dan siswa), `podium` (G5, sinkron dengan animasi blok 3 → 2 → 1 + fanfare juara 1), `denied` (aksi ditolak). Layar guru juga memakai `tick` lama di 5 detik terakhir.

**Musik latar (berkas, A110).** Dua lagu chiptune RoccoW (lihat kredit di bawah), di-loop gapless lewat `AudioBufferSourceNode` (`loop`, `loopStart`/`loopEnd` dari metadata), bukan `<audio loop>`. Logikanya di `src/services/music.ts` (`MusicPlayer`, termasuk aturan transisi `cue()`):

| Layar / kejadian | Musik |
| --- | --- |
| Beranda, gabung, lobi guru, ruang tunggu siswa, hasil (G5, S6a/b) | **menu**, fade-in 1,2 dtk (tidak diulang saat pindah antarlayar non-gameplay) |
| Hitung mundur mulai | menu fade-out 0,8 dtk; lagu game di-decode |
| "Mulai!" | **game** fade-in 1 dtk dari awal berkas; SFX `go` meredam musik ±5 dB |
| Papan skor guru (G4b) dan layar game siswa | **game** (hanya saat permainan berlangsung; bergabung di tengah permainan → langsung game) |
| 1 detik terakhir | game fade-out 1 dtk (senyap sebelum podium/hasil) |
| Masuk hasil / diakhiri guru / keluar / tutup ruangan di tengah game | game fade-out 0,7 dtk (selesai sebelum fanfare podium), menu kembali 1,5 dtk kemudian dengan fade-in 1,5 dtk |
| Hitung mundur dibatalkan | menu naik lagi (source yang sama, tanpa diulang) |

Pemuatan: data menu diunduh setelah halaman `load` (idle, tidak memblokir render) dan di-decode saat gestur pertama; data game diunduh di latar saat lobi/ruang tunggu (terkompresi saja) dan baru di-decode saat hitung mundur. Decode memakai `OfflineAudioContext` pada 44,1 kHz (tidak di-resample naik ke 48 kHz). Setelah fade-out selesai, source di-stop + disconnect dan PCM lagu yang tidak aktif dilepas (data terkompresi disimpan untuk decode ulang). Format: OGG Vorbis bila `canPlayType` mendukung, selain itu M4A AAC (juga cadangan bila decode OGG gagal). Nama berkas berhash dari Vite (aman di-cache lama; GitHub Pages sendiri memberi `max-age=600`, service worker menyimpan salinannya).

**Mengolah ulang musik:** taruh MP3 sumber di `asset/` (tidak di-commit, tidak ikut build) lalu `npm run audio:build` (butuh `ffmpeg` di PATH, `FFMPEG=<path>`, atau `npm i -D ffmpeg-static`; Windows: `winget install ffmpeg`). Script [`scripts/audio-build.mjs`](scripts/audio-build.mjs) menganalisis durasi, silence, korelasi stereo, BPM, dan downbeat; memilih titik loop di batas frase (4 birama) dan zero-crossing; me-render crossfade equal-power 1 birama di ujung loop; menormalkan loudness (gain + limiter puncak, lalu `loudnorm` dua pass mode linear: −18 LUFS, true peak ≤ −1 dBTP); meng-encode OGG Vorbis + M4A AAC 96 kb/s mono; lalu men-decode ulang dan melaporkan sambungan loop, loudness, ukuran, dan memori decode. Keluaran (di-commit): `src/assets/audio/bgm-{menu,game}.{ogg,m4a,json}`.

| | bgm-menu | bgm-game |
| --- | --- | --- |
| Lagu | Why Did The Crow Cross The Road? | Party's Cancelled |
| BPM / loop | 120 · 7,980 → 111,980 dtk (52 birama) | 107,15 · 9,222 → 98,822 dtk (40 birama) |
| Berkas | OGG 932 KB · M4A 1 158 KB | OGG 1 112 KB · M4A 1 175 KB |
| Loudness | −17,9 LUFS · TP −1,9 dBTP | −18,0 LUFS · TP −2,1 dBTP |
| Memori decode (mono, 44,1 kHz) | 19,8 MB | 17,5 MB |
| Sambungan loop: galat 20 ms (OGG / M4A, relatif RMS lagu) | −39,7 / −50,3 dB (galat codec biasa −39,6 / −52,0) | −26,2 / −36,1 dB (galat codec biasa −30,2 / −38,2) |

**Halaman tes suara (dev saja):** `npm run dev` lalu buka **http://localhost:5173/BeratMana-/sound-test** (tombol tiap SFX, volume tiap bus, bisu, uji beban; musik: putar/stop bgm-menu dan bgm-game, "uji sambungan loop" = lompat ke 3 dtk sebelum loopEnd, simulasi transisi menu → game → hasil dan crossfade, serta memori hasil decode). Tidak ikut `npm run build` dan tidak ditautkan dari game.

## Catatan teknis

- Perbandingan nilai memakai `Rat` (pecahan integer): `0,1 + 0,2` sama persis dengan `0,3`, `1/3 + 1/6` dengan `1/2`.
- Generator memilih nilai target bersama untuk kedua sisi, membangun ekspresi A ≈ target dan B ≈ target·(1 ± selisih), lalu memvalidasi eksak. Bila guru mencentang beberapa jenis, bila tipe yang terpilih rentang nilainya jauh berbeda (mis. pecahan + perkalian Hard), generator memilih pasangan tipe yang rentangnya beririsan lebih dulu; bila tak ada, soal tetap valid tetapi lebih mudah.
- `prefers-reduced-motion` dihormati: shake dan partikel dimatikan, transisi dipersingkat.
- Font Fredoka (lisensi OFL) di-self-host lewat paket `@fontsource-variable`, Montserrat 900 dan Poppins 600 (judul saja, OFL), dan Titan One 400 (notifikasi combo saja, OFL) sebagai berkas woff2 di `public/fonts/` (dari paket `@fontsource/montserrat`), semuanya hanya subset latin.
- Double-tap zoom, seleksi teks, dan scroll bounce dicegah lewat CSS (`touch-action: manipulation`, `overscroll-behavior: none`); pinch-zoom tetap boleh demi aksesibilitas.

## Kredit & lisensi aset

| Bagian | Sumber | Lisensi |
| --- | --- | --- |
| Font **Fredoka** (variabel, subset latin) | paket npm `@fontsource-variable/fredoka` | SIL Open Font License 1.1 |
| Font **Titan One** (400, subset latin; hanya notifikasi combo) | paket npm `@fontsource/titan-one`, berkas di `public/fonts/` beserta teks lisensinya | SIL Open Font License 1.1 |
| Font **Poppins** (600, subset latin; kata normal judul) | paket npm `@fontsource/poppins`, berkas di `public/fonts/` beserta teks lisensinya | SIL Open Font License 1.1 |
| Font **Montserrat** (900, subset latin; kata tekanan judul) | paket npm `@fontsource/montserrat`, berkas di `public/fonts/` beserta teks lisensinya | SIL Open Font License 1.1 |
| Objek jungkat-jungkit (36, gaya Flat; diwarnai ulang ke palet game dan diberi kontur oleh `scripts/build-objects.mjs`) | **[Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji)** (MIT, © Microsoft Corporation), teks lisensi di `public/assets/objects/LICENSE-fluent-emoji.txt` | MIT |
| Ikon api (notifikasi combo) | Ant Design Icons (`ant-design:fire-filled`), via desain Figma | MIT |
| Jungkat-jungkit (papan, penumpu, tanah, awan, bintang), ikon suara dan jeda | digambar untuk proyek ini (SVG inline, `src/ui/components/seesaw-art.ts`) | © pemilik proyek |
| ikon lain (centang, silang, piala, dll.), ikon aplikasi, gambar OG | digambar untuk proyek ini | © pemilik proyek |
| **Musik latar** | *Why Did The Crow Cross The Road?* dan *Party's Cancelled* oleh **RoccoW** (rilis "No Copyright Music"); diolah oleh `scripts/audio-build.mjs` ke `src/assets/audio/`, lihat [CREDITS.md](CREDITS.md) | sesuai syarat rilis RoccoW (lihat CREDITS.md) |
| **Efek suara** | tidak ada berkas audio; disintesis oleh kode (Web Audio API) di `src/services/audio.ts` | © pemilik proyek |
| Avatar siswa (8 hewan + 7 aksesori, gaya Flat; disusun jadi sprite oleh `scripts/build-avatars.mjs`) | **[Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji)** (MIT, © Microsoft Corporation), lihat [CREDITS.md](CREDITS.md) | MIT |
| QR code (lobi guru) | paket npm `qrcode-generator` | MIT |
| Server ruangan: `ws`, `tsx` | npm | MIT |
| Alat pengembangan (tidak ikut ke situs): Vite, Vitest (MIT), TypeScript, sharp, playwright-core (Apache-2.0), wrangler, concurrently | npm | lihat masing-masing paket |

Selain font di atas, satu-satunya library JavaScript pihak ketiga yang dikirim ke browser adalah `qrcode-generator` (lobi guru).
