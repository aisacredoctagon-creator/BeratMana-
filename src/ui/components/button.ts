import { h } from '../dom';
import { icon } from './icons';
import type { IconName } from './icons';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface ButtonOptions {
  label: string;
  variant?: ButtonVariant;
  id?: string;
  icon?: IconName;
  block?: boolean;
  /** Kecil: untuk aksi sekunder yang tidak boleh mencolok (mis. Akhiri di papan skor guru). */
  small?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Tombol utama (koral 3D) atau sekunder (putih 3D). Lihat DESIGN.md §4.1. */
export function createButton(o: ButtonOptions): HTMLButtonElement {
  const cls = ['btn', o.variant === 'primary' ? 'btn--primary' : '', o.variant === 'ghost' ? 'btn--ghost' : '', o.small ? 'btn--sm' : '', o.block ? 'btn--block' : '', o.className ?? '']
    .filter(Boolean)
    .join(' ');
  const btn = h(
    'button',
    {
      type: 'button',
      id: o.id,
      class: cls,
      disabled: o.disabled,
    },
    o.icon ? icon(o.icon) : null,
    h('span', {}, o.label),
  );
  return btn;
}

export interface IconButtonOptions {
  icon: IconName;
  label: string;
  id?: string;
  dataHud?: string;
  /** Kelas tambahan, mis. `icon-btn--plain` (ikon saja, tanpa tombol 3D). */
  className?: string;
}

/** Tombol ikon 40px (area sentuh 48px). Lihat DESIGN.md §4.2. */
export function createIconButton(o: IconButtonOptions): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', id: o.id, class: ['icon-btn', o.className ?? ''].filter(Boolean).join(' '), 'aria-label': o.label, 'data-hud': o.dataHud },
    icon(o.icon),
  );
}

export type AnswerSide = 'left' | 'right';
export type AnswerFeedback = 'good' | 'bad' | null;

/** Tombol jawab: panah tebal ke kiri (biru) dan ke kanan (koral). Lihat DESIGN.md §4.3. */
export function createAnswerButton(side: AnswerSide, id: string, label: string): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', id, class: `answer answer--${side}`, 'aria-label': label, disabled: true },
    h('span', { class: 'answer__arrow' }, icon(side === 'left' ? 'arrowLeft' : 'arrowRight')),
  );
}

export function setAnswerFeedback(btn: HTMLElement, kind: AnswerFeedback): void {
  if (kind === null) btn.removeAttribute('data-feedback');
  else btn.setAttribute('data-feedback', kind);
}
