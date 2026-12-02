/**
 * Layar guru: beranda (hanya "Buat Ruangan"), pengaturan, lobi (kode + QR + link + daftar siswa), bermain, dan hasil.
 * Layar bermain dan hasil guru masih placeholder fungsional (UI final di tahap berikutnya).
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
import type { IconName } from '../components/icons';
import { toast } from '../components/toast';
import { createPlayerList } from '../components/player-list';
import type { PlayerRow } from '../components/player-list';
import { createQr } from '../components/qr';
import { createTitle } from '../components/title';
import { h, setText } from '../dom';
import { formatTime } from '../hud';
import { Seesaw } from '../seesaw';

const fmt = (n: number): string => n.toLocaleString('id-ID');
const findItem = (id: string): Item => ITEMS.find((i) => i.id === id) ?? (ITEMS[0] as Item);

/* ================= beranda ================= */
export interface HomeScreen {
  el: HTMLElement;
  createBtn: HTMLButtonElement;
}

/** Halaman pertama: HANYA judul, hiasan jungkat-jungkit, dan satu tombol "Buat Ruangan". */
export function createHomeScreen(): HomeScreen {
  const deco = new Seesaw({ rock: true });
  deco.showStatic([findItem('feather'), findItem('rock')]);
  const createBtn = createButton({ id: 'btn-create', label: 'Buat Ruangan', variant: 'primary' });
  const el = h(
    'main',
    { id: 'screen-home', class: 'screen screen--title', 'aria-labelledby': 'game-title' },
    h(
      'div',
      { class: 'title title--single' },
      h('section', { class: 'title__hero' }, createTitle('game-title', 'menu'), deco.el, h('div', { class: 'play-block' }, createBtn)),
    ),
  );
  return { el, createBtn };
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
  const code = h('p', { id: 'lobby-code', class: 'room-code' }, '------');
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
      setText(code, c);
      code.setAttribute('aria-label', `Kode ruangan ${[...c].join(' ')}`);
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

/* ================= bermain (guru, placeholder) ================= */
export interface LiveScreen {
  el: HTMLElement;
  endBtn: HTMLButtonElement;
  render(state: HostState): void;
  /** Dipanggil tiap frame: sisa waktu menurut jam server. */
  setRemaining(ms: number, countdown: boolean): void;
}

const scoreRows = (players: PublicPlayer[]): PlayerRow[] =>
  players.map((p) => ({
    key: p.id,
    name: p.name,
    avatar: p.avatar,
    rank: p.rank,
    value: fmt(p.score),
    detail: `${p.correct} benar · ${p.wrong} salah`,
    away: playerDetail(p),
  }));

export function createLiveScreen(): LiveScreen {
  const status = h('p', { id: 'live-status', class: 'eyebrow host__eyebrow' }, 'Sedang bermain');
  const time = h('p', { id: 'live-time', class: 'room-code', role: 'timer', 'aria-live': 'off' }, '0:00');
  const summary = h('p', { id: 'live-summary', class: 'muted' });
  const list = createPlayerList({ id: 'live-players', label: 'Papan skor', empty: 'Belum ada siswa.' });
  const endBtn = createButton({ id: 'btn-end', label: 'Akhiri', block: true });
  const el = h(
    'section',
    { id: 'screen-live', class: 'screen screen--scroll', hidden: true, 'aria-labelledby': 'live-title' },
    h(
      'div',
      { class: 'panel host__board' },
      h('h2', { id: 'live-title', class: 'h2' }, 'Papan Skor'),
      status,
      time,
      summary,
      list.el,
      endBtn,
    ),
  );
  return {
    el,
    endBtn,
    render(state) {
      setText(summary, settingsSummary(state.settings));
      list.render(scoreRows(state.players));
    },
    setRemaining(ms, countdown) {
      setText(status, countdown ? 'Mulai dalam' : 'Sisa waktu');
      setText(time, countdown ? String(Math.max(1, Math.ceil(ms / 1000))) : formatTime(ms / 1000));
    },
  };
}

/* ================= hasil (guru, placeholder) ================= */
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
  const reason = h('p', { id: 'result-reason', class: 'muted' });
  const list = createPlayerList({ id: 'result-players', label: 'Hasil akhir', empty: 'Tidak ada siswa.' });
  const againBtn = createButton({ id: 'btn-again-room', label: 'Main Lagi', variant: 'primary', block: true });
  const closeBtn = createButton({ id: 'btn-close-result', label: 'Tutup Ruangan', block: true });
  const el = h(
    'section',
    { id: 'screen-result', class: 'screen screen--scroll', hidden: true, 'aria-labelledby': 'result-title' },
    h(
      'div',
      { class: 'panel host__board' },
      h('h2', { id: 'result-title', class: 'h2' }, 'Hasil Akhir'),
      reason,
      list.el,
      h('div', { class: 'setup__actions' }, againBtn, closeBtn),
    ),
  );
  return {
    el,
    againBtn,
    closeBtn,
    render(state) {
      setText(reason, `${END_TEXT[state.endReason ?? 'time'] ?? 'Selesai'} • ${settingsSummary(state.settings)}`);
      list.render(scoreRows(state.players));
    },
  };
}
