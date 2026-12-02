/**
 * Layar siswa: gabung (kode + nama) dan ruang tunggu (lobi + hitung mundur). Permainan memakai layar game yang sudah
 * ada; hasil memakai over-screen. Hanya pabrik DOM: alur dan jaringan ada di student-controller.ts.
 */
import { settingsSummary } from '../../game/settings';
import type { RoomSettings } from '../../game/settings';
import { NAME_MAX } from '../../net/name-filter';
import { CODE_LENGTH } from '../../net/protocol';
import { createButton } from '../components/button';
import { createSymbolButton } from '../components/controls';
import { createTextField } from '../components/text-field';
import type { TextField } from '../components/text-field';
import { createTitle } from '../components/title';
import { h, setText } from '../dom';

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
  setInfo(name: string, code: string, settings: RoomSettings, count: number): void;
  /** null = menunggu guru; angka = detik hitung mundur. */
  setCountdown(seconds: number | null): void;
}

export function createWaitScreen(): WaitScreen {
  const hello = h('h2', { id: 'wait-title', class: 'h2' }, 'Halo!');
  const status = h('p', { id: 'wait-status', class: 'wait__status', role: 'status', 'aria-live': 'polite' }, 'Menunggu guru memulai permainan…');
  const countdown = h('p', { id: 'wait-countdown', class: 'countdown', hidden: true, 'aria-hidden': 'true' });
  const room = h('p', { id: 'wait-room', class: 'muted' });
  const summary = h('p', { id: 'wait-summary', class: 'muted' });
  const howtoBtn = createSymbolButton({ id: 'btn-howto', label: 'Cara Main', icon: 'help' });
  const leaveBtn = createButton({ id: 'btn-leave', label: 'Keluar', block: true });
  const el = h(
    'section',
    { id: 'screen-wait', class: 'screen screen--scroll', hidden: true, 'aria-labelledby': 'wait-title' },
    h(
      'div',
      { class: 'panel wait' },
      hello,
      status,
      countdown,
      room,
      summary,
      h('div', { class: 'toggles' }, howtoBtn),
      leaveBtn,
    ),
  );
  return {
    el,
    howtoBtn,
    leaveBtn,
    setInfo(name, code, settings, count) {
      setText(hello, `Halo, ${name}!`);
      setText(room, `Ruangan ${code} • ${count} siswa`);
      setText(summary, settingsSummary(settings));
    },
    setCountdown(seconds) {
      countdown.hidden = seconds === null;
      if (seconds === null) {
        setText(status, 'Menunggu guru memulai permainan…');
        return;
      }
      setText(countdown, String(seconds));
      setText(status, seconds > 0 ? `Permainan dimulai dalam ${seconds}…` : 'Mulai!');
    },
  };
}
