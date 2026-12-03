/** Menyalin teks ke papan klip (Clipboard API, cadangan execCommand untuk HTTP lokal / browser lama). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return legacyCopy(text);
  }
}

function legacyCopy(text: string): boolean {
  const before = document.activeElement;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.className = 'sr-only';
  document.body.append(ta);
  ta.select();
  ta.setSelectionRange(0, text.length); // iOS Safari: select() saja tidak menyeleksi isi
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  return ok;
}
