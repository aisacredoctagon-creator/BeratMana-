# Kredit

## Avatar siswa (hewan dan aksesori)

Gambar hewan dan aksesori berasal dari **[Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji)** (gaya *Flat*), © Microsoft Corporation, lisensi **MIT**. SVG mentah diambil dari paket npm [`@iconify-json/fluent-emoji-flat`](https://www.npmjs.com/package/@iconify-json/fluent-emoji-flat) dan disimpan di [`assets/avatar/src/`](assets/avatar/src/) (tanpa hotlink CDN). Game hanya memuat dua berkas hasil olahan `scripts/build-avatars.mjs`: `src/assets/avatar/avatars.sprite.svg` dan `avatars.meta.json`.

Ikon yang dipakai: `cat-face`, `dog-face`, `bear`, `panda`, `tiger-face`, `monkey-face`, `pig-face`, `koala` (hewan) serta `graduation-cap`, `crown`, `top-hat`, `billed-cap`, `womans-hat`, `ribbon`, `cherry-blossom` (aksesori).

Lisensi sumber (MIT, salinan yang sama dengan [`public/assets/objects/LICENSE-fluent-emoji.txt`](public/assets/objects/LICENSE-fluent-emoji.txt)):

```
MIT License

Copyright (c) Microsoft Corporation.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Musik latar

- *Why Did The Crow Cross The Road?*, oleh **RoccoW** (chiptune, rilis "No Copyright Music"), dipakai sebagai musik menu (`src/assets/audio/bgm-menu.*`).
- *Party's Cancelled*, oleh **RoccoW** (chiptune, rilis "No Copyright Music"), dipakai sebagai musik permainan (`src/assets/audio/bgm-game.*`).

Kedua lagu diolah (dipotong, di-loop dengan crossfade, dinormalkan loudness, di-downmix mono, dan di-encode ulang) oleh `scripts/audio-build.mjs`. Berkas MP3 sumber tidak disertakan di repo. Syarat lisensi dan atribusi mengikuti halaman rilis asli dari RoccoW.

Kredit aset lain (font, objek jungkat-jungkit, QR, dll.) ada di bagian "Kredit & lisensi aset" pada [README.md](README.md).
