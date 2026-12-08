/**
 * Layar siswa: gabung (kode + nama) dan ruang tunggu (lobi + hitung mundur). Permainan memakai layar game yang sudah
 * ada; hasil memakai over-screen. Hanya pabrik DOM: alur dan jaringan ada di student-controller.ts.
 */
import { ACCESSORY_IDS, ACCESSORY_LABEL, ANIMAL_IDS, ANIMAL_LABEL, sameAvatar } from '../../game/avatar';
import type { AvatarSpec } from '../../game/avatar';
import { NAME_MAX } from '../../net/name-filter';
import { CODE_LENGTH, FRIENDS_MAX } from '../../net/protocol';
import { createAvatar, setAvatar } from '../components/avatar';
import { createButton, createIconButton } from '../components/button';
import { createSegmented } from '../components/controls';
import { icon } from '../components/icons';
import { createTextField } from '../components/text-field';
import type { TextField } from '../components/text-field';
import { createTitle } from '../components/title';
import { h, prefersReducedMotion, setText } from '../dom';

/* ================= gabung ================= */
export interface JoinScreen {
  el: HTMLElement;
  form: HTMLFormElement;
  code: TextField;
  name: TextField;
  submitBtn: HTMLButtonElement;
  setBusy(busy: boolean): void;
}

export function createJoinScreen(): JoinScreen {
  const code = createTextField({ id: 'join-code', label: 'Kode ruangan', placeholder: 'Mis. ABC234', maxLength: CODE_LENGTH, variant: 'code' });
  const name = createTextField({ id: 'join-name', label: 'Nama panggilan', placeholder: 'Nama kamu', maxLength: NAME_MAX, autocomplete: 'nickname' });
  const submitBtn = createButton({ id: 'btn-join', label: 'Gabung', variant: 'primary', block: true });
  submitBtn.type = 'submit';
  const form = h('form', { class: 'join__form', novalidate: true }, code.el, name.el, submitBtn);
  const el = h(
    'main',
    { id: 'screen-join', class: 'screen screen--scroll', hidden: true, 'aria-label': 'Gabung ruangan' },
    h(
      'div',
      { class: 'join' },
      createTitle('join-game-title', 'menu'),
      h('div', { class: 'panel join__panel' }, form),
    ),
  );
  return {
    el,
    form,
    code,
    name,
    submitBtn,
    setBusy(busy) {
      submitBtn.disabled = busy;
      setText(submitBtn.querySelector('span') ?? submitBtn, busy ? 'Menghubungkan…' : 'Gabung');
    },
  };
}

/* ================= ruang tunggu ================= */
export interface WaitScreen {
  el: HTMLElement;
  howtoBtn: HTMLButtonElement;
  leaveBtn: HTMLButtonElement;
  /** Dipanggil saat siswa memilih hewan/aksesori (diatur controller). */
  onPick: ((spec: AvatarSpec) => void) | null;
  setInfo(name: string, code: string, count: number): void;
  /** Karakter yang sedang dipakai; `pop` = animasi kecil (hanya saat siswa sendiri yang mengganti). */
  setAvatar(spec: AvatarSpec, pop: boolean): void;
  /** Avatar teman (maks FRIENDS_MAX) + jumlah siswa di ruangan (termasuk aku). */
  setFriends(friends: AvatarSpec[], count: number): void;
  /** Terkunci saat hitung mundur / permainan berjalan. */
  setLocked(locked: boolean): void;
  /** null = menunggu guru; angka = detik hitung mundur. */
  setCountdown(seconds: number | null): void;
}

type PickTab = 'animal' | 'accessory';

/** Avatar teman paling banyak yang tampil di ruang tunggu (server hanya mengirim FRIENDS_MAX, jadi tidak boleh lebih). */
export const MAX_AVATARS = FRIENDS_MAX;

export function createWaitScreen(): WaitScreen {
  let current: AvatarSpec = { animal: ANIMAL_IDS[0], accessory: 'none' };
  let tab: PickTab = 'animal';
  let locked = false;
  let onPick: ((spec: AvatarSpec) => void) | null = null;

  const code = h('b', { id: 'wait-code' }, '------');
  const chip = h('p', { class: 'room-chip' }, 'Ruangan ', code);
  const hero = createAvatar(current, 'hero', true);
  const heroWrap = h('div', { class: 'wait__hero' }, hero);
  // kotak ukur: avatar mengisi ruang kotak ini (container query), lihat room.css
  const heroBox = h('div', { class: 'wait__hero-box' }, heroWrap);
  const hello = h('h2', { id: 'wait-title', class: 'h2' }, 'Halo!');

  const tabs = createSegmented({
    name: 'wait-tab',
    legend: 'Ubah karakter',
    options: [
      { value: 'animal', label: 'Hewan' },
      { value: 'accessory', label: 'Aksesori' },
    ],
  });
  tabs.el.querySelector('legend')?.classList.add('sr-only');
  const firstTab = tabs.inputs[0];
  if (firstTab) firstTab.checked = true;

  // delapan sel tetap; isinya (hewan atau aksesori) diganti sesuai tab
  const cells = Array.from({ length: 8 }, () => {
    const thumb = h('span', { class: 'pick__thumb' });
    const check = h('span', { class: 'pick__check', 'aria-hidden': 'true' }, icon('check'));
    const btn = h('button', { type: 'button', class: 'pick', 'aria-pressed': 'false', 'data-sfx': 'select' }, thumb, check);
    return { btn, thumb };
  });
  const grid = h('div', { class: 'pick-grid', id: 'wait-picks' }, ...cells.map((c) => c.btn));

  const renderPicks = (): void => {
    cells.forEach((c, i) => {
      if (tab === 'animal') {
        const id = ANIMAL_IDS[i];
        if (!id) return;
        c.thumb.replaceChildren(createAvatar({ animal: id, accessory: current.accessory }, 'thumb'));
        c.btn.setAttribute('aria-label', ANIMAL_LABEL[id]);
        c.btn.setAttribute('aria-pressed', String(current.animal === id));
        c.btn.dataset.value = id;
      } else {
        const id = ACCESSORY_IDS[i];
        if (!id) return;
        // tiap kotak = hewan pilihanku memakai aksesori itu; "tanpa aksesori" = lingkaran dicoret
        c.thumb.replaceChildren(id === 'none' ? icon('ban') : createAvatar({ animal: current.animal, accessory: id }, 'thumb'));
        c.btn.setAttribute('aria-label', ACCESSORY_LABEL[id]);
        c.btn.setAttribute('aria-pressed', String(current.accessory === id));
        c.btn.dataset.value = id;
      }
      c.btn.disabled = locked;
    });
  };

  const pop = (): void => {
    if (prefersReducedMotion()) return;
    heroWrap.dataset.pop = 'false';
    void heroWrap.offsetWidth; // mulai ulang animasi
    heroWrap.dataset.pop = 'true';
  };

  const choose = (value: string): void => {
    const next: AvatarSpec =
      tab === 'animal' ? { ...current, animal: value as AvatarSpec['animal'] } : { ...current, accessory: value as AvatarSpec['accessory'] };
    if (sameAvatar(next, current) || locked) return;
    current = next;
    setAvatar(hero, current);
    pop();
    renderPicks();
    onPick?.(current);
  };

  grid.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('button.pick');
    if (btn?.dataset.value) choose(btn.dataset.value);
  });
  for (const input of tabs.inputs) {
    input.addEventListener('change', () => {
      if (!input.checked) return;
      tab = input.value as PickTab;
      renderPicks();
    });
  }

  // titik animasi (CSS saja, lebar tetap) hanya saat menunggu guru; pembaca layar cukup mendengar teksnya
  const WAITING = 'Menunggu guru memulai';
  const statusText = h('span', {}, WAITING);
  const dots = h('span', { class: 'dots', 'aria-hidden': 'true' }, h('span', {}, '.'), h('span', {}, '.'), h('span', {}, '.'));
  const status = h('p', { id: 'wait-status', class: 'wait__status', role: 'status', 'aria-live': 'polite' }, statusText, dots);
  const stack = h('div', { class: 'avatar-stack', 'aria-hidden': 'true' });
  // "+N Teman": teks biasa (bukan lingkaran), gaya sama dengan "N siswa di ruangan"; hanya bila teman > MAX_AVATARS
  const more = h('p', { id: 'wait-more', class: 'muted', hidden: true });
  // jumlah siswa tidak ditampilkan (A98); tetap ada untuk pembaca layar karena tumpukan avatar aria-hidden
  const room = h('p', { id: 'wait-room', class: 'sr-only' });
  const friendsRow = h('div', { class: 'wait__friends', hidden: true }, stack, more);
  // dua tombol persegi ber-ikon di pojok atas: Keluar (kiri), Informasi = Cara Main (kanan); komponen .icon-btn--corner
  const howtoBtn = createIconButton({ id: 'btn-howto', label: 'Informasi', icon: 'info' });
  const leaveBtn = createIconButton({ id: 'btn-leave', label: 'Keluar', icon: 'back' });
  howtoBtn.classList.add('icon-btn--corner');
  leaveBtn.classList.add('icon-btn--corner');
  howtoBtn.title = 'Informasi';
  leaveBtn.title = 'Keluar';
  leaveBtn.dataset.sfx = 'back';

  const el = h(
    'section',
    { id: 'screen-wait', class: 'screen screen--scroll', hidden: true, 'aria-labelledby': 'wait-title' },
    h('div', { class: 'wait__corners' }, leaveBtn, howtoBtn),
    h(
      'div',
      { class: 'wait' },
      // kiri (desktop): kode ruangan + avatar + sapaan; kanan: pemilih + status + tombol. HP: satu kolom urutan sama.
      h('div', { class: 'wait__side' }, h('div', { class: 'wait__top' }, chip), h('div', { class: 'wait__stage' }, heroBox, hello)),
      h(
        'div',
        { class: 'wait__main' },
        h('div', { class: 'wait__picker' }, tabs.el, grid),
        h(
          'div',
          { class: 'wait__foot' },
          status,
          friendsRow,
          room,
        ),
      ),
    ),
  );
  renderPicks();

  return {
    el,
    howtoBtn,
    leaveBtn,
    get onPick() {
      return onPick;
    },
    set onPick(fn) {
      onPick = fn;
    },
    setInfo(name, roomCode, count) {
      setText(hello, `Halo, ${name}!`);
      setText(code, roomCode);
      setText(room, `${count} siswa di ruangan`);
    },
    setAvatar(spec, withPop) {
      if (sameAvatar(spec, current)) return;
      current = spec;
      setAvatar(hero, spec);
      if (withPop) pop();
      renderPicks();
    },
    setFriends(friends, count) {
      // count = semua siswa termasuk aku; teman = count − 1. Teman ≤ MAX_AVATARS: avatar saja; lebih: MAX_AVATARS
      // avatar + "+{sisa} Teman". 0 teman: seluruh baris disembunyikan.
      const shown = friends.slice(0, MAX_AVATARS);
      const rest = Math.max(0, count - 1 - shown.length);
      stack.replaceChildren(...shown.map((f) => createAvatar(f, 'xs')));
      stack.hidden = shown.length === 0;
      setText(more, `+${rest} Teman`);
      more.hidden = rest === 0;
      friendsRow.hidden = shown.length === 0 && rest === 0;
    },
    setLocked(value) {
      if (locked === value) return;
      locked = value;
      renderPicks();
    },
    setCountdown(seconds) {
      // angka besar = overlay hitung mundur layar penuh (components/countdown-overlay.ts); di sini hanya teks status
      dots.hidden = seconds !== null;
      if (seconds === null) {
        setText(statusText, WAITING);
        return;
      }
      setText(statusText, seconds > 0 ? `Permainan dimulai dalam ${seconds}…` : 'Mulai!');
    },
  };
}
