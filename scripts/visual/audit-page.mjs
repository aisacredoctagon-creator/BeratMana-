// Audit tampilan satu layar (dijalankan di halaman lewat page.evaluate). Dipakai shot.mjs bila AUDIT=1.
// Melaporkan: scroll horizontal, elemen keluar layar / terpotong, elemen interaktif bertumpuk, area sentuh < 44px
// (diuji dengan elementFromPoint di tepi kotak 44×44 sekeliling titik tengah, jadi perluasan ::before/::after ikut dihitung).
export function auditPage() {
  const MIN = 44;
  const vw = innerWidth;
  const vh = innerHeight;
  const out = { overflowX: [], offscreen: [], clipped: [], overlap: [], smallHit: [] };
  const visible = (e) => {
    if (!e.isConnected) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let p = e; p; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false;
      if (p.hidden) return false;
    }
    return true;
  };
  const name = (e) => {
    const id = e.id ? `#${e.id}` : '';
    const cls = typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    const txt = (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return `${e.tagName.toLowerCase()}${id}${cls}${txt ? ` "${txt}"` : ''}`;
  };
  const scrollerX = (e) => {
    for (let p = e.parentElement; p; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(c.overflowX) && p !== document.body && p !== document.documentElement) return p;
    }
    return null;
  };
  // 1. scroll horizontal (dokumen dan layar yang sedang tampil)
  if (document.documentElement.scrollWidth > vw + 1) out.overflowX.push(`document ${document.documentElement.scrollWidth}>${vw}`);
  for (const s of document.querySelectorAll('.screen, [role=dialog], .overlay, .modal')) {
    if (visible(s) && s.scrollWidth > s.clientWidth + 1) out.overflowX.push(`${name(s)} ${s.scrollWidth}>${s.clientWidth}`);
  }
  const all = [...document.querySelectorAll('body *')].filter((e) => !(e instanceof SVGElement) || e.tagName === 'svg');
  // 2. keluar layar secara horizontal (tidak di dalam penggulung) dan teks terpotong tanpa ellipsis
  for (const e of all) {
    if (!visible(e)) continue;
    const r = e.getBoundingClientRect();
    const sc = scrollerX(e);
    if (!sc && (r.right > vw + 1 || r.left < -1)) out.offscreen.push(`${name(e)} x ${Math.round(r.left)}..${Math.round(r.right)}`);
    const c = getComputedStyle(e);
    const hasText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const srOnly = e.closest(".sr-only") || e.clientWidth <= 1; // teks khusus pembaca layar
    if (hasText && !srOnly && e.scrollWidth > e.clientWidth + 1 && c.textOverflow !== 'ellipsis' && /(hidden|clip)/.test(c.overflowX)) out.clipped.push(`${name(e)} ${e.scrollWidth}>${e.clientWidth}`);
  }
  // 3. elemen interaktif
  const inter = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [tabindex="0"]')].filter((e) => {
    if (!visible(e)) return false;
    if (e.matches('input[type=radio], input[type=checkbox]')) return false; // diwakili label
    return true;
  });
  const labels = [...document.querySelectorAll('label')].filter((l) => visible(l) && l.querySelector('input[type=radio], input[type=checkbox]'));
  // hanya elemen yang paling atas di titik tengahnya (bukan yang tertutup pop-up/overlay)
  const onTop = (e) => { const r = e.getBoundingClientRect(); const x = Math.min(Math.max(r.left + r.width / 2, 0), vw - 1); const y = r.top + r.height / 2; if (y < 0 || y >= vh) return true; const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t) || t.contains(e) || (e.htmlFor && t.closest(`label[for="${e.htmlFor}"]`) === e) || (t.closest("label") === e)); };
  const targets = [...inter, ...labels].filter(onTop);
  const hits = (e, x, y) => {
    if (x < 0 || y < 0 || x >= vw || y >= vh) return true; // di luar layar: tidak bisa diuji, anggap lolos
    const t = document.elementFromPoint(x, y);
    return !!t && (t === e || e.contains(t) || (e.htmlFor && t.closest(`label[for="${e.htmlFor}"]`) === e));
  };
  for (const e of targets) {
    const r = e.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue; // di luar layar vertikal (perlu scroll): lewati uji titik
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    if (r.width >= MIN && r.height >= MIN) continue;
    const pts = [
      [cx - MIN / 2 + 1, cy],
      [cx + MIN / 2 - 1, cy],
      [cx, cy - MIN / 2 + 1],
      [cx, cy + MIN / 2 - 1],
    ];
    const miss = pts.filter(([x, y]) => !hits(e, x, y));
    if (miss.length) out.smallHit.push(`${name(e)} ${Math.round(r.width)}×${Math.round(r.height)} (miss ${miss.length}/4)`);
  }
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i];
      const b = targets[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 2 && h > 2) out.overlap.push(`${name(a)} ∩ ${name(b)} ${Math.round(w)}×${Math.round(h)}`);
    }
  }
  // 4. konten di luar layar vertikal pada layar yang TIDAK bisa di-scroll
  const scrollsY = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p); if (/(auto|scroll)/.test(c.overflowY) && p.scrollHeight > p.clientHeight) return true; } return false; };
  for (const s of document.querySelectorAll('.screen, [role=dialog], dialog[open]')) {
    if (!visible(s)) continue;
    for (const e of s.querySelectorAll('button, h1, h2, p')) {
      if (!visible(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.bottom > vh + 1 && !scrollsY(e)) out.offscreen.push(`${name(e)} y ${Math.round(r.top)}..${Math.round(r.bottom)} > ${vh}`);
    }
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])].slice(0, 12);
  return out;
}
