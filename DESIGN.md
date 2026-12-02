# DESIGN.md — Design System "Berat Mana?"

**Sumber kebenaran visual:** frame Figma `Html → Body` (node `17:248`, 1280 × 992; tautan file tidak dicantumkan karena repo publik).
Figma tidak punya variables/styles, jadi nama token diturunkan dari nama layer dan skala warna (Tailwind) yang dipakai frame.

> **Aturan emas:** semua UI wajib memakai token di [`src/styles/tokens.css`](src/styles/tokens.css) dan komponen di dokumen ini.
> Dilarang menulis warna atau ukuran langsung di CSS/TS. `npm run lint:tokens` (ikut `npm test` dan `npm run build`) menggagalkan build bila ada pelanggaran.

---

## 1. Prinsip

1. **Mainan, bukan dasbor.** Bentuk bulat besar (radius 16–24), garis tebal 2px, permukaan putih di atas latar biru-abu muda, dan tombol **3D "chunky"** yang benar-benar turun saat ditekan.
2. **Satu keluarga warna = satu makna.** Kuning = skor, hijau = benar/pengaturan aktif, ungu = pilihan terpilih, merah muda = combo (game over)/kanan, biru langit = waktu, biru = kiri. Jangan memakai warna itu untuk makna lain.
3. **Kiri biru, kanan koral.** Tombol jawab, kartu ekspresi, dan label sisi memakai pasangan warna yang sama.
4. **Feedback jawaban memakai overlay warna pada jawaban yang dipilih, tanpa ikon.** State salah: overlay merah pada jawaban yang dipilih, sisi benar di-fade out (tanpa overlay hijau). State benar: overlay hijau pada jawaban yang dipilih. Isyarat nonvisual (aria-live, gerak, SFX, haptic) wajib menyertai.
5. **Satu kanvas, skala fluid.** Desain dibuat di 1280 × 992; semua ukuran = `N × var(--u)` sehingga tampil sama di 1280px dan mengecil rapi sampai 360px.

## 2. Skala fluid (`--u`)

`--u: clamp(0.72px, min(0.078125vw, 0.100806dvh), 1.25px)`

| Viewport | `--u` | Efek |
| --- | --- | --- |
| 1280 × 992 (kanvas Figma) | 1px | pixel-perfect |
| 1920 × 1080 | ±1.09px | ikut tinggi layar |
| 1280 × 720 | ±0.73px | semua mengecil proporsional |
| 360 × 740 (HP) | 0.72px (lantai) | tata letak berubah (lihat §8), teks pakai lantai sendiri |

Aturan: `calc(24 * var(--u))` boleh (itu isi token); menulis `24px` di luar `tokens.css` **tidak boleh**.
Teks memakai token `--fs-*` yang sudah punya lantai (`max(rem, N*u)`), jadi tidak pernah di bawah 12px (eyebrow), 13px (tag), 15px (badan).
Area sentuh minimum `--tap-min` = 48px (ikon 40px diperluas dengan area transparan).

## 3. Token

### 3.1 Warna primitif (skala Tailwind)
`--color-{slate,amber,orange,emerald,violet,purple,indigo,rose,sky,blue,yellow}-{50…950}`, `--color-app-bg` (`#f4f7fb`), `--color-white/black`, `--color-rose-chip`, `--color-red-pin(-deep)`.
Warna berlabel **"turunan"** di `tokens.css` tidak ada di Figma (lihat §10).

### 3.2 Warna semantik (yang boleh dipakai komponen)

| Kelompok | Token |
| --- | --- |
| Permukaan | `--surface-app` `--surface-bar` `--surface-card` `--surface-sunken` `--surface-scrim` |
| Garis | `--line-bar` `--line-control` |
| Teks | `--text-strong` `--text-body` `--text-muted` `--text-muted-on-app` `--text-subtle` `--text-on-accent` |
| Fokus | `--focus-ring` |
| Hasil | `--good-bg` `--good-soft` `--good-line` `--bad-bg` `--bad-soft` `--flash-good` `--flash-bad` |
| Sisi kiri | `--side-left-{bg,line,solid,glow,tag-bg,tag-line,tag-text}` |
| Sisi kanan | `--side-right-{bg,line,solid,glow,tag-bg,tag-line,tag-text}` |
| Teks soal | `--color-question-text` (satu warna untuk semua teks soal; = sky-950 `#082f49`, kontras 13,9:1 di putih, 13,2:1 di kartu menang) |
| Tombol | `--btn-primary-*` `--btn-secondary-*` `--btn-off-*` |
| Pil | `--pill-{score,level,combo,time}-*` `--star-tile-*` (HUD memakai skor dan waktu; level/combo hanya di layar selesai) |
| Segmented / badge | `--seg-selected-{bg,line,text}` (opsi terpilih, ungu) `--badge-bg` |
| Kolom teks *(turunan)* | `--field-h` `--field-pad-x` `--field-bg` `--field-line` `--field-text` `--field-placeholder` `--field-error` `--fs-field` |
| Kode ruangan & hitung mundur *(turunan)* | `--fs-room-code` `--ls-code` `--room-code-text` `--fs-countdown` |
| QR *(turunan)* | `--qr-size` `--qr-pad` `--qr-bg` `--qr-ink` |
| Daftar siswa *(turunan)* | `--plist-max-h` `--plist-rank` `--plist-rank-bg` `--plist-rank-text` `--plist-self-bg` `--plist-self-line` |
| Tata letak ruangan *(turunan)* | `--host-max-w` (lobi/pantau guru) `--setup-max-w` (pengaturan, gabung, ruang tunggu) |
| Jungkat-jungkit | `--beam-*` `--pin-*` `--base-*` |
| Judul | `--title-plain` (slate-800, kata normal) `--title-emphasis` (rose-500 flat, kata tekanan) |

### 3.3 Tipografi

| Peran | Font | Bobot | Ukuran (desain) | Token |
| --- | --- | --- | --- | --- |
| Judul game (satu baris) | **Poppins** (normal) + **Montserrat** (tekanan) | normal 600, tekanan 900 | tekanan **72** *(turunan)*; normal 0,6 × tekanan (in-game) / 0,5 × (menu); lh 1 | `--font-title-secondary` `--font-title` `--fs-title-heavy` `--fs-title-plain` `--fs-title-plain-menu` `--lh-title` |
| H2 (judul modal/game over) | Fredoka | 600 | 40 *(turunan)* | `--fs-h2` `--lh-h1` `--ls-h1` |
| Ekspresi kartu | Fredoka | 600 | 48 / 48, tracking 0,02em | `--fs-expr` `--lh-expr` `--ls-expr` |
| Skor besar (game over) | Fredoka | 600 | 64 *(turunan)* | `--fs-score-hero` |
| Nilai HUD | Fredoka | 600 | **24** (Figma 20) / 1,2 | `--fs-value` `--lh-value` |
| Tombol utama | Fredoka | 600 | **28** *(turunan)* | `--fs-button` |
| Teks pil / badan | Fredoka | 500–600 | **16** (Figma 14) / 1,4 | `--fs-body` `--lh-body` |
| Teks besar (daftar Cara Main) | Fredoka | 500–600 | **18** *(turunan)* | `--fs-body-lg` |
| Tag kartu, hint | Fredoka | 600 | **14** (Figma 12) / 1,3, UPPERCASE, tracking 0,05em | `--fs-tag` `--lh-tag` `--ls-tag` |
| Eyebrow HUD | Fredoka | 600 | **12** (Figma 10) / 1,2, UPPERCASE | `--fs-eyebrow` `--lh-eyebrow` `--ls-eyebrow` |

Aturan: angka dan teks UI = Fredoka; **judul game (`.title-line`, §4.14) = Poppins SemiBold 600 untuk kata normal + Montserrat Black 900 untuk kata tekanan, HANYA di judul**; **Titan One HANYA untuk notifikasi combo** (§4.12). Label kecil selalu UPPERCASE + tracking. Angka memakai `font-variant-numeric: tabular-nums` pada skor/timer. Jangan pakai bobot di luar 500/600/700 (kecuali judul: 700/900).

### 3.4 Spasi, radius, garis
- **Spasi** `--space-{2,4,6,8,10,12,14,16,20,22,24,30,40,64,128}` (nama = px di kanvas desain).
- **Radius** `--radius-sm` 8 (kotak centang, badge, tombol di Cara Main), `-md` 12 (ubin bintang), `-lg` 16 (pil, ubin ikon jawab), `-xl` 24 (kartu, panel, sheet), `-full` (tag, lencana, pita, toast, papan, pin).
- **`--radius-button`** (= `-xl`, 24) = SATU-SATUNYA radius untuk semua tombol: tombol utama/sekunder, tombol ikon, tombol jawab, toggle, segmented control, chip. Dipilih karena itu radius paling membulat di antara tombol saat audit. Pil, tag, dan badge bukan tombol dan tidak memakainya. Tombol baru wajib memakai token ini.
- **Garis** `--border-1` (kartu), `--border-2` (pil, tombol), `--ring-width`/`--ring-offset` (fokus).

### 3.5 Bayangan
`--shadow-pill`, `--shadow-bar`, `--shadow-key` (tombol ikon 3D), `--shadow-answer-{left,right}` (+`-pressed`), `--shadow-btn-primary` (+`-pressed`), `--shadow-btn-off`, `--shadow-inset-tile`, `--shadow-sheet`, `--shadow-toast`, `--shadow-beam/pin/base/stand`, `--shadow-title`.
Bayangan tombol terdiri dari **dasar solid** (tampak seperti ketebalan tombol) + **glow** lembut.

### 3.6 Gerak
Durasi `--dur-{instant,fast,base,slow,tilt,tilt-reset,enter,verdict,shake,pop,rock}`; easing `--ease-{out,in-out,pop,reset}` dan `--spring` (diganti `linear()` pegas oleh JS bila didukung).
Jarak tekan tombol 3D `--press-travel` (8) dan `--press-travel-sm` (4). Z-index `--z-{bar,overlay,toast,flash}`.

### 3.7 Responsif & area aman
`--u`, `--safe-{top,right,bottom,left}` (`env(safe-area-inset-*)`), `--gutter`, `--tap-min`. Varian layar sempit (`@media (max-width: 720px)`) hanya mengubah token (padding HUD, jarak antarblok, padding kartu).

---

## 4. Komponen

Semua komponen ada di `src/ui/components/` (pabrik DOM: `createX(...)`) dan `src/styles/components/*.css`. **Hanya memakai token.**

**Aturan tombol 3D (kedalaman bayangan):** bayangan solid di bawah tombol (`--depth-3d` = 4 untuk tombol standar, `--depth-3d-lg` = 8 untuk tombol utama merah dan tombol jawab) hanya cat, tidak masuk ukuran layout. Setiap tombol 3D karena itu wajib menambah `margin-block-end` sebesar kedalamannya (`--_depth` pada `.btn`, `.answer`, `.switch`; `padding-block-end: var(--depth-3d)` pada wadah `.chip` / `.seg__opt`) supaya jarak visual antar-elemen sama dengan jarak layout (`gap`). Pengecualian: `.icon-btn` di HUD (posisinya ditentukan baris HUD). Jangan menambal jarak per layar; tombol 3D baru cukup memakai pola ini.

State yang wajib ada pada komponen interaktif: **default · hover · pressed · disabled · focus-visible · selected/checked** (bila relevan) + **feedback** (khusus tombol jawab).

### 4.1 Tombol utama / sekunder — `.btn`
| | Primer `.btn--primary` | Sekunder `.btn--secondary` |
| --- | --- | --- |
| Default | latar `--btn-primary-bg`, garis `--btn-primary-line`, radius 24, bayangan `--shadow-btn-primary`, teks putih `--fs-button` | latar putih, garis `--btn-secondary-line` 2px, bayangan `--shadow-key`, teks `--btn-secondary-text` |
| Hover | naik `--lift`, glow menguat | naik `--lift` |
| Pressed | turun `--press-travel`, bayangan solid hilang (`-pressed`) | turun `--press-travel-sm` |
| Disabled | `--btn-off-*`, turun `--press-travel-sm`, tidak bisa diklik | sama |
| Focus | cincin `--focus-ring` (`--ring-width`, offset `--ring-offset`) | sama |
Tinggi minimum `--tap-min`.

### 4.2 Tombol ikon — `.icon-btn`
40 × 40 (`--icon-btn`), putih, garis 2px slate-300, radius 16, `--shadow-key`, ikon 20. Area sentuh diperluas ke ≥ 48px lewat `::after`. Pressed: turun + bayangan hilang. Pakai untuk Jeda (HUD).

### 4.3 Tombol jawab (panah tebal kiri/kanan) — `.answer`
Kiri biru (`--side-left-*`), kanan koral (`--side-right-*`). Tinggi `--answer-h`, radius 24, garis 2px, bayangan 3D (`--shadow-answer-*`). **Panah tebal berekor** (ikon `arrowLeft`/`arrowRight`, SVG inline, viewBox 48 × 32) berdiri langsung di muka tombol, tanpa ubin (A50): putih solid (`currentColor`), sudut membulat (garis + isi sewarna, `stroke-linejoin: round`), lebar `--answer-arrow` = `clamp(96u, 40cqi, 112u)` (±40% lebar tombol lewat `container-type: inline-size` pada `.answer`; batas atas menjaga tinggi panah ≤ 60% tinggi tombol). Bayangan = `filter: drop-shadow(0 --answer-arrow-depth 0 --_solid)` pada pembungkus `.answer__arrow`, dengan `--_solid` = `--side-left-solid`/`--side-right-solid` (satu tingkat lebih gelap dari tombol; abu `--btn-off-solid` saat disabled). Panah kiri adalah CERMIN panah kanan di dalam SVG (`matrix(-1 0 0 1 48 0)`, bukan `scaleX` CSS), sehingga bayangan tetap jatuh ke BAWAH di kedua tombol. Pressed: panah ikut turun bersama tombol dan bayangannya mengecil (`--answer-arrow-depth-pressed`). `aria-hidden` pada panah; `aria-label` tombol tetap.

**Mengganti ikon panah:** ubah `body`/`viewBox` `arrowRight` di `src/ui/components/icons.ts` (dan cerminkan untuk `arrowLeft`), lalu sesuaikan `--answer-arrow`/`--answer-arrow-depth` di `tokens.css`. Varian alternatif **B** (dua nada, tidak dipakai): tambahkan di dalam `<g>` yang sama sebuah path kedua dengan `d` yang sama dan kelas `arrow__shade`, dengan CSS `.arrow__shade { fill: var(--_solid); opacity: .2; clip-path: inset(50% 0 0 0) }` (bagian bawah panah tampak bernada lebih gelap = efek mengilap). Dipilih A karena lebih tegas/kontras di ukuran kecil (360px); B menurunkan kontras badan panah.
| State | Perilaku |
| --- | --- |
| Default | seperti Figma |
| Hover | naik `--lift` |
| Pressed (`:active`) | turun `--press-travel`, bayangan solid → 0 |
| Disabled | `--btn-off-*`, turun `--press-travel-sm` (belum bisa dijawab / sedang animasi) |
| Focus-visible | cincin `--focus-ring` |
| `data-feedback="good"` | animasi pop (denyut kecil); tanpa lencana/ikon |
| `data-feedback="bad"` | goyang horizontal; tanpa lencana/ikon |

### 4.4 Box soal (speech bubble) — `.expr-card` (`--left` / `--right`)
Box putih bersudut `--radius-xl` dengan **ekor kecil membulat di tengah bawah** yang menunjuk objek, **menempel di atas objeknya** dan ikut naik-turun bersama objek saat jungkat-jungkit miring, tanpa ikut berputar (teks selalu tegak). Isi: tag "SISI KIRI/KANAN" (pil kecil) + ekspresi + satu baris nilai "= N" yang HANYA ada setelah menjawab (lihat "Dua keadaan tinggi" di bawah).
- **Dua keadaan tinggi (A59):** (1) **belum menjawab** = box hanya setinggi tag + ekspresi + padding normal (`--bubble-pad`): tanpa `min-height`, tanpa baris nilai (tinggi 0), tanpa ruang cadangan; (2) **setelah menjawab** (`data-result` terpasang di kedua box, bersamaan) = baris nilai melebar sebesar tinggi nilai (`--fs-body` × `--lh-body`) + `--question-answer-gap` (0,25em dari font nilai; bukan angka tetap), jadi kedua box bertambah sama besar. Teknik: `.expr-card__value` = grid `0fr → 1fr` (`--dur-base` 200 ms, `--ease-out`) dengan pembungkus klip `.expr-card__value-clip` (`overflow: hidden`, `min-block-size: 0`); nilai muncul bersama lewat opacity/pop yang sudah ada. **Arah melebar = ke atas**: kartu `position: absolute` dengan `inset-block-end: 0` pada jangkar nol-ukuran, sehingga tepi bawah dan ekor tetap di titik yang sama dan objek, jungkat-jungkit, tombol, HUD tidak bergeser (kenaikan tinggi terkurung di kartu absolut). Menciut ke tinggi awal **langsung** saat ronde baru (transisi hanya di keadaan `[data-result]`; box sedang tak terlihat), jadi tidak ada sisa lebar atau kilatan, juga saat menjawab beruntun cepat. Reduced-motion: tinggi berubah langsung (aturan global). Ini pengecualian dari aturan "animasi hanya transform/opacity": tinggi dianimasikan pada satu kartu absolut kecil karena `scaleY` akan mendistorsi ekspresi dan ekor.
- **Warna:** garis 1px biru muda (kiri, `--bubble-line-left`) dan merah muda (kanan, `--bubble-line-right`), turunan 55% dari `--side-*-line` ke putih; bayangan halus senada (`--side-*-glow`) lewat `filter: drop-shadow` pada wadah, sehingga garis dan bayangan menyambung mulus sampai ke ekor. **Warna teks soal satu token** `--color-question-text` untuk kedua sisi dan semua tipe (tambah, kurang, kali, bagi, pecahan, desimal); tanpa warna per sisi/operator/tipe dan tanpa opacity pada kondisi normal.
- **Ekor:** `.expr-card__tail` = persegi `--bubble-tail` dirotasi 45° dengan latar dan garis yang sama (sudut ujung membulat). Posisi ekor terpisah dari posisi box: box digeser `--bubble-shift` (terdaftar `@property <length>`) agar tidak keluar tepi jungkat-jungkit (`--bubble-edge`), sedangkan ekor tetap di tengah objek (`left = 50% − shift`, dibatasi `--bubble-tail-min` dari sudut).
- **Penempelan di objek:** kartu dipasang di dalam `.seesaw__item` lewat jangkar nol-ukuran `.seesaw__anchor` di puncak objek yang sebenarnya (`--item-top` = bagian kosong di atas gambar, `Item.top` di `items.ts`, default 0) dikurangi `--bubble-gap` dan `--bubble-tail-depth` (ujung ekor berjarak satu token spasi kecil dari objek). Jangkar diputar BALIK `rotate(-tilt)` dengan transisi/durasi yang sama seperti papan, jadi rotasi bersih 0. Lebar box `--bubble-w` ≈ 40–48% lebar jungkat-jungkit (`cqi`).
- **Ekspresi:** `data-size="s|m|l|xl"` mengecilkan ekspresi panjang (font mengikuti lebar box lewat `cqi`; 'xl' boleh dua baris); pecahan bertumpuk (`.frac`). Box tumbuh ke atas (ekor tetap) untuk pecahan bertumpuk. Soal akar, pangkat, dan kurung sudah dihapus dari game.
- **Aksesibilitas:** `aria-label` membacakan kata ("Sisi kiri: 2 kali 21", pecahan "3 per 7 kurang 2 per 5", lewat `spokenLabel`); ekspresi mentah di `data-expr` (untuk pengujian). Ekor `aria-hidden`. Jungkat-jungkit game memakai `role="group"` (bukan `img`, supaya box terbaca pembaca layar).
- **Ketahanan:** diuji dengan ekspresi terpanjang tiap tipe (pecahan Hard, desimal 3 angka, 2 digit × 2 digit, 1980 ÷ 20, dll.) di 360–1920px dan landscape, datar dan miring: tanpa overflow, tanpa keluar layar, tanpa menimpa HUD/judul/tombol/titik tumpu/box lawan; font terkecil ≥ 12px.
| State | Perilaku |
| --- | --- |
| Default | box putih, garis dan bayangan senada sisi |
| `data-result="win"` | overlay hijau: latar `--good-soft`, garis `--good-line`; HANYA saat jawaban benar (pada box yang dipilih = sisi yang lebih berat); baris "= N" tampil |
| `data-result="faded"` | sisi benar saat jawaban SALAH: tanpa overlay/warna/ikon; box + objek di sisi itu di-fade (opacity `--opacity-faded` = 0,65, transisi opacity `--dur-base`) dengan opacity pada **daun** (`.expr-card` dan `img` di dalam `.seesaw__item[data-faded]`), BUKAN pada `.seesaw__item` (lihat A65); teks tidak dipudarkan lebih jauh; baris "= N" tampil |
| `data-result="wrong"` | overlay merah: latar `--bad-soft`, garis `--bad-line`, glow `--alpha-glow-rose`; HANYA pada box yang dipilih pemain bila salah; geometri, lapisan, durasi, dan easing sama persis dengan `win`; teks tidak dipudarkan (kontras terjaga); baris "= N" tampil |
| `data-result="lose"` | box yang tidak dipilih dan tidak benar (hanya muncul saat jawaban benar; tidak ikut `faded`): baris "= N" tampil, teks soal dan tag agak pudar (opacity .6) |
| Antar ronde | ikut animasi masuk/keluar objek (opacity + scale); posisi absolut → tanpa layout shift; tinggi kembali ke keadaan awal (tanpa baris nilai) seketika |

### 4.5 Pil — `.pill` (+ `--score`, `--time` di HUD; `--level`, `--combo` di statistik game over)
Latar & garis 2px per keluarga warna, radius 16, `--shadow-pill`, padding 8 × 16. Bagian: `.pill__icon`, `.pill__text` > `.pill__label` (eyebrow) + `.pill__value`. Lencana bintang skor = `.star-tile`.
**Skor (HUD):** hanya lencana bintang + angka (tanpa kata "SKOR"); teks tersembunyi "Skor" untuk pembaca layar, tanpa `aria-live` (tidak berisik). Lebar stabil: `tabular-nums` + `--score-min-w`.
**Waktu (HUD, `.hud-time`):** tanpa kotak dan tanpa tulisan; ikon jam (`clock`, garis 2,2, `--hud-time-icon`, tinggi `1em` = tinggi angka) di kiri angka (`--hud-time-text`), jarak `--space-8`. `role="timer"`, `aria-live="off"`, teks tersembunyi "Sisa waktu"; lebar stabil (`tabular-nums` + `--hud-time-min-w`). Layar game over tetap memakai `.pill--time` berkotak untuk "Akurasi".
HUD saat bermain **hanya**: skor, waktu bersama ruangan, dan tombol menu (`#btn-pause`, ikon jeda, label "Menu (P)"). Tingkat, pengali, dan combo tetap dihitung engine tetapi tidak ditampilkan.
Waktu: `.is-low` (≤ 10 detik) → angka dan ikon merah (`--bad-bg`) dan berdenyut (skala `low-time`); dengan `prefers-reduced-motion` tanpa denyut, diganti garis bawah statis pada angka (bukan hanya warna). SFX tick tidak berubah.

### 4.6 Tombol simbol — `.sym-btn` (dan toggle Musik/SFX)
Persegi `--control-min-h` (48 × 48, area sentuh ≥ 48), **hanya simbol, tanpa teks**: putih, garis 2px `--line-control`, `--radius-button`, ikon `--icon-md`, bayangan 3D `--shadow-key` dengan kompensasi `margin-block-end` (`--_depth`). Fokus: cincin. Pabrik: `createSymbolButton` (`src/ui/components/controls.ts`) untuk "?" Cara Main (`#btn-howto`, di ruang tunggu siswa) dan X Tutup (`#btn-howto-close`); `aria-label` + `title` = nama tombol.
**Toggle Musik / Efek suara — `.sym-btn--audio`:** SATU komponen, `createAudioToggle({ id, kind })` + `setAudioToggle`, dipakai di semua tempat (hanya di pop-up Menu siswa, `#tgl-music-pause`/`#tgl-sfx-pause`; tidak ada tempat lain). Ukuran dan gaya sama dengan "?" (satu baris `.toggles`, di tengah). `aria-label`/`title` "Musik" dan "Efek suara"; status lewat `aria-pressed` (true = nyala). **Nyala** = keluarga hijau (`--pill-level-*`), ikon penuh. **Mati** = latar putih, ikon memudar (`--opacity-faded`) **dan** coretan diagonal (ikon `strike`, garis bawah selatar latar supaya memotong ikon; muncul lewat `opacity` + `transform` skala `--strike-from-scale`). Bentuk coretan = isyarat selain warna. Transisi hanya opacity/transform; `prefers-reduced-motion` ditangani aturan global di `motion.css`.

### 4.7 Segmented control — `.seg` (radio asli)
Opsi sejajar; terpilih = keluarga `--seg-selected-*` (ungu) + ✓ + bayangan 3D hilang (tampak "rata"), posisi tidak bergeser supaya baris tetap sejajar; tidak terpilih = putih 3D. Navigasi panah keyboard bawaan radio. Dipakai di pengaturan ruangan guru: Kesulitan (3 kolom) dan Durasi `.seg--4`. Jenis soal memakai chip (§4.8).

### 4.8 Chip/checkbox — `.chip` (checkbox asli) — dipakai untuk **Jenis soal** di pengaturan ruangan (boleh lebih dari satu; tidak ada "Campuran": memilih beberapa jenis = campuran buatan guru; minimal satu, toast "Pilih minimal 1 jenis soal")
Kartu kecil min 48px dengan kotak centang 24px berisi ✓. Tercentang = latar `--pill-time-bg`, garis `--pill-time-line`, bayangan 3D hilang, kotak terisi biru + ✓ (posisi tidak bergeser). **Mode ringkas** (HP: ≤ 720px, dan landscape pendek) memakai chip berupa ikon: grid 3 kolom × 2 baris; ikon SVG satu keluarga (+, −, ×, ÷, pecahan bersusun 1 di atas 2 dengan garis pecahan (A64), 0,5; garis 2,1–2,4, `--chip-icon`); teks tetap ada tetapi tersembunyi secara visual (`.chip__label`) dan input punya `aria-label` nama lengkap; kotak ✓ disembunyikan (permintaan pemilik proyek); garis chip tercentang sama tebal dengan versi web; status dibaca dari bentuk, bukan hanya warna: chip tercentang "rata" (bayangan 3D hilang) + latar biru muda, sedangkan chip mati terangkat (3D) dan putih; semantik checkbox asli tetap untuk pembaca layar. Desktop/tablet (> 720px) tetap bertuliskan teks dalam grid dua kolom (tiga baris); tidak ada chip "Mix", tombol "Pilih semua", maupun "Hapus semua" (A46). Tipe terakhir tidak bisa dimatikan: toast "Pilih minimal 1 tipe soal".

### 4.10 Badge — `.badge`
Pil info kecil (mis. lencana kesulitan di game over/ringkasan) memakai keluarga pil level.

### 4.11 Modal / bottom sheet — `.overlay` + `.sheet`
Scrim `--surface-scrim` + blur. Desktop: kartu tengah (radius 24, `--shadow-sheet`). Layar sempit: **bottom sheet** menempel di bawah (radius atas 24, area aman bawah). Fokus terkunci di dalam dialog, Esc menutup. **Tombol X (Tutup)** opsional (`createModal({ closeButton })`, `.sheet__close`): `.sym-btn` 48px di pojok kanan atas, elemen lengket sehingga tetap terlihat walau isi panel di-scroll; judul diberi ruang di kedua sisi. Panel lebih tinggi dari layar scroll di dalam (`.sheet`, `overflow-y: auto`). Pop-up **Menu** siswa (`#overlay-pause`): judul "Menu", catatan `.sheet__note` "Waktu tetap berjalan." (waktu ruangan tidak bisa dijeda), dua toggle Musik/SFX (`.sym-btn--audio`, §4.6), lalu `.sheet__actions` (Lanjut / Keluar dari Ruangan; di landscape pendek sejajar dalam kolom agar tidak melebihi tinggi layar). Teks tebal di daftar "Cara Main" (`.sheet__list b`) memakai `--fw-semibold` (600), bukan Bold 700; Fredoka Variable menyediakan bobot 600 secara asli.

### 4.12 Notifikasi combo arcade — `.combo-notice` (`data-level="1…5"`, `data-kind="warmup|rise|max"`)
Teks besar bergaya arcade, **tanpa pil/wadah** (tanpa latar, border, radius, bayangan wadah, ikon), tepat di bawah judul, menempel di tepi kanan layar dan meluncur dari luar. Teks sumber tetap `comboNoticeText` ("COMBO 3", "COMBO ×2!" … "COMBO ×5!", "MAKS ×5 · 25"); visualnya dipecah menjadi **kata** ("COMBO"/"MAKS"), **angka pengali** (1,6 × kata, `--combo-num-ratio`), dan **streak** kecil ("· 25", 0,8 ×).
- **Kapan muncul** (`game/combo-notice.ts`, konfigurasi `config/combo.ts`): streak 3 (pemanasan, tingkat 1), tiap pengali naik (streak 5, 10, 15, 20 = tingkat 2–5), lalu tiap +5 setelah ×5 (25, 30, …; tingkat 5). Jawaban salah tidak memunculkan apa pun. Hanya presentasi: skor, timer, dan logika combo tidak disentuh.
- **Anatomi:** `.combo-notice` (lapisan selebar layar, `overflow-x: clip` → tidak ada scroll horizontal walau teks di luar layar) > `.combo-notice__slot` (dianimasikan; `transform`/`opacity`; menempel di tepi kanan + `max(--gutter, --safe-right)`) > `.combo-notice__face` (condong + denyut) > `__word` / `__num` / `__extra`. Tiap kata tiga lapis: teks asli transparan (hanya ukuran), `::before` = kontur gelap tebal (`-webkit-text-stroke` 2 × `--combo-stroke`, sisi dalam tertutup isi), `::after` = isi gradasi (`background-clip: text`). Bayangan keras "timbul" ke kanan-bawah = `--shadow-combo-text` (`drop-shadow` tanpa blur). Tanpa `paint-order`, jadi sama di semua browser. Dekoratif: `aria-hidden`, `pointer-events: none`, tidak bisa difokus; pengumuman lewat live region game (`#sr-status`, teks sama, tanpa membaca dekorasi).
- **Gaya:** font `--font-combo` = **Titan One** 400 (HANYA notifikasi ini; `public/fonts/`, 10,7 KB, OFL; dimuat lewat `document.fonts.load` saat layar game dirakit). Huruf kapital, condong `--combo-skew` (8°) + `--combo-rotate` (3°): masuk dari kanan → condong ke kiri, searah gerak. Kontras: kontur `--combo-outline` (slate-900) vs latar game 17:1; kontur vs isi: kuning 14:1, oranye ±6:1, dasar gradasi merah-oranye (rose-600) 3,8:1 = yang terendah, lolos ≥ 3:1 untuk teks besar.
- **Tingkat** (objek konfigurasi = token di `tokens.css`; partikel di `config/combo.ts`): panas isi atas→bawah `--combo-fill-a/b/c-{top,bottom}` (A kuning = tingkat 1–2, B oranye = tingkat 3, C merah-oranye = tingkat 4–5); ukuran `--combo-notice-scale-1…5` (0,78 / 1 / 1,08 / 1,16 / 1,24) × `--fs-combo-word` = `clamp(1.125rem, min(8vw, 3.6dvh), 44u)` (mengikuti lebar dan tinggi layar; tingkat 5 "MAKS ×5 · 25" tetap muat di 320px); partikel `COMBO_NOTICE.particles` = 0, 6, 8, 10, 14 (titik asal di tengah teks, menyebar ke kiri/atas/bawah, ke arah dalam layar).
- **Posisi (relatif judul, bukan angka tetap):** `--combo-notice-top = game-pad-top + --fs-title-heavy × (--lh-title + 0,28) + --space-8` (tinggi judul + tinta "BERAT?" yang miring turun ±0,28 × ukuran di bawah kotaknya). Di landscape pendek (judul disembunyikan) jangkarnya di bawah HUD (`game-pad-top + space-4`). Ruang vertikal antara judul dan box soal sempit di desktop (≈ −13…67px) tetapi di sisi layar kosong (460–650px) sehingga tidak bertemu box; di HP ≥ 390×844 ruangnya 92–150px; hanya 360×640 + soal pecahan Hard + papan miring yang bisa menimpa tepi atas box (tag "SISI …", ±30px; teks soal mulai 33–47px di bawah tepi atas box) selama ±1 dtk (A57).
- **Desktop (lebar > 720px dan tinggi > 520px; A66):** titik asal = **tepi kiri tombol Pause** (sisi yang menghadap area utama), dibatasi kolom konten game: `--combo-anchor-inset` = `max(--combo-pause-inset + --icon-btn, --combo-column-inset)`, diturunkan dari token tata letak HUD/kolom (`--hud-max-w`, `--space-64`, `--safe-right`, `--main-max-w`, `--gutter`), tanpa angka tetap dan tanpa membaca layout lewat JS. Slot rata-kanan di titik itu, `transform-origin: 100% 50%` (mekar dari tepinya); posisi vertikal tetap di bawah judul. Animasi `combo-notice-appear`: masuk dari tidak terlihat (opacity 0, skala `--combo-scale-from` 0,4) sambil bergeser pendek `--combo-slide-x` (`clamp(24px, 40u, 48px)`) dari kanan ke posisi akhir dengan mekar overshoot (`--combo-scale-overshoot` 1,12) ±0,25 dtk → tahan ±1,04 dtk (denyut `combo-pulse`) → keluar bergeser `--combo-slide-x` lagi ke KIRI (searah gerak masuk) sambil memudar dan mengecil (`--combo-scale-out`); combo baru saat yang lama tampil = `combo-notice-swap-desktop` (hantam kecil di tempat lalu keluar searah). Arah tetap satu sisi (masuk dari kanan, condong ke kiri), tidak bergantian. Seluruhnya di dalam viewport (tanpa scroll horizontal). Mobile (portrait ≤ 720px dan landscape HP) tidak berubah: tetap meluncur dari tepi kanan layar.
- **Animasi** (`--dur-combo-notice` 1800 ms, hanya `transform`/`opacity`/`scale`, keyframes di `motion.css`): `combo-notice-in` masuk meluncur dari luar tepi dengan "hantaman" (overshoot `--combo-notice-overshoot-x`) ±0,25 dtk → tahan ±1,1 dtk dengan denyut ringan (`combo-pulse`, properti `scale`) → keluar ke sisi yang sama sambil memudar ±0,3 dtk. Combo baru saat yang lama masih tampil memakai `combo-notice-swap` (hantam kecil di tempat; satu elemen, tidak menumpuk). Dibersihkan pada `animationend`. **Reduced-motion (semua layar):** hanya fade singkat di posisinya (tanpa luncuran, denyut, partikel). Tidak berulang saat pop-up/resize (hanya dipicu oleh `show()`).
- **Bunyi dan getar**: `'combo'` di `services/audio.ts` memainkan `comboNotes(level)` (`services/combo-sfx.ts`): arpeggio naik triangle + lapisan oktaf sinus, 3 nada (pemanasan, lebih lembut) sampai 7 nada + denting kilau (tingkat ≥ 4), akar naik per tingkat, dimulai `COMBO_SFX.delay` setelah bunyi jawaban benar. Volume `COMBO_SFX.volume` (< volume 'correct'). Mengikuti toggle SFX dan aturan autoplay. Haptic berjenjang (`COMBO_HAPTIC`).
- **Dihapus dari versi pil:** kapsul (latar/border/radius/bayangan), ikon api/bintang + kedipan tingkat 5, kilau menyapu kapsul (tak ada wadah untuk disapu), token `--combo-notice-{bg,line,text,icon}-*`, `--shadow-combo-notice(-hot)`, `--fs-combo-notice`, `--combo-notice-icon`.

### 4.13 Toast — `.toast`
Pil gelap (slate-800), teks putih, `--shadow-toast`, muncul dari bawah. `role="status"`.

### 4.13 Jungkat-jungkit — `.seesaw`
Konsep "Klasik Cerah" + awan (A61), gaya datar seperti Fluent Emoji Flat: bulat, cerah, TANPA kontur gelap; bayangan datar sederhana dan sorot satu tingkat lebih terang. Koordinat desain 576 × 260 (`--ss-*`, unit `--ss-u`, `--ss-w` = lebar kotak).
- **Bagian bergerak** (`.seesaw__beam`, satu-satunya yang berputar; `transform: rotate(var(--tilt))`, transisi `--dur-tilt` + pegas, TIDAK diubah): papan + dua dudukan objek + jangkar box soal (diputar balik, rotasi bersih 0).
  - **Titik putar:** pusat grup = pusat papan = (288; 129,5) (`--ss-group-y` 67,5, `--ss-group-h` 124, `transform-origin: 50% 50%`). Sudut ±`--ss-tilt` (12°).
  - **Papan** `.seesaw__plank`: x24, lebar 528, tinggi 20, pil bulat `--ss-plank-fill` (amber-400); sisi bawah = bayangan datar `--shadow-beam` (`--ss-plank-edge`, amber-600); sorot `.seesaw__shine` (`--ss-plank-shine`, amber-200); dua kenop bulat di ujung (`--ss-plank-knob`, `::before/::after`).
  - **Titik dudukan:** pusat kiri (x82) dan kanan (x499); slot objek 72 × 72 (`--ss-item-size/-left-x/-right-x`), dasar slot 4 satuan di bawah sisi atas papan (`--ss-item-bottom` 56) sehingga objek duduk rapat di permukaan, tegak relatif papan, dan ikut miring. Dasar objek = dasar slot (viewBox objek sudah dirapatkan, lihat §9).
- **Bagian diam** (tidak berputar; SVG inline atau elemen CSS; `aria-hidden`, tanpa animasi; urutan DOM = urutan tumpuk): langit `.seesaw__sky` (dua awan di samping objek, di bawah box soal; dua bintang kecil), tanah `.seesaw__base` (elips luar + elips dalam + bayangan di bawah penumpu), rumput `.seesaw__grass`, penumpu `.seesaw__stand` (segitiga bulat, separuh kanan lebih gelap, garis sorot kiri; `src/ui/components/seesaw-art.ts`, warna lewat kelas → token), lalu papan, lalu baut `.seesaw__pin` (bulat rose-500 + sorot + bayangan datar; di atas papan), lalu pil hasil. Papan di atas penumpu, baut di atas papan.
- **Token** (`tokens.css`): `--ss-plank-*`, `--ss-pin-*`, `--ss-stand-{light,main,dark}`, `--ss-ground-{outer,inner,shadow}`, `--ss-grass`, `--ss-cloud(-shade)`, `--ss-star`; geometri `--ss-*` (satuan desain). Warna papan kuning dan objek Fluent berwarna/abu-abu tidak menyatu (abu-abu tetap jelas di atas kuning).
- **Aturan dekorasi:** statis, ringan (tanpa raster), pelan: awan putih lembut (hampir menyatu dengan latar), bintang dan rumput kecil, tidak menarik perhatian dari soal dan objek; tidak boleh ditambah elemen yang bergerak atau menimpa area box soal, tombol, atau judul. Fokus visual tetap pada objek dan soal.
- **Tata letak di layar game (A65):** papan-area (`.game__board`) memusatkan blok visual (box soal + papan). *Desktop* (landscape, tinggi > 520px): papan × `--ss-scale` (1,1; 8–12% diminta, dipilih 10%) dan margin atas papan = `--ss-overhang` (tinggi box soal yang menjorok di atas papan, 0,0995 × lebar papan) + selisih `--gap-seesaw-answers` − `--gap-title-cards`, sehingga jarak judul → box teratas ≈ jarak dasar papan → tombol jawab (selisih rata-rata ≤ 3px; per ronde ±10px karena puncak objek berbeda-beda). *HP portrait* (≤ 720px): `--game-pad-top` 28 (judul turun), papan menempel ke dasar papan-area dengan jarak `--ss-bottom-share` (0,2) × tinggi papan-area (jarak ke tombol ≈ 15% tinggi layar, sebelumnya ±22–28%); titik dudukan objek in-game digeser `--game-item-inset` (16 satuan) ke dalam lewat kelas `.seesaw--game` (papan, ekor, dan jungkat-jungkit beranda tidak berubah); geseran box memakai `--bubble-edge` = `--bubble-screen-margin` (≈ 16px di 360px) − `--gutter` + `--bubble-tilt-room` (20 satuan: box terdorong keluar ±16 satuan saat papan miring ±12° + lonjakan pegas), jadi box ≥ 15px dari tepi layar baik datar maupun miring (lonjakan pegas sesaat ≥ 12px); `--bubble-w` dibatasi 42cqi supaya dua box tidak bertumpuk di layar ≤ 330px (≥ 360px tidak berubah). Landscape HP dan tablet portrait tidak berubah.
- **Kontrak yang dijaga:** satu papan berputar di satu titik tumpu tengah; dua dudukan simetris; sisi berat turun, sudut tetap; box soal dan ekornya tidak ikut berputar (jangkar tidak berubah); penumpu dan tanah diam, papan tidak menembus tanah saat miring penuh (±55 satuan di ujung; tanah di y230); hanya transform/opacity, tanpa layout shift; `prefers-reduced-motion` seperti sebelumnya.

---

### 4.14 Judul — `.title-line` (`createTitle(id, variant)`, `src/ui/components/title.ts`)
Satu komponen untuk judul layar game (`variant="ingame"`: "Mana yang lebih **BERAT?**", `#question`) dan layar judul (`variant="menu"`: "**BERAT** Mana?", `#game-title`). Gaya kata identik; varian hanya mengatur teks, urutan kata, jarak, dan ukuran kata normal. Elemen `<h1>`, teks sungguhan; urutan DOM = urutan visual = urutan baca ("Mana yang lebih Berat?" / "Berat Mana?"), jadi tanpa `aria-label`. **Kata tekanan** (`.title-line__emphasis`) = SATU penanda untuk warna merah, ukuran besar, Montserrat Black kapital, dan animasi miring; kata lain `.title-line__plain` (Montserrat Bold, slate, tidak kapital, tidak pernah bergerak). Kata tekanan ditulis "Berat?"/"Berat" di DOM dan dikapitalkan lewat `text-transform` (pembaca layar tidak mengeja huruf).
- **Susunan:** satu baris di semua lebar (flex, baseline sejajar, rata tengah), tanpa pecah baris. In-game: normal → tekanan, jarak `--title-gap-ingame` (0,27 × tekanan). Menu: tekanan "BERAT" di depan, "Mana?" normal lebih kecil (`--fs-title-plain-menu` = 0,5 × tekanan) di belakang, jarak `--title-gap-menu` (0,26 × tekanan). Jarak lama 0,43 × tekanan = celah tinta ≈ 0,94 em kata normal (≈3 × spasi normal; akar "renggang" = flex gap, bukan line-height/word-spacing); dirapatkan ≈ 27% (celah tinta 37 → 27 px di 1440). Di layar sempit font mengecil mengikuti lebar viewport (`--fs-title-heavy: clamp(1.5rem, 9.2vw, 72u)`); lebar total in-game ≈ 9,3 × tekanan, jadi tetap muat di 320–430px.
- **Gaya (diukur dari gambar referensi `judul-miring.png`, u = 1,25):** kata normal **Poppins SemiBold 600** (`--font-title-secondary`, `--fw-semibold`; sebelumnya Montserrat Bold 700, A58), slate-800 (`--title-plain`); kata tekanan Montserrat Black 900, huruf kapital, rose-500 flat (`--title-emphasis`), 72u; letter-spacing 0; tanpa bayangan/outline. Kemiringan ±5° pada kata tekanan: lihat "Animasi" di bawah.
- **Animasi ("BERAT?" miring karena keberatan)** — hanya pada `.title-line__emphasis` (in-game "BERAT?" termasuk tanda tanya; menu "BERAT" saja); kata normal tidak pernah bergerak dan tidak bergeser (transform tidak memengaruhi tata letak). Berlaku di layar judul dan layar game.
  - **Fase:** (1) lurus selama `--title-tilt-delay` (700ms); (2) jatuh ke `--title-tilt-angle` dengan **overshoot** lalu pantulan kembali (satu pantulan, tidak bergoyang): `title-tilt-fall` (makin cepat, `--title-tilt-ease`) sampai sudut × `--title-tilt-overshoot`, lalu `title-tilt-settle` (`--title-tilt-ease-settle`) ke sudut akhir; total `--title-tilt-duration` (450ms), bagian jatuh = `--title-tilt-impact` (0,6); (3) menetap miring selama layar tampil (`data-tilt="done"`). Getaran halus `title-tilt-shake` (`translate` vertikal, `--title-shake-amp`/`--title-shake-duration`) dan SFX "buk" (`thud` yang sudah ada, mengikuti toggle SFX) dipicu tepat saat benturan (akhir fase jatuh).
  - **Menyetel:** sudut = `--title-tilt-angle` (searah jarum jam; diukur dari gambar referensi 5,1–5,4°, awal 5,3°); titik tumpu = `--title-tilt-origin` (sudut kiri-bawah huruf B, cocok dengan gambar); kecepatan = `--title-tilt-delay` / `--title-tilt-duration`; kuat pantulan = `--title-tilt-overshoot` (1 = tanpa pantulan; 1,35 ≈ 7,2° di puncak); jatuh/pantul lebih "berat" lewat `--title-tilt-ease` dan `--title-tilt-impact`. Semua cukup diubah di `tokens.css`.
  - **Pemicu:** `playTitleTilt()` (`components/title.ts`) dipanggil `showScreen('home'|'join'|'game')` (router) SETIAP layar berjudul masuk: aplikasi dibuka, kembali ke beranda/form gabung, permainan dimulai. TIDAK diputar ulang saat ronde berganti, pop-up Cara Main/Menu, atau ubah ukuran jendela. Urutan: set lurus (`idle`) → tunggu `document.fonts.ready` (maks. 2 dtk, font gagal tetap jalan) dan tab terlihat → `data-tilt="play"` (CSS animation) → `done`. Satu timer (batas font) + listener dibersihkan saat selesai/dibatalkan; panggilan baru membatalkan yang lama.
  - **Aturan:** hanya `transform`/`translate` (60fps), `will-change` hanya selama `play`; keadaan awal lurus (tanpa kilatan miring), keadaan akhir lewat `data-tilt="done"`; tidak ada layout shift (transform tidak memengaruhi tata letak; ruang kemiringan di bawah); tidak menunda tombol, jawaban, maupun timer (murni CSS pada satu elemen teks); teks tetap teks sungguhan, pembaca layar membaca judul sekali. **prefers-reduced-motion:** tanpa animasi, getar, maupun SFX; "BERAT?" langsung miring statis di `--title-tilt-angle` (sesuai gambar referensi).
- **Ruang kemiringan:** padding `--title-room-block/inline` dibatalkan margin negatif (tidak menambah tinggi tata letak) dan tidak ada `overflow: hidden` pada pembungkusnya.
- **Font:** self-host di `public/fonts/` (woff2 latin: Poppins 600 dan Montserrat 900, lisensi OFL ikut disalin), `font-display: swap`, keduanya di-preload dari `index.html`. Cadangan "Poppins Fallback" (109,5%) dan "Montserrat Fallback" (108%) = Arial Bold dengan `size-adjust` dan override ascent/descent supaya tidak ada layout shift (diuji dengan font diperlambat 2 detik: selisih lebar < 1px, tinggi sama, CLS 0). Montserrat 700 dihapus (tidak terpakai lagi).
- **Kontras:** kata normal 13,6:1; kata tekanan rose-500 di atas latar 3,4:1 (lolos untuk teks besar ≥ 3:1, di bawah 4,5:1; mengikuti gambar referensi, A54).

### 4.15 Kolom teks — `.tfield` (`createTextField`, `src/ui/components/text-field.ts`)
Label di atas (`<label for>`, gaya eyebrow), kolom tinggi `--field-h` (≥ 48px), radius `--radius-button`, garis `--field-line`, teks `--fs-field` (≥ 16px agar iOS tidak memperbesar halaman). Fokus: cincin `--focus-ring`. Error: teks `--field-error` di bawah kolom (`role="alert"`, `id` = `<id>-error`), kolom diberi `aria-invalid` dan garis merah. Kolom kode: huruf kapital otomatis, `--ls-code`, `autocapitalize="characters"`, maks 6; kolom nama `autocomplete="nickname"`, maks 15 karakter.

### 4.16 Kode ruangan — `.room-code`
Kode 6 karakter besar (`--fs-room-code`, `--ls-code`, `--room-code-text`, `tabular-nums`) dengan eyebrow "KODE RUANGAN". Hitung mundur siswa (`.countdown`) memakai `--fs-countdown`, angka besar `aria-hidden`; pembaca layar mendengar baris status `aria-live` ("Permainan dimulai dalam 3…"); tanpa animasi.

### 4.17 QR — `.qr` (`createQr`, `src/ui/components/qr.ts`)
SVG dari `qrcode-generator` (koreksi galat M) dalam kotak putih `--qr-bg` dengan padding `--qr-pad` (zona tenang), modul `--qr-ink`, sisi `--qr-size`. `role="img"` + `aria-label` berisi link lengkap. Link teks dan tombol **Salin Link** selalu ada di sampingnya (QR bukan satu-satunya jalan).

### 4.18 Daftar siswa / peringkat — `.plist` (`createPlayerList`, `src/ui/components/player-list.ts`)
Satu komponen untuk lobi guru (kisi avatar + nama, `layout: 'grid'`, kolom otomatis `--pick-cell` min., tanpa tumpang tindih), layar pantau dan hasil guru (peringkat + skor + benar/salah), dan papan hasil siswa. Baris: lencana peringkat (`--plist-rank*`, seri berbagi nomor), nama, nilai `tabular-nums`. Baris milik siswa sendiri ditandai `--plist-self-*` **dan** tag teks "kamu" (bukan hanya warna). Siswa terputus/keluar diredupkan + keterangan teks. Tinggi maks `--plist-max-h`, scroll di dalam; daftar kosong menampilkan teks penjelas.

### 4.19 Avatar — `.avatar` (`createAvatar`, `src/ui/components/avatar.ts`)
Karakter siswa: hewan + aksesori di atas kepala, digambar dari sprite SVG tunggal (`<symbol>` disisipkan sekali, avatar = `<svg viewBox="0 0 100 100">` dengan `<use>`; penempatan aksesori per kombinasi dari `avatars.meta.json`). Props `{animal, accessory}` + ukuran: `xs` (`--avatar-xs`, tumpukan teman), `sm` (`--avatar-sm`, baris daftar), `thumb` (`--avatar-md`, kotak pemilih dan kisi lobi guru), `hero` (`--avatar-hero`, ruang tunggu). Dekoratif (`aria-hidden`) bila ada nama di sampingnya; berdiri sendiri memakai `role="img"` + nama ("Kucing memakai Mahkota"). Dipakai di ruang tunggu siswa, lobi dan papan skor guru (`.plist`), dan papan hasil siswa.

### 4.20 Ruang tunggu siswa — `.wait` (`createWaitScreen`, `src/ui/screens/student-screens.ts`)
Mobile-first, satu kolom: chip kode ruangan (`.room-chip`) → avatar besar di atas lingkaran lembut (`.wait__hero`, `--avatar-hero-*`) + sapaan nama → pemilih (`.seg` 2 tab **Hewan** / **Aksesori** + kisi `.pick-grid` 4 kolom × 2 baris, sel `--pick-cell` = 72px dengan avatar `thumb` 56px) → status "Menunggu guru memulai…", tumpukan avatar teman (maks 5, tumpang tindih `--avatar-stack-overlap`, lalu "+N") dengan jumlah siswa, ringkasan pengaturan, Cara Main + Keluar. Di tab Aksesori tiap sel menampilkan hewan pilihan siswa memakai aksesori itu; "tanpa aksesori" = ikon lingkaran dicoret (`ban`). Sel terpilih: cincin `--pick-selected-line` + lencana centang (bukan hanya warna), `aria-pressed`, fokus keyboard terlihat. Avatar utama "pop" kecil saat diganti (`avatar-pop`, hanya `transform`; mati bila `prefers-reduced-motion`). Sel dinonaktifkan saat hitung mundur (karakter terkunci). ≥ 768px: avatar di kiri, pemilih di kanan (lebar maks `--wait-max-w`). Tanpa tombol "Siap".

### 4.21 Layar ruangan (`src/styles/screens/room.css`)
- **Beranda guru** (`#screen-home`): hanya judul (varian menu) + jungkat-jungkit dekoratif + satu tombol utama **Buat Ruangan**.
- **Pengaturan** (`#screen-setup`): kartu `--setup-max-w` berisi dua `.seg` (Kesulitan, Durasi) dan satu grup chip (Jenis soal), tombol **Buka Ruangan** (utama) dan **Kembali** (sekunder).
- **Lobi guru** (`#screen-lobby`): `.host`, dua kolom di ≥ 900px (kiri: kode + QR + link; kanan: kisi siswa), satu kolom di bawahnya; lebar `--host-max-w`. **Pantau** (`#screen-live`): lihat §4.22.
- **Gabung** (`#screen-join`): satu kartu `--panel-max-w` di tengah. **Ruang tunggu** (`#screen-wait`): lihat §4.20. Layar yang bisa lebih tinggi dari viewport memakai `.screen--scroll`.
- Layar guru saat bermain = papan skor (§4.22); layar hasil guru dan siswa = podium (§4.23). Tampilan gameplay siswa tidak berubah.

### 4.22 Papan skor guru — `.board` (`createScoreboard`, `src/ui/components/scoreboard.ts`)
Layar guru saat bermain (`#screen-live`, kelas layar `.screen--stage`) hanya berisi papan skor live: bilah atas `.stage__bar` (ikon jam + sisa waktu | judul kecil "Papan Skor" | tombol **Akhiri**) dan maks **5** baris teratas; sisanya tidak ditampilkan. Panggung gelap: gradien `--stage-bg` (indigo-900 → purple-950, palet yang sudah ada), baris transparan `--stage-row-bg`, baris peringkat 1 diberi penekanan halus (`--stage-first-bg/-line`, lencana peringkat amber). Baris: peringkat, avatar (`thumb`), nama, skor (rata kanan, `tabular-nums`, lebar min `--board-score-min-w`); tinggi `--board-row-h` (72–80px), jarak `--board-gap` (8–12px), font nama/skor `--fs-board` (≥ 28px), lebar maks `--board-max-w` (900px). Gerak: tiap siswa = satu baris DOM yang menetap (kunci id); posisi = `transform: translateY(var(--_i) × --board-step)` dengan `transition` `--dur-board-move` (400ms ease-in-out), jadi saat peringkat bertukar baris meluncur tanpa lompat (tanpa mengukur DOM; tanpa urut ulang DOM yang memutus transisi). Skor naik dengan hitung-naik `--dur-board-count` (500ms, easeOut; JS `countValue`). Baris keluar 5 besar turun satu slot sambil memudar lalu dihapus; baris masuk memudar (`board-row-in`, hanya opacity). `prefers-reduced-motion`: transisi/animasi instan, skor langsung loncat ke nilai akhir. Urutan DOM visual bisa berbeda dari peringkat, jadi daftar visual `aria-hidden` dan ada daftar teks `.sr-only` yang urut benar. Tombol **Akhiri** memakai `createButton({ variant: 'ghost', small: true })`: datar, tanpa kedalaman 3D (`--_depth` 0, jadi tidak perlu margin kompensasi), area sentuh tetap ≥ 48px.

### 4.23 Layar hasil dan podium — `.podium` (`createResultBoard`, `src/ui/components/podium.ts`)
Satu komponen untuk layar hasil guru (`#screen-result`) dan siswa (`#screen-over`), di panggung gelap yang sama. Podium: juara 1 di tengah (blok tertinggi `--podium-h-1`), 2 di kiri (`-h-2`), 3 di kanan (`-h-3`); tiap slot = avatar `lg` (`--avatar-lg`), nama (maks 2 baris), skor, lencana peringkat di atas blok (juara 1 amber). Slot kosong (pemain < 3) tetap menempati tempatnya (`visibility: hidden`), jadi tata letak tidak bergeser. Animasi masuk: slot naik berurutan 3 → 2 → 1 (`podium-rise`, `--podium-step` 450ms, hanya transform/opacity). Di bawahnya daftar peringkat 4 dan seterusnya (`createPlayerList({ tone: 'stage' })`, tinggi 5 baris `--result-list-h`, sisanya di-scroll; baris sendiri digulirkan ke tengah). Siswa: di atas podium "Kamu peringkat N" besar + "dari M siswa" + skor, baris/podium sendiri ditandai "kamu" (bukan hanya warna), satu baris statistik kecil di bawah (`statsText`), lalu **Keluar**. Guru: judul "Hasil Akhir" + alasan selesai, tombol **Main Lagi** (utama) dan **Tutup Ruangan** (sekunder), tidak ada yang lain. 360px: tiga kolom `minmax(0, 1fr)`, nama diberi `overflow-wrap: anywhere` + line clamp.

## 5. Layout layar game

```
┌───────────────────────── HUD (bar putih 90%, blur) ─────────────────────────┐
│ [Skor]                  [Waktu] atau [♥♥♥♥♥]                      [⏸]    │
├──────────────────────────────────────────────────────────────────────────────┤
│               Mana yang lebih  BERAT?   (judul, Poppins 600 + Montserrat 900)         │
│        [ SISI KIRI 32 + 15 ]             [ SISI KANAN 23 × 3 ]                │
│                ▽ (ekor)                          ▽ (ekor)                    │
│              (benda kiri)  ── jungkat-jungkit 576 × 260 ──  (benda kanan)     │
│                    [   ←  (biru)  ]   [  →  (koral)  ]                        │
└──────────────────────────────────────────────────────────────────────────────┘
```
- Isi utama dibatasi `--main-max-w` (1024) dan rata tengah. Box soal ada di dalam jungkat-jungkit (menempel di atas objek), tombol jawab `--answers-max-w` (473).
- HUD satu baris di semua lebar (skor kiri, waktu/hati tepat di tengah, jeda kanan); tinggi mengikuti tombol jeda (≥ 48px). Tagline tidak ada di layar game (infonya ada di Cara Main dan beranda); ruangnya dipakai box soal di atas objek (jungkat-jungkit terpusat di area yang lebih tinggi; A51). Tidak ada footer/petunjuk keyboard di layar game (A49): pintasan (←/→/A/D menjawab, Spasi/P jeda) tetap berfungsi dan dijelaskan di Cara Main. `.game` menambah `env(safe-area-inset-bottom)` pada padding bawah agar tombol jawab tidak tertutup home indicator.
- Layar yang bisa di-scroll (judul, game over) memakai `--screen-pad-start` / `--screen-pad-end` (padding bawah = 40 + area aman) dan kontainer isinya `flex: none` supaya padding bawah ikut terhitung saat di-scroll.
- Layar sempit (≤ 720px): box soal mengecil dengan teks mengikuti lebar box (`cqi`), judul pertanyaan mengikuti lebar viewport (tetap satu baris di 360px), tombol jawab tetap besar.
- **Landscape pendek** (tinggi ≤ 520px, mis. HP miring): tata letak dua kolom. Kiri = jungkat-jungkit (di dasar kolom, ruang di atasnya untuk box soal, termasuk saat miring); kanan = tombol jawab bertumpuk. Judul disembunyikan. `--u` mengikuti tinggi 560 (bukan 992).

```
┌ HUD: [Skor]              [Waktu / ♥♥♥]            [⏸] ┐
│   [ SISI KIRI ]    [ SISI KANAN ]         [ ← ]       │
│  ── benda ── jungkat-jungkit ── benda ──   [ → ]       │
└────────────────────────────────────────────────────────┘
```

## 6. Aturan pemakaian

**Boleh**
- Menambah warna/ukuran baru **hanya** dengan menambah token di `tokens.css` (dan mendokumentasikannya di sini, ditandai "turunan" bila tidak ada di Figma).
- Membuat komponen baru dari komponen yang ada (komposisi) dan memakai token semantik.
- Memakai `--u` untuk semua ukuran yang harus ikut skala.

**Tidak boleh**
- `#hex`, `rgb()`, `hsl()`, nama warna, `px/rem/vw/dvh` mentah, `ms/s` mentah, `z-index`/`font-weight`/`line-height` angka polos di luar `tokens.css`.
- Gaya baru (warna aksen baru, radius baru, font baru) tanpa menambah token dan mencatat di §10.
- Menganimasikan properti selain `transform` dan `opacity` (kecuali perubahan state sekali jalan seperti warna latar saat hover).
- Menyampaikan benar/salah hanya dengan warna.
- Area sentuh di bawah 48px.

## 7. Aksesibilitas
- Kontras teks ≥ 4,5:1 (token "turunan" untuk teks kecil: `--pill-combo-label` (game over), `--pill-time-label`, `--side-right-tag-text`, `--text-emphasis`). Ikon besar ≥ 3:1.
- Fokus selalu terlihat (`--focus-ring`). Radio/checkbox memakai elemen asli, toggle suara memakai `aria-pressed`.
- `prefers-reduced-motion`: animasi dipangkas ke `--dur-instant`, tanpa goyang/partikel, wobble papan dimatikan.
- Hasil dibacakan lewat `role="status"`.

## 8. Responsif
| Lebar | Perubahan |
| --- | --- |
| ≥ 1280 × 992 | persis Figma kecuali bagian HUD/tagline yang disederhanakan (A40) |
| 961–1279 | `--u` mengecil mengikuti viewport |
| 721–960 (tablet portrait) | padding HUD mengecil; papan, kartu, tombol jawab selebar isi (orientasi portrait) |
| ≤ 720 | token padding/jarak mengecil; box soal lebih ringkas (`--bubble-pad`); modal menjadi bottom sheet |
| Landscape pendek (tinggi ≤ 520) | tata letak dua kolom (lihat §5), `--u` mengikuti tinggi 560 |

## 9. Aset
- **Benda (A60)**: 36 objek **Microsoft Fluent Emoji gaya Flat** (MIT; HANYA Flat, tanpa skin tone) di `public/assets/objects/<id>.svg`, data di `src/config/items.data.ts` (dihasilkan `scripts/build-objects.mjs`). Aturan: (1) **Warna**: tiap warna Fluent dilunakkan (kroma × 0,85, terang +6%) lalu dipetakan ke warna palet game (skala Tailwind seperti `tokens.css`), jadi selaras dengan UI; (2) **Kontur**: garis tebal rata di sisi luar (0,04 × sisi terpanjang ≈ 1,4 px di slot HP 43 px), sudut membulat, warna = nuansa gelap dari warna dominan objek (HSL terang 0,42 × aslinya, 0,16–0,30; `tone: 'dark'`, bawaan) — hanya Gelembung, Kepingan salju, Bola bowling, dan Roket yang memakai nada lembut (`tone: 'soft'`: warna jenuh dominan, terang 0,34–0,55); dihitung `scripts/build-objects.mjs`, bisa ditimpa per objek lewat `outline` (A62); (3) **Ukuran**: `viewBox` dirapatkan ke isi + kontur; skala sisi terpanjang terhadap slot = `lg` 1 / `md` 0,86 / `sm` 0,72 (hanya bobot visual tampilan), kotak gambar `--item-scale` terpusat dan menempel di dasar slot (`.seesaw__item img`), jadi dasar objek menyentuh papan dan objek terpusat di titik dudukan; (4) **Jangkar ekor**: `--item-top` = 1 − tinggi tampil objek (dari skala dan aspek) → ujung ekor box soal selalu berjarak `--bubble-gap` dari puncak objek dan di tengah objek (diuji untuk 36 objek di 360/768/1920/landscape); (5) **Isi**: campuran terlihat berat/ringan/menengah (kategori kosmetik; tidak memengaruhi hasil), tidak lebih dari ±10% abu-abu, jelas di 43 px; **dikecualikan**: orang dan bagian tubuh, bendera, simbol agama/politik, senjata, bom, alkohol, rokok, tengkorak, simbol bahaya, dan apa pun yang tidak ramah anak; (6) **Pemuatan**: berkas terpisah (bukan di-bundle), total ±87 KB, `<img>` (id gradasi tidak bentrok), hanya pasangan ronde berikutnya yang di-decode lebih dulu, cache service worker `bm-v4`; (7) lisensi MIT Fluent disertakan di `public/assets/objects/LICENSE-fluent-emoji.txt` dan README. Menambah objek: README "Menambah atau mengganti objek".
- **Ikon aplikasi / OG**: `public/favicon.svg` + `icons/icon-maskable.svg` (PNG dibuat `node scripts/make-icons.mjs`); `public/og-image.png` ditangkap dari komponen asli (judul, dua kartu, jungkat-jungkit).
- **Penumpu jungkat-jungkit**: SVG inline di `src/ui/components/seesaw-art.ts` (bukan berkas aset), warna lewat token (§4.13).
- **Ikon UI**: SVG inline (`src/ui/components/icons.ts`) berwarna `currentColor`/token.

## 10. ASUMSI DESAIN (tidak ada di Figma — mohon ditinjau/digambar)

| # | Keputusan turunan | Dasar |
| --- | --- | --- |
| A1 | State hover/pressed/disabled/focus semua tombol (lihat §4) | pola tombol 3D Figma: bayangan solid = tinggi tekan |
| A2 | Tombol nonaktif memakai slate-300/200/400 | kebalikan dari tombol aktif; slate-400 ditambahkan |
| A3 | Umpan balik jawaban: box yang dipilih hijau bila benar / merah bila salah (sisi benar di-fade saat salah, A53), pil "Benar!/Salah" (teks saja) di atas pin; tanpa ikon ✓/✗ (lihat A52) | diganti A52 |
| A4 | Latar "Benar" emerald-700 dan "Salah" rose-700 (teks putih) | emerald/rose Figma terlalu terang untuk teks putih kecil |
| A5 | Teks kecil memakai varian lebih gelap (rose-700, sky-700, orange-700) | kontras Figma 3,1–3,8:1 < 4,5:1 |
| A9 | Skor berformat Indonesia (3.650), bukan "3,650" | bahasa UI Indonesia |
| A10 | Ikon bintang SVG, bukan glyph font | glyph FreeSans tidak konsisten antar perangkat |
| A11 | Judul layar judul memakai gaya H1; H2 (40) dan skor besar (64) adalah ukuran turunan | layar tidak ada di Figma |
| A12 | Tombol "Main" memakai gaya tombol koral 3D, tombol sekunder memakai gaya tombol ikon | konsisten dengan tombol Figma |
| A13 | Panel pengaturan = kartu putih 24px; segmented terpilih = gradasi pil mode; chip tercentang = keluarga biru langit; toggle suara nyala = keluarga hijau | memakai keluarga warna yang sudah ada |
| A14 | Game over: kartu putih tengah, pita "REKOR BARU!" gradasi kuning, statistik berupa pil per keluarga warna | konsisten dengan pil HUD |
| A15 | Pause/Cara Main = modal; di layar sempit = bottom sheet | pola mobile umum |
| A17 | Tombol ikon 40px diperluas ke 48px lewat area transparan | aturan area sentuh 48px |
| A18 | Spasi menjeda game hanya bila fokus tidak di tombol/input | footer Figma menyebut "Spasi / P"; tidak merusak keyboard standar |
| A19 | (digantikan A48) Cincin timer sebagai indikator progres | ikon Figma berupa cincin |
| A20 | (digantikan A60) Semua benda adalah SVG yang digambar untuk proyek ini dalam satu gaya (A45) | aset Figma hanya tersedia untuk bulu/gajah |
| A21 | Elips abu-abu tengah latar dan persegi `#f4f7fb` di belakang bulu (`17:657`) diabaikan | tidak terlihat di screenshot / artefak |
| A22 | Durasi & easing animasi diwarisi dari implementasi sebelumnya | Figma statis |
| A23 | Tilt papan 12° (sebelumnya 14°) | papan Figma lebih lebar |
| A24 | (digantikan A54: kata tekanan judul kini flat rose-500) Gradasi "Berat?" mulai dari koral (campuran oranye 54% + merah muda), bukan kuning | diukur dari screenshot Figma: gradasi membentang di seluruh judul, kata terakhir hanya menampilkan 73–100% |
| A25 | Ukuran judul pertanyaan `--fs-h1` ikut lebar viewport di layar sempit; judul layar judul memakai `--fs-hero` (60) | satu baris di 360px |
| A26 | Layout landscape pendek dua kolom (kartu+papan kiri, tombol jawab kanan) | Figma hanya 1280 × 992 |
| A27 | (A54: tagline di beranda juga dihapus; kalimatnya tetap ada di pop-up Cara Main) Tagline "Berat = hasil hitungan…" hanya di beranda; dihapus dari layar game (A40) | permintaan pemilik proyek |
| A28 | Kartu menang: cincin hijau + latar hijau muda; kalah: ekspresi memudar; nilai "= N" sebagai pil gelap menempel di tepi bawah (ikon ✓ dihapus oleh A52) | diganti A52 |
| A30 | Pil statistik game over memakai keluarga warna pil HUD (rekor=kuning, akurasi=biru langit, combo maks=merah muda, benar=hijau; lihat A63) | konsisten dengan HUD |
| A31 | Tombol jawab: yang tidak dipilih menjadi abu-abu saat hasil ditampilkan; yang dipilih tetap berwarna dan beranimasi (pop / goyang), tanpa lencana (A52) | diganti A52 |
| A34 | Layar judul: tombol Main + rekor berada di kolom kiri di bawah jungkat-jungkit; kolom kanan hanya pengaturan dan satu baris Musik · SFX · "?" (dua kolom seimbang; landscape pendek juga dua kolom). Pesan "Pilih minimal 1 tipe soal" memakai toast (A46) | rapi, tanpa baris kosong |
| A35 | Orientasi portrait: papan, kartu, dan tombol jawab memakai lebar penuh isi (bukan 576/672/473 satuan) | terlihat kecil di tablet portrait |
| A36 | Tombol game over "Ubah Pengaturan" diganti "Ke Beranda" (id `btn-home`); menu Jeda tetap "Keluar ke Menu" | tujuannya layar judul; "beranda" = istilah layar itu |
| A37 | Semua tombol 3D mengompensasi kedalaman bayangan lewat margin (lihat §4); tombol jawab di desktop turun 8 → `--game-pad-bottom` 56 → 48 agar posisinya tetap sama dengan Figma | tombol merah terlihat dempet dengan elemen di sekitarnya |
| A38 | Satu `--radius-button` (24) untuk semua tombol; tombol ikon HUD 40px menjadi bulat penuh di desktop | konsistensi radius |
| A39 | (digantikan A49) Footer keyboard disembunyikan di ≤ 960px | — |
| A40 | HUD game disederhanakan: tidak ada pil Tingkat, pil Mode (+ badge EXP), pil Combo, tombol Mute, dan wadah/tulisan "Nyawa"; tagline dihapus dari layar game. Level, combo, dan pengali tetap berjalan di engine. Nyawa = hanya ikon hati (penuh terisi, hilang outline) | permintaan pemilik proyek (bar ringkas); Figma menang diganti keputusan ini |
| A41 | Musik/SFX dipindah ke pop-up Dijeda (komponen `.sym-btn--audio` yang sama dengan beranda, dua toggle terpisah, tersimpan); pintasan keyboard M dan petunjuknya dihapus | mute tidak lagi di bar; M membisukan keduanya sehingga tidak sejalan dengan dua toggle terpisah |
| A42 | (digantikan A57) Notifikasi combo di pojok kanan atas area main; di HP portrait menutupi sebagian judul sesaat karena tidak ada ruang kosong lain pada lebar 360–430 | judul bukan elemen interaktif/informatif; kartu, papan, dan tombol tetap bebas |
| A43 | SFX `bonus` (+2 detik) dihapus: ia selalu jatuh di streak yang sama dengan notifikasi combo, sehingga menyatu ke arpeggio combo (teks "+2 detik" tetap melayang) | mencegah tiga bunyi bertumpuk (benar + combo + bonus) |
| A44 | Tingkat notifikasi: 1 = pemanasan (streak 3), 2–5 = pengali; setelah ×5 tetap tingkat 5 sebagai pengingat tiap +5 streak | konsisten dengan SFX combo lama yang berbunyi tiap kelipatan 5 |
| A45 | (digantikan A60) Gajah dihapus dari daftar benda (sulit dikenali) dan dekorasi beranda memakai bulu + batu. Bulu, kapas, bantal, dumbel digambar ulang agar jelas di ±42px: bulu bergerigi dengan tangkai, kapas = buah kapas dengan kelopak cokelat + batang + daun, bantal lavender berumbai + lipatan tengah, dumbel hijau tebal. `og-image.png` dibuat ulang tanpa gajah (`scripts/make-og.mjs`) | benda lama mirip daun / awan / mentega; bantal kuning menyatu dengan papan kuning |
| A46 | Pemilihan tipe soal disederhanakan: chip "Mix", tombol "Pilih semua", dan "Hapus semua" dihapus (Figma menampilkannya; prompt pemilik proyek menang). Banyak tipe tercentang = soal campuran, tiap sisi memilih tipe merata dari daftar (boleh beda tipe). Ringkasan: daftar tipe, atau "Semua tipe" bila keenamnya aktif. Pengaturan lama ber-"mix" dimigrasi menjadi keenam tipe. Tidak ada ekspresi bonus (sudah dihapus sebelumnya), jadi tidak ada perilaku khusus saat keenam tipe aktif | permintaan pemilik proyek; satu cara memilih lebih sederhana |
| A47 | Beranda dirapikan (Figma menampilkannya; prompt pemilik proyek menang): teks "Selisih minimal … • Salah = … • skor …" di bawah kesulitan dan ringkasan "Medium • Time Attack • Tambah, Kali" di bawah Main dihapus; tombol "Pengaturan" dan mekanisme lipat dihapus di semua ukuran (pengaturan selalu tampil; desktop memang tidak pernah punya tombol itu); "Cara Main" menjadi tombol ikon "?" di baris Musik/SFX; chip tipe soal berupa ikon 3 × 2 tanpa kotak centang di HP (≤ 720px dan landscape pendek); pil Nyala/Mati disembunyikan di HP; landscape pendek memakai dua kolom (hero kiri, pengaturan kanan); hiasan jungkat-jungkit beranda diperkecil di HP agar 390 × 844 tanpa scroll | beranda ringkas; info yang sama ada di Cara Main |
| A48 | Indikator HUD dirapikan (prompt pemilik proyek menang atas Figma): kata "SKOR" dan "WAKTU" dihapus; waktu tanpa kotak, ikon jam di kiri angka (ikon cincin progres dan `.timer-ring*` dihapus, A19 tidak berlaku); skor tetap berkotak. Satu warna teks soal (`--color-question-text`): akar masalah lama = `--side-left-expr` (sky-950) berbeda dari `--side-right-expr` (purple-950); kedua token dihapus. State kalah (opacity .6, kontras 4,0:1) sengaja tidak diubah, dilaporkan ke pemilik proyek | bar atas lebih ringkas; teks soal seragam |
| A49 | Footer petunjuk keyboard (komponen `.keybar`, `.keyhint`, `.keycap`) dihapus dari layar game di semua ukuran, termasuk versi web (Figma menampilkannya; permintaan pemilik proyek menang). Pintasan keyboard tetap berfungsi dan dijelaskan di Cara Main. Ruang 62 di bawah dipakai area main | game lebih bersih; info yang sama ada di Cara Main |
| A50 | Tombol jawab memakai panah tebal berekor ala arcade (varian A: putih solid + bayangan satu tingkat lebih gelap) menggantikan chevron "<" ">"; ubin kaca 64 dihapus (panah langsung di muka tombol). Cara Main: keycap "<" ">" diganti lencana panah kecil berwarna tombol (dekoratif, kata "biru"/"merah" tetap di teks); README/DESIGN menyebut "panah kiri/kanan". Token `--answer-tile`/`--answer-icon` tetap (dipakai layar game over) | permintaan pemilik proyek; panah lebih tegas dan terbaca sekilas |
| A51 | Box soal berbentuk speech bubble dengan ekor, menempel di atas objek (target pemilik proyek; Figma menampilkan dua kartu di atas papan). Baris kartu dikeluarkan dari alur layout sehingga jungkat-jungkit dan objek bergeser ke atas ±35–104px (disetujui); di landscape pendek papan di dasar kolom. Nilai "= N" menjadi baris kecil di dalam box (bukan pil di tepi bawah yang bertabrakan dengan ekor). aria-label memakai kata ("2 kali 21"). Tag "SISI KIRI/KANAN" sudah ada dan dipertahankan | benda dan box kini berdekatan; pembaca layar membaca soal dengan jelas |
| A52 | Feedback jawaban tanpa ikon (permintaan pemilik proyek): lencana ✓ di box, lencana ✓/✗ di tombol, dan ikon di pil "Benar!/Salah" dihapus. Penanda visual = overlay warna pada box yang dipilih (hijau bila benar; merah `--bad-line`/`--bad-soft` bila salah; sisi benar saat salah di-fade, lihat A53). Tombol yang dipilih TIDAK diberi overlay (merah di atas tombol merah tidak terbedakan, hijau menjadi keruh di atas biru/merah); penandanya gerak yang sudah ada (pop / goyang). Isyarat nonvisual: `#sr-status` (aria-live polite) mengumumkan "Benar…"/"Salah…" tiap jawaban, gerak, SFX, haptic. Berlaku untuk `prefers-reduced-motion`: overlay tetap tampil, gerak dimatikan | box lebih bersih; makna tidak hanya lewat warna karena ada teks pil, aria-live, dan gerak |
| A53 | Sisi benar saat jawaban SALAH tidak lagi berwarna hijau, tetapi di-fade out (box + objek, `--opacity-faded`); overlay merah pada jawaban yang dipilih dan seluruh state benar tidak berubah. Nilai 0,65 (bukan 0,35–0,5 yang diminta awal) karena teks soal di bawah 0,6 gagal kontras 4,5:1 (0,5 = 3,1:1; 0,65 = 4,7:1); alternatif "hanya box-hantu + objek 0,4 dengan teks tegas" ditolak pemilik proyek demi kesederhanaan. Tombol jawab tidak ikut di-fade. aria-live "Salah. Sisi … yang lebih berat: …" sudah menyebut sisi benar | permintaan pemilik proyek; keterbacaan nilai dijaga |
| A54 | Judul game memakai Montserrat (pembuka 700, aksen 900 kapital, rose-500 flat) sesuai gambar referensi pemilik proyek (menggantikan Fredoka + gradasi, A24). Satu komponen `.title-line` di game dan beranda; beranda tetap "Berat MANA?" (keputusan pemilik proyek), game "Mana yang lebih BERAT?". Satu baris di semua lebar (font mengecil di layar sempit). Tagline beranda dihapus (kalimat tetap di Cara Main); font Plus Jakarta Sans, `--font-body`, `--text-emphasis`, `--shadow-title`, `--fs-h1`, `--fs-hero` dihapus karena tidak terpakai. Warna aksen 3,4:1 di atas latar (teks besar, di bawah aturan 4,5:1); alternatif rose-600 = 4,37:1 | permintaan pemilik proyek; gambar referensi menang atas Figma |
| A55 | "BERAT?" dianimasikan: lurus 700ms → jatuh 450ms dengan satu overshoot (≈7,2°) → menetap 5,3° searah jarum jam dari titik tumpu kiri-bawah (diukur dari gambar referensi `judul-miring.png`), diputar sekali tiap layar judul/game masuk. Ditambahkan atas pilihan pemilik proyek: getaran halus dan SFX "buk" saat benturan (memakai SFX `thud` yang sudah ada, tanpa mengubah `audio.ts`; SFX berhenti bila toggle SFX mati, tersembunyi tab, atau audio belum aktif). Reduced-motion = miring statis, tanpa getar/SFX. Overshoot dibuat dengan dua keyframe (cubic-bezier tunggal hanya sanggup ±20%) | permintaan pemilik proyek; gambar referensi menang atas Figma |
| A56 | Revisi judul (permintaan pemilik proyek): (1) jarak kata dirapatkan ≈ 27% lewat token terpisah `--title-gap-ingame` (0,27) dan `--title-gap-menu` (0,26); (2) menu memindahkan penekanan ke "BERAT" (merah, besar, Black, miring) dan "Mana?" menjadi kata normal (Bold, slate, tidak kapital, 0,5 × tekanan; teks menu tetap "Berat Mana?"); in-game tidak berubah selain jarak. Komponen satu dengan `variant`, kelas diganti `__lead/__accent` → `__plain/__emphasis` (token `--title-plain/--title-emphasis`, `--fs-title-plain`) karena kata tekanan tidak lagi selalu di kanan. Parameter animasi tidak diubah | permintaan pemilik proyek |
| A57 | Notifikasi combo menjadi teks arcade tanpa pil (permintaan pemilik proyek): di bawah judul, selalu masuk dari tepi KANAN (pilihan pemilik proyek; tanpa arah bergantian), tanpa ikon, font arcade baru Titan One 400 (10,7 KB, OFL; dipilih dari Titan One/Bungee/Bangers karena paling kecil dan terbaca), kontur + bayangan keras + condong. Ukuran teks mengikuti tinggi layar (opsi A): pada kasus ekstrem (360×640, soal pecahan Hard, papan miring) teks menimpa tepi atas box ±1 dtk tanpa menutupi teks soal. Kilau menyapu pil dihapus (tanpa wadah). Durasi total 1,2 → 1,8 dtk. Pemicu, SFX, haptic, dan logika combo tidak berubah | permintaan pemilik proyek |
| A58 | Kata normal judul ("Mana yang lebih" di game, "Mana?" di menu) diganti dari Montserrat Bold 700 ke **Poppins SemiBold 600** (permintaan pemilik proyek); "BERAT"/"BERAT?" tetap Montserrat Black 900 (warna, ukuran, animasi tidak berubah). Warna, ukuran, huruf kapital, susunan, dan jarak tidak berubah: metrik Poppins 600 hanya −1,4% (lebar "Mana yang lebih") / +0,9% ("Mana?") dengan tinggi huruf kapital sama, sehingga `--title-gap-ingame` dan `--title-gap-menu` tetap. Montserrat 700 (berkas, @font-face, preload, cadangan) dihapus. Cadangan `--font-combo` ("Montserrat") kini hanya punya bobot 900 bila Titan One gagal | permintaan pemilik proyek |
| A59 | Box soal tidak lagi mencadangkan ruang untuk nilai jawaban: `min-block-size` box (`--bubble-min-h`) dan tinggi baris nilai (`--bubble-value-h`) dihapus; box setinggi isi sebelum menjawab dan melebar ke atas sebesar nilai + `--question-answer-gap` setelah menjawab (permintaan pemilik proyek; arah ke atas dipilih karena jangkar sudah di tepi bawah/ekor). Tinggi sebelum menjawab turun ≈ 20–30 px (98–139 → 79–110 px di 360–1920); setelah menjawab ≈ tinggi lama (selisih ≤ 3,5 px karena jarak 0,25em) | permintaan pemilik proyek; layout shift nol karena terkurung di kartu absolut |
| A60 | Semua benda lama (9 SVG gambar-tangan) dihapus dan diganti 36 objek Microsoft Fluent Emoji Flat (MIT) yang diwarnai ulang ke palet game dan diberi kontur (permintaan pemilik proyek). Daftar baru lebih beragam (13 berat, 12 ringan, 11 menengah; abu-abu hanya Gajah, Kuda nil, Batu). Pemasangan: kedua sisi berbeda dan tidak sama dengan objek di sisi yang sama pada ronde sebelumnya (aturan lama: pasangan yang sama dengan sebelumnya dilarang); preload hanya pasangan berikutnya. Dekorasi beranda = Bulu + Batu (Feather + Rock). Tidak diumumkan ke pembaca layar (gambar dekoratif, `alt` kosong) agar `aria-label` jungkat-jungkit tidak berubah. `scripts/make-og.mjs` hanya menyesuaikan id objek (tetap bergaya judul lama; `og-image.png` tidak dibuat ulang) | permintaan pemilik proyek; Fluent Flat jelas di 43 px |
| A61 | Jungkat-jungkit dirancang ulang (permintaan pemilik proyek): konsep **A "Klasik Cerah"** dari 3 konsep pratinjau, ditambah **awan dari konsep C**. Datar tanpa kontur gelap, sorot satu tingkat lebih terang, bayangan datar, selaras dengan objek Fluent Flat. Penumpu kini SVG inline bertoken (aset `stand.svg` dari Figma dan `scripts/build-figma-art.mjs` + `scripts/figma-src/` dihapus), kontur/gradasi papan lama dan baut merah gelap (`--color-red-pin*`, `--pin-*`, `--base-*`, `--shadow-stand`) dihapus; token `--beam-*` tetap hanya untuk pita "REKOR BARU" di layar game over. Geometri, titik putar, dudukan objek, jangkar box soal, sudut, dan animasi miring TIDAK berubah. Awan diletakkan di samping objek (di bawah box soal) agar tidak tertutup box dan tidak mengganggu pil hasil | permintaan pemilik proyek; kontrak jungkat-jungkit dijaga |
| A62 | Nada kontur objek ada dua: `dark` (bawaan: gelap seperti objek lama) dan `soft` (lebih terang dan mengikuti warna jenuh objek). Setelah uji coba kontur lembut untuk semua objek, pemilik proyek mengembalikan nada gelap untuk 32 objek; hanya **Gelembung, Kepingan salju, Bola bowling, dan Roket** yang tetap lembut. Dipilih per objek lewat `tone` di `OBJECTS` (`scripts/build-objects.mjs`); 32 berkas SVG kembali identik dengan versi gelap sebelumnya | permintaan pemilik proyek |
| A63 | Panel game over dirapikan (permintaan pemilik proyek): "Streak maks" → "**Combo maks**" (angka tetap combo terpanjang; teks Bagikan: "combo terpanjang"); label "Pengaturan:" dihapus dari ringkasan (isinya tetap, mis. "Hard • Normal • Tambah, Kali"); info kecil di bawah judul ("Time Attack • Hard") dihapus; box "Benar / Salah" → "**Benar**" dengan isi "**benar / dijawab**" (mis. "12 / 15"; dijawab = benar + salah dari counter engine yang sama dengan akurasi, `RunSummary.answered`; soal yang tampil tetapi belum dijawab tidak dihitung; "0 / 0" aman, akurasi 0). Audio: default ON dan dibuka di gestur pertama (README "Audio"); fade-in musik 1,2 dtk | permintaan pemilik proyek |
| A64 | Empat perubahan UI (permintaan pemilik proyek): (1) Cara Main: jarak antarlangkah `--space-16`, tombol "Mengerti" diganti X (`aria-label` "Tutup", pojok kanan atas, lengket); fokus awal di X, kembali ke "?" saat ditutup lewat X/Esc/klik latar (tidak ada flag "sudah dilihat" atau jalur dari Jeda di kode); (2) Musik/SFX hanya simbol, satu komponen `.sym-btn--audio`, mati = ikon memudar + coretan, `aria-pressed`; `.switch` lama dihapus; (3) beranda "Rekor Saya", nilai memakai `--color-question-text` (13,9:1; sebelumnya cokelat `--pill-score-value`); (4) chip Pecahan kembali ke glyph 1/2 bersusun (sebelumnya pie) | permintaan pemilik proyek |
| A65 | Layout in-game (permintaan pemilik proyek): desktop papan-area +10% dan diturunkan agar jarak judul↔area utama = area utama↔tombol (sebelum → sesudah, rata-rata 14 ronde, judul/tombol: 1280×720 71/129 → 92/93; 1366×768 76/138 → 98/99; 1440×900 93/161 → 114/116; 1920×1080 111/193 → 138/139 px); HP portrait judul + papan turun, objek dan box digeser ke tengah (margin ≥ 15px). **Akar bug box terpotong (Safari/WebKit):** fade jawaban salah dipasang pada `.seesaw__item` (grup opacity) yang membungkus box yang menjorok keluar dan berputar balik (−tilt) di dalam papan yang berputar (+tilt); WebKit memotong grup itu menurut batas layer-nya (potongan diagonal searah kemiringan papan). Direproduksi di Playwright WebKit; diperbaiki dengan memindahkan opacity ke daun (box dan gambar). Chrome tidak terpengaruh | permintaan pemilik proyek |
| A66 | Combo desktop (permintaan pemilik proyek): di desktop (lebar > 720px dan tinggi > 520px, termasuk tablet portrait) combo tidak lagi meluncur dari tepi monitor, tetapi muncul dari tepi kiri tombol Pause (dibatasi kolom konten), mekar sambil bergeser pendek, tahan, lalu bergeser searah sambil memudar; vertikal tetap di bawah judul (jadi ±175–250px di bawah Pause, bukan menimpa HUD); mobile identik dengan sebelumnya | permintaan pemilik proyek |
| A67 | **Mode ruangan** (permintaan pemilik proyek): beranda hanya "Buat Ruangan"; pengaturan guru = Kesulitan + Jenis soal (chip, satu atau lebih, bawaan Penjumlahan + Perkalian) + Durasi; mode Normal/nyawa, pilihan mode, dan "Rekor Saya" dihapus (A13, A34, A46, A47, bagian nyawa A40, bagian beranda A41, dan bagian rekor A14/A30/A64 tidak berlaku lagi). Pita "REKOR BARU!" dihapus dari layar selesai; pil statistik kini Skor, Peringkat (`n / N`), Akurasi, Combo maks, Benar | permintaan pemilik proyek |
| A68 | Tombol jeda menjadi tombol **Menu** (ikon sama, label "Menu (P)"): waktu ruangan tidak bisa dijeda; menu berisi Musik/SFX + Keluar dari Ruangan dengan catatan "Waktu tetap berjalan." | waktu bersama dipegang server |
| A69 | Komponen baru tanpa padanan Figma: kolom teks (§4.15), kode ruangan + hitung mundur (§4.16), QR (§4.17), daftar siswa (§4.18), tata letak lobi/pantau (§4.21), avatar (§4.19), ruang tunggu siswa (§4.20); semua token baru ditandai *turunan* di `tokens.css` dan memakai keluarga warna yang sudah ada | tidak ada di Figma |
| A33 | Skala font teks kecil dinaikkan dari Figma: eyebrow 10→12, tag 12→14, badan/tagline/pil 14→16, nilai HUD 20→24, tombol utama 24→28 (keycap 32→36). Proporsi komponen ikut menyesuaikan lewat padding/tinggi isi | permintaan: font terlalu kecil di Figma, terutama di HP |
| A32 | Gambar OG dan ikon aplikasi digambar ulang dalam palet Figma | produk harus konsisten |
| A70 | Karakter siswa: hanya dua parameter (hewan + aksesori di atas kepala), 8 pilihan masing-masing, gambar Fluent Emoji Flat (MIT) disusun jadi satu sprite oleh `scripts/build-avatars.mjs`; ukuran sentuh/visual avatar dikunci `max(px, …)` agar tidak mengecil di HP (token `--avatar-*`, `--pick-cell`) | tidak ada di Figma; mengikuti permintaan pemilik proyek |
| A71 | Layar guru saat bermain dan layar hasil (guru + siswa) memakai panggung gelap ungu (`--stage-*`) meski aplikasi berlatar terang: untuk proyektor kelas dan sesuai permintaan pemilik proyek (gradien ungu gelap ala papan skor Kahoot). Warnanya dari palet yang sudah ada (indigo-900, purple-950, indigo-200, amber), bukan warna baru; gameplay siswa tetap terang | tidak ada di Figma; permintaan pemilik proyek, token BeratMana diutamakan |
| A72 | Papan skor guru hanya 5 baris teratas; siswa di bawah peringkat 5 tidak ditampilkan (permintaan pemilik proyek). Seri mengikuti urutan server (skor, lalu jumlah benar, lalu urutan masuk) agar baris tidak bolak-balik | tidak ada di Figma |
| A73 | Tombol ghost + kecil (`btn--ghost btn--sm`) untuk aksi yang tidak boleh mencolok (Akhiri): datar, tanpa kedalaman 3D, transparan dengan garis tipis; tetap `--radius-button` dan ≥ 48px | tidak ada di Figma |

## 11. Verifikasi visual & fungsional
- `references/Figma_17-248_game.png` = screenshot sumber; `references/impl_game_1280x992.png` = hasil implementasi (folder `references/` hanya lokal, tidak di-commit) pada ukuran yang sama (selisih geometri ≤ 1–2px; selisih sisanya hanya data berbeda: skor, ekspresi, benda).
- `node scripts/visual/shot.mjs <nama> <lebar> <tinggi> <skenario>` menangkap layar piksel-akurat (Chrome headless, hasil ke `.shots/`); butuh `npm run dev:all`; skenario guru `home setup lobby live result`, siswa `join wait game game-correct game-wrong menu howto over`.
- `npm run e2e` (butuh `npm run dev:all`) menjalankan ±100 pemeriksaan: alur 1 guru + 3 siswa (kode salah, nama kembar, ruangan terkunci, soal sama, skor realtime, sambung ulang, Akhiri, Main Lagi, semua keluar, waktu habis), umpan balik jawaban, combo, menu (P/Esc), Cara Main, tata letak desktop/HP, reduced-motion, area sentuh ≥ 48px, tanpa error konsol.
- `npm run e2e:stage` (butuh `npm run dev:all`): 1 guru + 7 bot yang saling menyalip untuk papan skor live (maks 5 baris, tidak menumpuk, pindah mulus, tinggi baris 72–80px), lalu layar hasil dengan 1, 2, 3, dan 8 pemain, dan hasil siswa di 360px; tangkapan ke `.shots/stage-*.png`; gagal bila ada error console.
- `npm run lint:tokens` memastikan tidak ada warna/ukuran yang di-hardcode di luar `tokens.css`.
