/**
 * Layar guru: beranda ("Buat Ruangan" + "Ikut Ruangan"), lobi (kode + QR + daftar siswa + pop-up Atur Permainan), bermain,
 * dan hasil. Layar bermain guru = papan skor live semua siswa (di-scroll); layar hasil = podium (dipakai juga siswa).
 * Hanya pabrik DOM: alur dan jaringan ada di host-controller.ts.
 */
import { DIFFICULTIES, DIFFICULTY_CONFIG, QTYPES, QTYPE_INFO, ROOM } from '../../config/difficulty';
import type { Difficulty, QType } from '../../config/difficulty';
import { durationLabel, settingsSummaryLines } from '../../game/settings';
import type { RoomSettings } from '../../game/settings';
import type { HostState, PublicPlayer } from '../../net/protocol';
import { ITEMS } from '../../config/items';
import type { Item } from '../../config/items';
import { createButton, createIconButton } from '../components/button';
import { createChip, createSegmented, createSymbolButton } from '../components/controls';
import { createModal } from '../components/modal';
import type { Modal } from '../components/modal';
import { icon } from '../components/icons';
import type { IconName } from '../components/icons';
import { toast } from '../components/toast';
import { copyText } from '../../services/clipboard';
import { downloadCsv, resultsCsv, resultsFileName } from '../../services/csv';
import { createPlayerList } from '../components/player-list';
import { createResultBoard } from '../components/podium';
import { createResultTable } from '../components/result-table';
import { createScoreboard } from '../components/scoreboard';
import { createQr } from '../components/qr';
import { createTitle } from '../components/title';
import { h, setText } from '../dom';
import { uiSound } from '../ui-sound';
import { formatTime } from '../hud';
import { Seesaw } from '../seesaw';

const findItem = (id: string): Item => ITEMS.find((i) => i.id === id) ?? (ITEMS[0] as Item);

/* ================= beranda ================= */
export interface HomeScreen {
  el: HTMLElement;
  createBtn: HTMLButtonElement;
  /** Selama ruangan dibuat: tombol nonaktif + label "Membuat ruangan…" (cegah tap ganda). */
  setCreating(busy: boolean): void;
  /** Ke alur gabung siswa (layar kode + nama). */
  joinBtn: HTMLButtonElement;
}

/** Halaman pertama: judul, hiasan jungkat-jungkit, tombol utama "Buat Ruangan" dan tombol sekunder "Ikut Ruangan". */
export function createHomeScreen(): HomeScreen {
  const deco = new Seesaw({ rock: true });
  deco.showStatic([findItem('feather'), findItem('rock')]);
  const createBtn = createButton({ id: 'btn-create', label: 'Buat Ruangan', variant: 'primary' });
  const joinBtn = createButton({ id: 'btn-join-room', label: 'Ikut Ruangan' });
  const el = h(
    'main',
    { id: 'screen-home', class: 'screen screen--title', 'aria-labelledby': 'game-title' },
    h(
      'div',
      { class: 'title title--single' },
      h('section', { class: 'title__hero' }, createTitle('game-title', 'menu'), deco.el, h('div', { class: 'play-block play-block--pair' }, createBtn, joinBtn)),
    ),
  );
  const createLabel = createBtn.querySelector('span') as HTMLElement;
  return {
    el,
    createBtn,
    joinBtn,
    setCreating(busy) {
      createBtn.disabled = busy;
      createBtn.setAttribute('aria-busy', String(busy));
      setText(createLabel, busy ? 'Membuat ruangan…' : 'Buat Ruangan');
    },
  };
}

/* ================= form pengaturan soal (pop-up "Atur Permainan" di lobi) ================= */
const QTYPE_ICON: Record<QType, IconName> = {
  add: 'plus',
  sub: 'minus',
  mul: 'times',
  div: 'divide',
  fraction: 'fraction',
  decimal: 'decimal',
};

interface SettingsForm {
  /** Isi form (tiga kelompok pilihan) untuk dimasukkan ke pop-up. */
  fields: HTMLElement[];
  value(): RoomSettings;
  set(s: RoomSettings): void;
}

/** Tingkat kesulitan, Jenis soal (satu atau lebih; banyak jenis = soal diacak), dan Durasi. */
function createSettingsForm(): SettingsForm {
  const diff = createSegmented({
    name: 'difficulty',
    legend: 'Tingkat kesulitan',
    options: DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_CONFIG[d].label })),
  });
  const chipInputs = new Map<QType, HTMLInputElement>();
  const chips = h('div', { class: 'chips' });
  for (const t of QTYPES) {
    const c = createChip({ value: t, label: QTYPE_INFO[t].name, icon: QTYPE_ICON[t] });
    chipInputs.set(t, c.input);
    chips.append(c.el);
  }
  const types = h('fieldset', { class: 'field' }, h('legend', { class: 'field__legend' }, 'Jenis soal (boleh lebih dari satu)'), chips);
  // minimal satu jenis soal harus tetap terpilih
  chips.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if ([...chipInputs.values()].some((i) => i.checked)) return;
    input.checked = true;
    toast('Pilih minimal 1 jenis soal');
  });
  const duration = createSegmented({
    name: 'duration',
    legend: 'Durasi',
    options: ROOM.durations.map((d) => ({ value: String(d), label: durationLabel(d) })),
  });
  const checked = (inputs: HTMLInputElement[]): string => inputs.find((i) => i.checked)?.value ?? '';
  return {
    fields: [diff.el, types, duration.el],
    value: () => ({
      difficulty: checked(diff.inputs) as Difficulty,
      types: QTYPES.filter((t) => chipInputs.get(t)?.checked),
      duration: Number(checked(duration.inputs)),
    }),
    set(st) {
      for (const i of diff.inputs) i.checked = i.value === st.difficulty;
      for (const [t, i] of chipInputs) i.checked = st.types.includes(t);
      for (const i of duration.inputs) i.checked = i.value === String(st.duration);
    },
  };
}

/* ================= lobi guru (G3a) ================= */
export interface LobbyScreen {
  el: HTMLElement;
  startBtn: HTMLButtonElement;
  /** Tombol "Tutup Ruangan" di dialog konfirmasi (dialog dibuka tombol Keluar di header). */
  closeBtn: HTMLButtonElement;
  copyBtn: HTMLButtonElement;
  /** Bagian "Soal:" — tombol Atur (belum diatur) dan tombol pensil (ubah); keduanya membuka pop-up Atur Permainan. */
  settingsBtn: HTMLButtonElement;
  editSettingsBtn: HTMLButtonElement;
  /** Pop-up "Atur Permainan": Simpan (dipasang controller), isi form, dan elemen form (bunyi klik). */
  saveSettingsBtn: HTMLButtonElement;
  settingsEl: HTMLElement;
  /** Wadah tombol speaker: bersama tombol Keluar (desktop: di bawahnya; HP: di kirinya). */
  soundSlot: HTMLElement;
  /** Membuka pop-up dengan pilihan awal `initial` (pengaturan ruangan, atau pengaturan terakhir guru). */
  openSettings(initial: RoomSettings): void;
  closeSettings(): void;
  settingsValue(): RoomSettings;
  /** Kode, link, dan QR ruangan (sekali per ruangan). */
  setRoom(code: string, link: string): void;
  render(state: HostState): void;
}

const playerDetail = (p: PublicPlayer): string | null => (p.left ? 'keluar' : p.online ? null : 'terputus');

/** Tutup dengan Esc + klik di luar panel; Tab tetap di dalam (jebakan fokus modal). */
function wireDismiss(modal: Modal): void {
  modal.el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      modal.close();
    } else modal.handleKey(e);
  });
  modal.el.addEventListener('click', (e) => {
    if (e.target === modal.el) modal.close();
  });
}

/**
 * Lobi guru: Keluar (ikon) di luar kartu; header (logo | "Siswa (N)" | kosong), kiri = QR + Salin Link + Soal + Mulai,
 * kanan = grid siswa yang di-scroll sendiri. HP (≤ 768px): satu kolom, Keluar di pojok kanan atas, Mulai menempel di bawah.
 * Lihat DESIGN.md §4.26.
 */
export function createLobbyScreen(): LobbyScreen {
  /* ---- header: logo ---- */
  const logo = createTitle('lobby-logo', 'menu');
  logo.dataset.tilt = 'done'; // logo kecil: langsung miring statis, tanpa animasi jatuh

  /* ---- kode ruangan: tidak ditampilkan (siswa masuk lewat QR / Salin Link), tetap disimpan di DOM tersembunyi
     untuk skrip verifikasi dan lompat debug yang membaca #lobby-code ---- */
  const code = h('span', { id: 'lobby-code', hidden: true }, '------');
  let roomLink = '';

  /* ---- header tengah: "Siswa (N)" (satu-satunya penghitung; live, tabular-nums supaya angka tidak bergeser) ---- */
  const count = h('span', { id: 'lobby-count' }, '0');
  const counter = h('p', { class: 'lobby__count', 'aria-live': 'polite', 'aria-atomic': 'true' }, 'Siswa (', count, ')');

  /* ---- Keluar (ikon saja, di luar kartu: desktop = kiri kartu, HP = pojok kanan atas) → konfirmasi tutup ruangan ---- */
  const exitBtn = createIconButton({ id: 'btn-lobby-exit', label: 'Keluar', icon: 'back' });
  exitBtn.classList.add('icon-btn--corner', 'lobby__exit');
  exitBtn.title = 'Keluar';
  exitBtn.setAttribute('aria-haspopup', 'dialog');
  const closeBtn = createButton({ id: 'btn-close-room', label: 'Tutup Ruangan', variant: 'primary', block: true });
  closeBtn.dataset.sfx = 'back';
  const cancelBtn = createButton({ id: 'btn-close-cancel', label: 'Batal', block: true });
  const confirm = createModal({
    id: 'overlay-close-room',
    title: 'Tutup ruangan?',
    body: [h('p', { class: 'sheet__note' }, 'Semua siswa akan keluar.')],
    actions: [h('div', { class: 'sheet__actions' }, closeBtn, cancelBtn)],
  });
  wireDismiss(confirm);
  exitBtn.addEventListener('click', () => confirm.open(cancelBtn)); // fokus awal = Batal (aksi aman)
  cancelBtn.addEventListener('click', () => confirm.close());
  closeBtn.addEventListener('click', () => confirm.close()); // controller menutup ruangan (listener berikutnya)

  /* ---- kiri: QR + Salin Link ---- */
  const qrSlot = h('div', { class: 'lobby__qr' });
  const COPY_LABEL = 'Salin Link';
  const copyBtn = createButton({ id: 'btn-copy-link', label: COPY_LABEL, icon: 'link' });
  copyBtn.dataset.sfx = 'none'; // bunyinya menunggu hasil salin ('copied' / 'denied')
  const copyLabel = copyBtn.querySelector('span') as HTMLElement;
  const copyStatus = h('span', { class: 'sr-only', 'aria-live': 'polite' });
  let linkTimer = 0;
  copyBtn.addEventListener('click', async () => {
    if (!roomLink) return;
    const ok = await copyText(roomLink);
    uiSound(ok ? 'copied' : 'denied');
    if (!ok) {
      toast('Gagal menyalin. Salin manual ya.');
      return;
    }
    window.clearTimeout(linkTimer);
    copyBtn.dataset.copied = 'true';
    copyBtn.replaceChildren(icon('check'), copyLabel);
    setText(copyLabel, 'Tersalin!');
    setText(copyStatus, 'Link tersalin');
    linkTimer = window.setTimeout(() => {
      delete copyBtn.dataset.copied;
      copyBtn.replaceChildren(icon('link'), copyLabel);
      setText(copyLabel, COPY_LABEL);
      setText(copyStatus, '');
    }, 1600);
  });

  /* ---- kiri: Soal ---- */
  const settingsBtn = createButton({ id: 'btn-lobby-settings', label: 'Atur', icon: 'pencil', compact: true });
  // dua baris: tingkat • durasi, lalu jenis soal (nama lengkap; boleh turun baris, tidak dipotong)
  const summaryHead = h('span', { class: 'lobby__summary-head' });
  const summaryTypes = h('span', { class: 'lobby__summary-types' });
  const summary = h('p', { id: 'lobby-summary', class: 'lobby__summary' }, summaryHead, summaryTypes);
  const editSettingsBtn = createSymbolButton({ id: 'btn-lobby-settings-edit', label: 'Ubah pengaturan soal', icon: 'pencil' });
  const summaryRow = h('div', { class: 'lobby__summary-row', hidden: true }, summary, editSettingsBtn);
  const form = createSettingsForm();
  const saveSettingsBtn = createButton({ id: 'btn-settings-save', label: 'Simpan', variant: 'primary', block: true });
  const cancelSettingsBtn = createButton({ id: 'btn-settings-cancel', label: 'Batal', block: true });
  const settingsModal = createModal({
    id: 'overlay-settings',
    title: 'Atur Permainan',
    wide: true,
    className: 'overlay--settings',
    body: form.fields,
    actions: [h('div', { class: 'sheet__actions' }, saveSettingsBtn, cancelSettingsBtn)],
  });
  wireDismiss(settingsModal);
  cancelSettingsBtn.addEventListener('click', () => settingsModal.close());

  /* ---- kanan: siswa ---- */
  const rejected = h('p', { id: 'lobby-rejected', class: 'lobby__hint', hidden: true });
  const emptyState = h(
    'div',
    { class: 'lobby__empty' },
    h('span', { class: 'lobby__empty-icon', 'aria-hidden': 'true' }, icon('users')),
    h('p', { class: 'lobby__empty-title' }, 'Menunggu siswa bergabung…'),
    h('p', { class: 'lobby__empty-hint' }, 'Minta siswa scan QR atau buka link'),
  );
  const list = createPlayerList({ id: 'lobby-players', label: 'Siswa di ruangan', layout: 'grid', empty: emptyState });
  const startBtn = createButton({ id: 'btn-start', label: 'Mulai', variant: 'primary', block: true, disabled: true });

  const soundSlot = h('div', { class: 'lobby__sound' });
  const exitSlot = h('div', { class: 'lobby__exit-slot' }, exitBtn, soundSlot);
  const el: HTMLElement = h(
    'section',
    { id: 'screen-lobby', class: 'screen screen--lobby', hidden: true, 'aria-labelledby': 'lobby-title' },
    exitSlot,
    h(
      'div',
      { class: 'lobby' },
      h(
        'header',
        { class: 'lobby__head' },
        h('h2', { id: 'lobby-title', class: 'sr-only' }, 'Lobi Ruangan'),
        h('div', { class: 'lobby__brand' }, h('div', { class: 'lobby__logo' }, logo)),
        code,
      ),
      h(
        'div',
        { class: 'lobby__body' },
        h(
          'section',
          { class: 'lobby__join', 'aria-labelledby': 'lobby-qr-title' },
          h('h3', { id: 'lobby-qr-title', class: 'lobby__label' }, 'Scan QR'),
          qrSlot,
          h('p', { class: 'lobby__or', 'aria-hidden': 'true' }, h('span', {}, 'atau')),
          copyBtn,
          copyStatus,
        ),
        // grup bawah: Soal + Mulai berdekatan (desktop: dasar kolom kiri; HP: menempel di bawah layar bila muat)
        h(
          'div',
          { class: 'lobby__actions' },
          h(
            'section',
            { class: 'lobby__soal', 'aria-labelledby': 'lobby-soal-title' },
            h('div', { class: 'lobby__soal-head' }, h('h3', { id: 'lobby-soal-title', class: 'lobby__label' }, 'Soal:'), settingsBtn),
            summaryRow,
          ),
          h('div', { class: 'lobby__start' }, startBtn),
        ),
        h(
          'section',
          { class: 'lobby__students', 'aria-labelledby': 'lobby-students-title' },
          h('h3', { id: 'lobby-students-title', class: 'sr-only' }, 'Daftar siswa'),
          // label "Siswa (N)" di atas kotak putus-putus; kotak selalu ada (keadaan kosong atau grid siswa)
          counter,
          h('div', { class: 'lobby__roster' }, rejected, h('div', { class: 'lobby__scroll' }, list.el)),
        ),
      ),
    ),
    confirm.el,
    settingsModal.el,
  );

  return {
    el,
    startBtn,
    closeBtn,
    copyBtn,
    settingsBtn,
    editSettingsBtn,
    saveSettingsBtn,
    settingsEl: settingsModal.el,
    soundSlot,
    openSettings(initial) {
      form.set(initial);
      settingsModal.open(saveSettingsBtn);
    },
    closeSettings: () => settingsModal.close(),
    settingsValue: () => form.value(),
    setRoom(c, url) {
      roomLink = url;
      setText(code, c);
      copyBtn.title = url;
      copyBtn.dataset.link = url;
      qrSlot.replaceChildren(createQr(url, `Kode QR untuk bergabung ke ruangan ${c}`));
    },
    render(state) {
      const active = state.players.filter((p) => !p.left);
      setText(count, String(active.length));
      // Mulai pudar sampai ada siswa DAN soal sudah diatur (server juga menolak Mulai tanpa pengaturan)
      startBtn.disabled = active.length === 0 || !state.settings;
      // belum diatur = tombol "Atur"; sudah diatur = ringkasan + pensil
      const lines = state.settings ? settingsSummaryLines(state.settings) : null;
      if (lines) {
        setText(summaryHead, lines[0]);
        setText(summaryTypes, lines[1]);
      }
      summaryRow.hidden = !lines;
      settingsBtn.hidden = !!lines;
      rejected.hidden = state.rejected === 0;
      setText(rejected, `${state.rejected} percobaan masuk ditolak karena permainan sudah dimulai.`);
      list.render(
        [...active].sort((a, b) => a.id - b.id).map((p) => ({ key: p.id, name: p.name, avatar: p.avatar, rank: null, away: playerDetail(p) })),
      );
    },
  };
}

/* ================= bermain (guru): papan skor live saja ================= */
export interface LiveScreen {
  el: HTMLElement;
  endBtn: HTMLButtonElement;
  render(state: HostState): void;
  /** Dipanggil tiap frame: sisa waktu menurut jam server. */
  setRemaining(ms: number, countdown: boolean): void;
}

export function createLiveScreen(): LiveScreen {
  const time = h('span', { id: 'live-time', class: 'stage-time__value', role: 'timer', 'aria-live': 'off' }, '0:00');
  const clock = h('p', { class: 'stage-time', 'aria-label': 'Sisa waktu' }, icon('clock'), time);
  const board = createScoreboard({ id: 'live-players', label: 'Papan skor', empty: 'Belum ada siswa.' });
  const endBtn = createButton({ id: 'btn-end', label: 'Akhiri', variant: 'danger', small: true });
  // tempat tombol speaker (dipindah main.ts saat layar ini tampil): kiri tombol Akhiri
  const el = h(
    'section',
    { id: 'screen-live', class: 'screen screen--stage screen--light screen--live', hidden: true, 'aria-labelledby': 'live-title' },
    h(
      'div',
      { class: 'stage stage--live' },
      h('header', { class: 'stage__bar' }, clock, h('h2', { id: 'live-title', class: 'stage__title' }, 'Papan Skor'), endBtn),
      board.el,
    ),
  );
  return {
    el,
    endBtn,
    render(state) {
      // `players` sudah urut peringkat dari server (skor, lalu jumlah benar, lalu urutan masuk)
      board.render(state.players.map((p) => ({ key: p.id, name: p.name, avatar: p.avatar, score: p.score, rank: p.rank, away: playerDetail(p) })));
    },
    setRemaining(ms, countdown) {
      setText(time, countdown ? String(Math.max(1, Math.ceil(ms / 1000))) : formatTime(ms / 1000));
      clock.setAttribute('aria-label', countdown ? 'Hitung mundur' : 'Sisa waktu');
    },
  };
}

/* ================= hasil (guru): podium + Main Lagi / Tutup; desktop: + tabel semua peserta + CSV ================= */
export interface ResultScreen {
  el: HTMLElement;
  againBtn: HTMLButtonElement;
  closeBtn: HTMLButtonElement;
  /** Unduh hasil (CSV, sisi klien); nonaktif bila belum ada peserta. */
  csvBtn: HTMLButtonElement;
  render(state: HostState): void;
}

export const END_TEXT: Record<string, string> = {
  time: 'Waktu habis',
  host: 'Diakhiri guru',
  'all-left': 'Semua siswa sudah keluar',
};

export function createResultScreen(): ResultScreen {
  const reason = h('p', { id: 'result-reason', class: 'stage__sub' });
  const result = createResultBoard({ id: 'result-players', label: 'Podium juara' });
  const table = createResultTable({ id: 'result-table', label: 'Daftar semua peserta' });
  const againBtn = createButton({ id: 'btn-again-room', label: 'Main Lagi', variant: 'primary', block: true });
  const closeBtn = createButton({ id: 'btn-close-result', label: 'Tutup Ruangan', block: true });
  closeBtn.dataset.sfx = 'back';
  const csvBtn = createButton({ id: 'btn-result-csv', label: 'CSV', icon: 'download', disabled: true });
  csvBtn.title = 'Unduh hasil (CSV)';
  csvBtn.setAttribute('aria-label', 'Unduh hasil (CSV)');
  csvBtn.dataset.sfx = 'none'; // bunyinya 'download' dari handler (bukan klik umum)
  let rows: { rank: number; name: string; score: number }[] = [];
  csvBtn.addEventListener('click', () => {
    if (!rows.length) return;
    downloadCsv(resultsFileName(), resultsCsv(rows));
    uiSound('download');
  });
  // Satu grid: HP = satu kolom (judul → podium + peringkat 4+ → tombol; tabel & CSV disembunyikan).
  // Desktop ≥ 1024px = dua kolom: [tabel semua peserta, CSV] | [judul, podium, tombol] (stage.css, A99, ditukar sisi di A115).
  const el = h(
    'section',
    { id: 'screen-result', class: 'screen screen--stage screen--light screen--scroll screen--result', hidden: true, 'aria-labelledby': 'result-title' },
    h(
      'div',
      { class: 'stage stage--result' },
      h('header', { class: 'stage__head' }, h('h2', { id: 'result-title', class: 'stage__title stage__title--lg' }, 'Hasil Akhir'), reason),
      result.el,
      h('div', { class: 'stage__actions result__actions' }, closeBtn, againBtn),
      table.el,
      h('div', { class: 'result__export' }, csvBtn),
    ),
  );
  return {
    el,
    againBtn,
    closeBtn,
    csvBtn,
    render(state) {
      setText(reason, END_TEXT[state.endReason ?? 'time'] ?? 'Selesai');
      // `players` sudah urut peringkat dari server
      rows = state.players.map((p) => ({ rank: p.rank, name: p.name, score: p.score }));
      result.render(state.players.map((p) => ({ rank: p.rank, name: p.name, avatar: p.avatar, score: p.score })));
      table.render(rows);
      csvBtn.disabled = rows.length === 0;
    },
  };
}
