/**
 * Layar siswa: gabung (kode + nama) dan ruang tunggu (lobi + hitung mundur). Permainan memakai layar game yang sudah
 * ada; hasil memakai over-screen. Hanya pabrik DOM: alur dan jaringan ada di student-controller.ts.
 */
import { ACCESSORY_IDS, ACCESSORY_LABEL, ANIMAL_IDS, ANIMAL_LABEL, sameAvatar } from '../../game/avatar';
import type { AvatarSpec } from '../../game/avatar';
import { settingsSummary } from '../../game/settings';
import type { RoomSettings } from '../../game/settings';
import { NAME_MAX } from '../../net/name-filter';
import { CODE_LENGTH } from '../../net/protocol';
import { createAvatar, setAvatar } from '../components/avatar';
import { createButton } from '../components/button';
import { createSegmented, createSymbolButton } from '../components/controls';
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
    { id: 'screen-join', class: 'screen screen--scroll', hidden: true, 'aria-labelledby': 'join-title' },
    h(
      'div',
      { class: 'join' },
      createTitle('join-game-title', 'menu'),
      h('div', { class: 'panel join__panel' }, h('h2', { id: 'join-title', class: 'h2' }, 'Gabung Ruangan'), form),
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
  setInfo(name: string, code: string, settings: RoomSettings, count: number): void;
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

export function createWaitScreen(): WaitScreen {
  let current: AvatarSpec = { animal: ANIMAL_IDS[0], accessory: 'none' };
  let tab: PickTab = 'animal';
  let locked = false;
  let onPick: ((spec: AvatarSpec) => void) | null = null;

  const code = h('b', { id: 'wait-code' }, '------');
  const chip = h('p', { class: 'room-chip' }, 'Ruangan ', code);
  const hero = createAvatar(current, 'hero', true);
  const heroWrap = h('div', { class: 'wait__hero' }, hero);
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
    const btn = h('button', { type: 'button', class: 'pick', 'aria-pressed': 'false' }, thumb, check);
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

  const status = h('p', { id: 'wait-status', class: 'wait__status', role: 'status', 'aria-live': 'polite' }, 'Menunggu guru memulai…');
  const countdown = h('p', { id: 'wait-countdown', class: 'countdown', hidden: true, 'aria-hidden': 'true' });
  const stack = h('div', { class: 'avatar-stack', 'aria-hidden': 'true' });
  const room = h('p', { id: 'wait-room', class: 'muted' });
  const summary = h('p', { id: 'wait-summary', class: 'muted' });
  const howtoBtn = createSymbolButton({ id: 'btn-howto', label: 'Cara Main', icon: 'help' });
  const leaveBtn = createButton({ id: 'btn-leave', label: 'Keluar' });

  const el = h(
    'section',
    { id: 'screen-wait', class: 'screen screen--scroll', hidden: true, 'aria-labelledby': 'wait-title' },
    h(
      'div',
      { class: 'wait' },
      h('div', { class: 'wait__top' }, chip),
      h('div', { class: 'wait__stage' }, heroWrap, hello),
      h('div', { class: 'wait__picker' }, tabs.el, grid),
      h(
        'div',
        { class: 'wait__foot' },
        status,
        countdown,
        h('div', { class: 'wait__friends' }, stack, room),
        summary,
        h('div', { class: 'wait__actions' }, howtoBtn, leaveBtn),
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
    setInfo(name, roomCode, settings, count) {
      setText(hello, `Halo, ${name}!`);
      setText(code, roomCode);
      setText(room, `${count} siswa di ruangan`);
      setText(summary, settingsSummary(settings));
    },
    setAvatar(spec, withPop) {
      if (sameAvatar(spec, current)) return;
      current = spec;
      setAvatar(hero, spec);
      if (withPop) pop();
      renderPicks();
    },
    setFriends(friends, count) {
      const more = Math.max(0, count - 1 - friends.length);
      stack.replaceChildren(...friends.map((f) => createAvatar(f, 'xs')), ...(more > 0 ? [h('span', { class: 'avatar-stack__more' }, `+${more}`)] : []));
      stack.hidden = friends.length === 0;
    },
    setLocked(value) {
      if (locked === value) return;
      locked = value;
      renderPicks();
    },
    setCountdown(seconds) {
      countdown.hidden = seconds === null;
      if (seconds === null) {
        setText(status, 'Menunggu guru memulai…');
        return;
      }
      setText(countdown, String(seconds));
      setText(status, seconds > 0 ? `Permainan dimulai dalam ${seconds}…` : 'Mulai!');
    },
  };
}
