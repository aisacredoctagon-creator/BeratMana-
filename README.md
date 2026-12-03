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

Gambar: sprite SVG tunggal + metadata penempatan, dibangun dari SVG mentah Microsoft Fluent Emoji (`assets/avatar/src/`, lihat [CREDITS.md](CREDITS.md)):

```
npm run build:avatars   # → src/assets/avatar/avatars.sprite.svg + avatars.meta.json
npm run check:avatars   # semua 8×7 kombinasi: aksesori di dalam kanvas, menempel di kepala, ukuran hewan konsisten
node scripts/check-avatars.mjs --sheet   # + lembar kontak ke .shots/_avatars.png untuk dilihat mata
```

`scripts/build-avatars.mjs` merasterisasi tiap SVG, mengukur kotak ketat, lalu menormalkan semua hewan ke lebar 64 pada kanvas 100×100 (kotak ketat tepat di tengah) dan menempatkan aksesori dengan aturan: lebar = `ratio` × lebar kepala, pusat x = pusat kepala + `offsetX` × lebar kepala, garis dasar aksesori = puncak tengkorak + `overlap` × tinggi aksesori (menempel, bukan melayang), lalu rotasi. Angka per aksesori ada di `ACCESSORIES` (setel di sana), penyesuaian khusus pasangan di `OVERRIDES`. Untuk tiap aksesori skrip juga menghitung **penyesuaian hewan** (`fit`: geser Y dalam %, skala) supaya hewan + aksesori muat di lingkaran avatar (r = `FIT_RADIUS`); timpa lewat `FIT_OVERRIDES`. Tanpa aksesori hewan tetap di tengah. Komponen `createAvatar` (`src/ui/components/avatar.ts`) hanya memuat dua berkas hasil build itu dan menggambar lewat `<use>` (tanpa permintaan jaringan per avatar).

**Menambah hewan/aksesori:** tambahkan baris di `ANIMALS`/`ACCESSORIES` (`build-avatars.mjs`) dan id-nya di `src/game/avatar.ts` (+ label Indonesia), jalankan `node scripts/build-avatars.mjs --extract`, lalu `npm run check:avatars -- --sheet`. Grid pemilih berisi 8 sel; mengubah jumlah pilihan berarti menyesuaikan UI pemilih juga. Tidak ada kacamata/headphone/kelinci/katak.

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
scripts/                 build-objects.mjs, build-avatars.mjs, check-avatars.mjs, make-icons.mjs, check-tokens.mjs,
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
- **Aset:** sprite avatar ±17 KB (presisi path 2 desimal); animasi hanya `transform`/`opacity`, kecuali satu: pembukaan baris nilai kartu setelah menjawab (`grid-template-rows`, 200 md, lihat DESIGN.md §10).

## Audio

Dua toggle terpisah (Musik, SFX), masing-masing hanya mute/unmute dan tersimpan. Semua suara disintesis di `src/services/audio.ts` (benar, salah, combo, game over, klik, tick 10 detik terakhir; nada arpeggio combo di `src/services/combo-sfx.ts`, volume di `src/config/combo.ts`). **Default Musik ON dan SFX ON** (key `bm.audio` yang belum ada = ON; hanya pilihan mute eksplisit yang disimpan, membaca tidak menulis, dan bila `localStorage` tidak tersedia dipakai memori dengan default ON). Browser memblokir audio sebelum interaksi, jadi `AudioContext` dibuat dan di-`resume()` DI DALAM handler gestur pertama (tap/klik/tombol apa pun; `click`, `touchend`, dan `keydown` — `touchend` wajib untuk iOS Safari): musik fade-in ±1,2 detik dan SFX berfungsi tanpa menyentuh toggle. Bila gestur belum dianggap browser, pembuka tetap terpasang dan mencoba lagi di gestur berikutnya. Audio ditangguhkan saat tab disembunyikan.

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
| **Musik dan efek suara** | **tidak ada berkas audio**; semuanya disintesis oleh kode (Web Audio API) di `src/services/audio.ts` | © pemilik proyek |
| Avatar siswa (8 hewan + 7 aksesori, gaya Flat; disusun jadi sprite oleh `scripts/build-avatars.mjs`) | **[Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji)** (MIT, © Microsoft Corporation), lihat [CREDITS.md](CREDITS.md) | MIT |
| QR code (lobi guru) | paket npm `qrcode-generator` | MIT |
| Server ruangan: `ws`, `tsx` | npm | MIT |
| Alat pengembangan (tidak ikut ke situs): Vite, Vitest (MIT), TypeScript, sharp, playwright-core (Apache-2.0), wrangler, concurrently | npm | lihat masing-masing paket |

Selain font di atas, satu-satunya library JavaScript pihak ketiga yang dikirim ke browser adalah `qrcode-generator` (lobi guru).
