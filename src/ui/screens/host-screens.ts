/**
 * Layar guru: beranda ("Buat Ruangan" + "Ikut Ruangan"), lobi (kode + QR + daftar siswa + pop-up Atur Permainan), bermain,
 * dan hasil. Layar bermain guru = papan skor live semua siswa (di-scroll); layar hasil = podium (dipakai juga siswa).
 * Hanya pabrik DOM: alur dan jaringan ada di host-controller.ts.
 */
import { DIFFICULTIES, DIFFICULTY_CONFIG, QTYPES, QTYPE_INFO, ROOM } from '../../config/difficulty';
import type { Difficulty, QType } from '../../config/difficulty';
import { durationLabel, settingsSummary } from '../../game/settings';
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
import { createPlayerList } from '../components/player-list';
import { createResultBoard } from '../components/podium';
import { createScoreboard } from '../components/scoreboard';
import { createQr } from '../components/qr';
import { createTitle } from '../components/title';
import { h, setText } from '../dom';
import { formatTime } from '../hud';
import { Seesaw } from '../seesaw';
import { createHowtoList } from './overlays';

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
  /** Membuka pop-up dengan pilihan awal `initial` (pengaturan ruangan, atau pengaturan terakhir guru). */
  openSettings(initial: RoomSettings): void;
  closeSettings(): void;
  settingsValue(): RoomSettings;
  /** Kode, link, dan QR ruangan (sekali per ruangan). */
  setRoom(code: string, link: string, hint: string | null): void;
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
 * Lobi guru: header (logo + info, kode ruangan, Keluar), kiri = QR + Salin Link + Soal + Mulai, kanan = Siswa (N) dalam
 * grid yang di-scroll sendiri. HP (≤ 768px): satu kolom, Mulai menempel di bawah layar. Lihat DESIGN.md §4.26.
 */
export function createLobbyScreen(): LobbyScreen {
  /* ---- header: logo + info ---- */
  const logo = createTitle('lobby-logo', 'menu');
  logo.dataset.tilt = 'done'; // logo kecil: langsung miring statis, tanpa animasi jatuh
  const infoBtn = createIconButton({ id: 'btn-lobby-info', icon: 'info', label: 'Info permainan', className: 'icon-btn--plain' });
  infoBtn.setAttribute('aria-haspopup', 'dialog');
  infoBtn.setAttribute('aria-expanded', 'false');
  const infoClose = createSymbolButton({ id: 'btn-lobby-info-close', label: 'Tutup', icon: 'close' });
  const info = createModal({
    id: 'overlay-lobby-info',
    title: 'Cara Main',
    className: 'overlay--pop',
    body: [createHowtoList()],
    closeButton: infoClose,
    onClose: () => infoBtn.setAttribute('aria-expanded', 'false'),
  });
  wireDismiss(info);
  infoClose.addEventListener('click', () => info.close());
  infoBtn.addEventListener('click', () => {
    // popover desktop: menempel di bawah tombol "i" (posisi dari tata letak saat ini; di HP CSS menjadikannya bottom sheet)
    const r = infoBtn.getBoundingClientRect();
    const host = el.getBoundingClientRect();
    info.el.style.setProperty('--pop-x', `${Math.round(r.left - host.left)}px`);
    info.el.style.setProperty('--pop-y', `${Math.round(r.bottom - host.top)}px`);
    infoBtn.setAttribute('aria-expanded', 'true');
    info.open(infoClose);
  });

  /* ---- header: kode ruangan (sentuh/klik = terseleksi + tersalin, petunjuk jadi "Tersalin!") ---- */
  const COPY_HINT = 'Ketuk kode untuk menyalin';
  const code = h('p', { id: 'lobby-code', class: 'room-code room-code--copy lobby__code', role: 'button', tabindex: 0, title: 'Salin kode' }, '------');
  const codeHint = h('p', { id: 'lobby-code-hint', class: 'room-code__hint', 'aria-live': 'polite' }, COPY_HINT);
  let roomCode = '';
  let roomLink = '';
  let copiedTimer = 0;
  const selectCode = (): void => {
    const range = document.createRange();
    range.selectNodeContents(code);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };
  const copyCode = async (): Promise<void> => {
    if (!roomCode) return;
    selectCode();
    const ok = await copyText(roomCode);
    selectCode(); // cadangan execCommand memakai seleksinya sendiri; sorot kode lagi
    window.clearTimeout(copiedTimer);
    code.dataset.copied = String(ok);
    setText(codeHint, ok ? 'Tersalin!' : 'Gagal menyalin. Salin manual ya.');
    copiedTimer = window.setTimeout(() => {
      delete code.dataset.copied;
      setText(codeHint, COPY_HINT);
    }, 1600);
  };
  code.addEventListener('click', () => void copyCode());
  code.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    void copyCode();
  });

  /* ---- header: Keluar → konfirmasi tutup ruangan ---- */
  const exitBtn = createButton({ id: 'btn-lobby-exit', label: 'Keluar', icon: 'logout', small: true, className: 'lobby__exit' });
  exitBtn.setAttribute('aria-haspopup', 'dialog');
  const closeBtn = createButton({ id: 'btn-close-room', label: 'Tutup Ruangan', variant: 'primary', block: true });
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
  const hint = h('p', { id: 'lobby-hint', class: 'lobby__hint', hidden: true });
  const COPY_LABEL = 'Salin Link';
  const copyBtn = createButton({ id: 'btn-copy-link', label: COPY_LABEL, icon: 'share' });
  const copyLabel = copyBtn.querySelector('span') as HTMLElement;
  const copyStatus = h('span', { class: 'sr-only', 'aria-live': 'polite' });
  let linkTimer = 0;
  copyBtn.addEventListener('click', async () => {
    if (!roomLink) return;
    const ok = await copyText(roomLink);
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
      copyBtn.replaceChildren(icon('share'), copyLabel);
      setText(copyLabel, COPY_LABEL);
      setText(copyStatus, '');
    }, 1600);
  });

  /* ---- kiri: Soal ---- */
  const settingsBtn = createButton({ id: 'btn-lobby-settings', label: 'Atur', block: true });
  const summary = h('p', { id: 'lobby-summary', class: 'lobby__summary' });
  const editSettingsBtn = createSymbolButton({ id: 'btn-lobby-settings-edit', label: 'Ubah pengaturan soal', icon: 'pencil' });
  const summaryRow = h('div', { class: 'lobby__summary-row', hidden: true }, summary, editSettingsBtn);
  const form = createSettingsForm();
  const saveSettingsBtn = createButton({ id: 'btn-settings-save', label: 'Simpan', variant: 'primary', block: true });
  const cancelSettingsBtn = createButton({ id: 'btn-settings-cancel', label: 'Batal', block: true });
  const settingsModal = createModal({
    id: 'overlay-settings',
    title: 'Atur Permainan',
    wide: true,
    body: form.fields,
    actions: [h('div', { class: 'sheet__actions' }, saveSettingsBtn, cancelSettingsBtn)],
  });
  wireDismiss(settingsModal);
  cancelSettingsBtn.addEventListener('click', () => settingsModal.close());

  /* ---- kanan: siswa ---- */
  const count = h('span', { id: 'lobby-count' }, '0');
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

  const el: HTMLElement = h(
    'section',
    { id: 'screen-lobby', class: 'screen screen--lobby', hidden: true, 'aria-labelledby': 'lobby-code-label' },
    h(
      'div',
      { class: 'lobby' },
      h(
        'header',
        { class: 'lobby__head' },
        h('div', { class: 'lobby__brand' }, h('div', { class: 'lobby__logo' }, logo), infoBtn),
        h('div', { class: 'lobby__code-box' }, h('h2', { id: 'lobby-code-label', class: 'sr-only' }, 'Kode Ruangan'), code, codeHint),
        exitBtn,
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
          hint,
        ),
        // grup bawah: Soal + Mulai berdekatan (desktop: dasar kolom kiri; HP: menempel di bawah layar bila muat)
        h(
          'div',
          { class: 'lobby__actions' },
          h(
            'section',
            { class: 'lobby__soal', 'aria-labelledby': 'lobby-soal-title' },
            h('h3', { id: 'lobby-soal-title', class: 'lobby__label lobby__label--start' }, 'Soal:'),
            settingsBtn,
            summaryRow,
          ),
          h('div', { class: 'lobby__start' }, startBtn),
        ),
        h(
          'section',
          { class: 'lobby__students', 'aria-labelledby': 'lobby-students-title' },
          h('h3', { id: 'lobby-students-title', class: 'lobby__students-title' }, 'Siswa (', count, ')'),
          rejected,
          h('div', { class: 'lobby__scroll' }, list.el),
        ),
      ),
    ),
    info.el,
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
    openSettings(initial) {
      form.set(initial);
      settingsModal.open(saveSettingsBtn);
    },
    closeSettings: () => settingsModal.close(),
    settingsValue: () => form.value(),
    setRoom(c, url, lanHint) {
      roomCode = c;
      roomLink = url;
      setText(code, c);
      code.setAttribute('aria-label', `Kode ruangan ${[...c].join(' ')}. Tekan untuk menyalin`);
      copyBtn.title = url;
      copyBtn.dataset.link = url;
      qrSlot.replaceChildren(createQr(url, `Kode QR untuk bergabung ke ruangan ${c}`));
      hint.hidden = !lanHint;
      setText(hint, lanHint ?? '');
    },
    render(state) {
      const active = state.players.filter((p) => !p.left);
      setText(count, String(active.length));
      // Mulai pudar sampai ada siswa DAN soal sudah diatur (server juga menolak Mulai tanpa pengaturan)
      startBtn.disabled = active.length === 0 || !state.settings;
      // belum diatur = tombol "Atur"; sudah diatur = ringkasan + pensil
      const text = state.settings ? settingsSummary(state.settings) : '';
      setText(summary, text);
      summaryRow.hidden = !text;
      settingsBtn.hidden = !!text;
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
  const endBtn = createButton({ id: 'btn-end', label: 'Akhiri', variant: 'ghost', small: true });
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

/* ================= hasil (guru): podium + Main Lagi / Tutup ================= */
export interface ResultScreen {
  el: HTMLElement;
  againBtn: HTMLButtonElement;
  closeBtn: HTMLButtonElement;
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
  const againBtn = createButton({ id: 'btn-again-room', label: 'Main Lagi', variant: 'primary', block: true });
  const closeBtn = createButton({ id: 'btn-close-result', label: 'Tutup Ruangan', block: true });
  const el = h(
    'section',
    { id: 'screen-result', class: 'screen screen--stage screen--light screen--scroll', hidden: true, 'aria-labelledby': 'result-title' },
    h(
      'div',
      { class: 'stage stage--result' },
      h('header', { class: 'stage__head' }, h('h2', { id: 'result-title', class: 'stage__title stage__title--lg' }, 'Hasil Akhir'), reason),
      result.el,
      h('div', { class: 'stage__actions' }, againBtn, closeBtn),
    ),
  );
  return {
    el,
    againBtn,
    closeBtn,
    render(state) {
      setText(reason, END_TEXT[state.endReason ?? 'time'] ?? 'Selesai');
      result.render(state.players.map((p) => ({ rank: p.rank, name: p.name, avatar: p.avatar, score: p.score })));
    },
  };
}
