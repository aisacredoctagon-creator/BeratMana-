import { h } from '../dom';

export interface TextField {
  el: HTMLElement;
  input: HTMLInputElement;
  /** Menampilkan pesan error di bawah kolom (null = sembunyikan). Kolom ditandai aria-invalid. */
  setError(message: string | null): void;
}

/**
 * Kolom teks berlabel (DESIGN.md §4.15): label di atas, kolom ≥ 48px, pesan error di bawah (`role="alert"`).
 * `variant: 'code'` = huruf besar berjarak lebar untuk kode ruangan.
 */
export function createTextField(o: {
  id: string;
  label: string;
  placeholder?: string;
  maxLength?: number;
  variant?: 'text' | 'code';
  autocomplete?: string;
  inputMode?: string;
}): TextField {
  const errId = `${o.id}-error`;
  const input = h('input', {
    id: o.id,
    class: `tfield__input${o.variant === 'code' ? ' tfield__input--code' : ''}`,
    type: 'text',
    placeholder: o.placeholder,
    maxlength: o.maxLength,
    autocomplete: o.autocomplete ?? 'off',
    autocapitalize: o.variant === 'code' ? 'characters' : 'words',
    spellcheck: 'false',
    inputmode: o.inputMode,
    'aria-describedby': errId,
  });
  const error = h('p', { id: errId, class: 'tfield__error', role: 'alert', hidden: true });
  const el = h('div', { class: 'tfield' }, h('label', { class: 'tfield__label', for: o.id }, o.label), input, error);
  return {
    el,
    input,
    setError(message) {
      error.hidden = !message;
      error.textContent = message ?? '';
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    },
  };
}
