/**
 * Layar guru: beranda ("Buat Ruangan" + "Ikut Ruangan"), pengaturan, lobi (kode + QR + link + daftar siswa), bermain,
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
import { createButton } from '../components/button';
import { createChip, createSegmented } from '../components/controls';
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

const findItem = (id: string): Item => ITEMS.find((i) => i.id === id) ?? (ITEMS[0] as Item);

/* ================= beranda ================= */
export interface HomeScreen {
  el: HTMLElement;
  createBtn: HTMLButtonElement;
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
  return { el, createBtn, joinBtn };
}

/* ================= pengaturan ================= */
export interface SetupScreen {
  el: HTMLElement;
  openBtn: HTMLButtonElement;
  backBtn: HTMLButtonElement;
  value(): RoomSettings;
  set(s: RoomSettings): void;
}

const QTYPE_ICON: Record<QType, IconName> = {
  add: 'plus',
  sub: 'minus',
  mul: 'times',
  div: 'divide',
  fraction: 'fraction',
  decimal: 'decimal',
};

/** Guru memilih Tingkat kesulitan, Jenis soal (satu atau lebih; banyak jenis = soal diacak), dan Durasi. */
export function createSetupScreen(): SetupScreen {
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
  const openBtn = createButton({ id: 'btn-open-room', label: 'Buka Ruangan', variant: 'primary', block: true });
  const backBtn = createButton({ id: 'btn-setup-back', label: 'Kembali', block: true });
  const el = h(
    'section',
    { id: 'screen-setup', class: 'screen screen--scroll', hidden: true, 'aria-labelledby': 'setup-title' },
    h(
      'div',
      { class: 'panel setup' },
      h('h2', { id: 'setup-title', class: 'h2' }, 'Atur Permainan'),
      diff.el,
      types,
      duration.el,
      h('div', { class: 'setup__actions' }, openBtn, backBtn),
    ),
  );
  const checked = (inputs: HTMLInputElement[]): string => inputs.find((i) => i.checked)?.value ?? '';
  return {
    el,
    openBtn,
    backBtn,
    value: () => ({
      difficulty: checked(diff.inputs) as Difficulty,
      types: QTYPES.filter((t) => chipInputs.get(t)?.checked),
      duration: Number(checked(duration.inputs)),
    }),
    set(s) {
      for (const i of diff.inputs) i.checked = i.value === s.difficulty;
      for (const [t, i] of chipInputs) i.checked = s.types.includes(t);
      for (const i of duration.inputs) i.checked = i.value === String(s.duration);
    },
  };
}

/* ================= lobi guru ================= */
export interface LobbyScreen {
  el: HTMLElement;
  startBtn: HTMLButtonElement;
  closeBtn: HTMLButtonElement;
  copyBtn: HTMLButtonElement;
  /** Kode, link, dan QR ruangan (sekali per ruangan). */
  setRoom(code: string, link: string, hint: string | null): void;
  render(state: HostState): void;
}

const playerDetail = (p: PublicPlayer): string | null => (p.left ? 'keluar' : p.online ? null : 'terputus');

export function createLobbyScreen(): LobbyScreen {
  const COPY_HINT = 'Klik atau ketuk kode untuk menyalin';
  // kode bisa disentuh/diklik: seluruh kode terseleksi + tersalin ke papan klip, petunjuk berubah jadi "Tersalin!"
  const code = h('p', { id: 'lobby-code', class: 'room-code room-code--copy', role: 'button', tabindex: 0, title: 'Salin kode' }, '------');
  const codeHint = h('p', { id: 'lobby-code-hint', class: 'room-code__hint', 'aria-live': 'polite' }, COPY_HINT);
  let roomCode = '';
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
  const qrSlot = h('div', { class: 'lobby__qr' });
  const link = h('a', { id: 'lobby-link', class: 'lobby__link', target: '_blank', rel: 'noopener' });
  const hint = h('p', { id: 'lobby-hint', class: 'muted', hidden: true });
  const copyBtn = createButton({ id: 'btn-copy-link', label: 'Salin Link', icon: 'share' });
  const summary = h('p', { id: 'lobby-summary', class: 'muted' });
  const count = h('span', { id: 'lobby-count' }, '0');
  const rejected = h('p', { id: 'lobby-rejected', class: 'muted', hidden: true });
  const list = createPlayerList({ id: 'lobby-players', label: 'Siswa di ruangan', layout: 'grid', empty: 'Belum ada siswa. Minta siswa memindai QR atau membuka link.' });
  const startBtn = createButton({ id: 'btn-start', label: 'Mulai', variant: 'primary', block: true, disabled: true });
  const closeBtn = createButton({ id: 'btn-close-room', label: 'Tutup Ruangan', block: true });

  const el = h(
    'section',
    { id: 'screen-lobby', class: 'screen screen--scroll', hidden: true, 'aria-labelledby': 'lobby-title' },
    h(
      'div',
      { class: 'host' },
      h(
        'div',
        { class: 'panel host__join' },
        h('h2', { id: 'lobby-title', class: 'eyebrow host__eyebrow' }, 'Kode Ruangan'),
        code,
        codeHint,
        qrSlot,
        h('p', { class: 'lobby__url' }, 'Pindai QR, atau buka ', link),
        hint,
        copyBtn,
      ),
      h(
        'div',
        { class: 'panel host__side' },
        h('h2', { class: 'host__heading' }, 'Siswa (', count, ')'),
        list.el,
        rejected,
        summary,
        h('div', { class: 'setup__actions' }, startBtn, closeBtn),
      ),
    ),
  );

  return {
    el,
    startBtn,
    closeBtn,
    copyBtn,
    setRoom(c, url, lanHint) {
      roomCode = c;
      setText(code, c);
      code.setAttribute('aria-label', `Kode ruangan ${[...c].join(' ')}. Tekan untuk menyalin`);
      link.href = url;
      setText(link, url.replace(/^https?:\/\//, ''));
      qrSlot.replaceChildren(createQr(url, `Kode QR untuk bergabung ke ruangan ${c}`));
      hint.hidden = !lanHint;
      setText(hint, lanHint ?? '');
    },
    render(state) {
      const active = state.players.filter((p) => !p.left);
      setText(count, String(active.length));
      startBtn.disabled = active.length === 0;
      setText(summary, settingsSummary(state.settings));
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
