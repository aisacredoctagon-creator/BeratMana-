/**
 * Simulasi papan skor live guru (G4b) — HANYA dev server (board-sim.html, tidak ikut build).
 *
 * Merender layar G4b asli (`createLiveScreen` + gaya game) dengan 30–40 siswa tiruan yang menjawab acak tiap
 * 200–1000 ms (skor kelipatan 10 → banyak SERI). Keadaan dikirim ke layar seperti server: urutan peringkat sama dengan
 * `ranked()` di server/core/room.ts (skor ↓, benar ↓, salah ↑, id ↑) dan paling cepat tiap 250 ms (HOST_PUSH_MS).
 *
 * Panel ukur (juga `window.__boardSim.stats` untuk skrip): render/detik, baris DOM baru, baris dipindah di DOM,
 * avatar dibangun ulang, animasi CSS yang dimulai (per nama), dan frame > 50 ms.
 *
 *   http://localhost:5173/BeratMana-/board-sim.html?n=36&push=250
 *   ?n=jumlah siswa (bawaan 36) · ?push=ms antar kiriman (bawaan 250) · ?burst=1 sesekali satu siswa melonjak jauh
 */
import '../styles/fonts.css';
import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/components/button.css';
import '../styles/components/avatar.css';
import '../styles/components/stage.css';
import '../styles/screens/room.css';
import '../styles/motion.css';
import { ACCESSORY_IDS, ANIMAL_IDS } from '../game/avatar';
import type { HostState, PublicPlayer } from '../net/protocol';
import { createLiveScreen } from '../ui/screens/host-screens';

const q = new URLSearchParams(location.search);
const N = Math.max(1, Number(q.get('n') ?? 36));
const PUSH_MS = Math.max(16, Number(q.get('push') ?? 250));
const BURST = q.get('burst') === '1';
const NAMES = ['Ani', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fajar', 'Gita', 'Hadi', 'Indah', 'Joko', 'Kiki', 'Lina', 'Maya', 'Nanda', 'Oki', 'Putri', 'Qori', 'Rina', 'Sari', 'Tono', 'Umar', 'Vina', 'Wati', 'Yusuf', 'Zahra', 'Bayu', 'Dina', 'Rafi', 'Salsa', 'Tegar', 'Ayu', 'Bima', 'Cahya', 'Dimas', 'Elsa', 'Farel', 'Galih', 'Hana', 'Ilham', 'Jihan', 'Kevin', 'Laras', 'Mira', 'Niko', 'Okta'];

interface Sim {
  id: number;
  name: string;
  avatar: PublicPlayer['avatar'];
  score: number;
  correct: number;
  wrong: number;
  streak: number;
  next: number;
}

/* ---------- siswa tiruan ---------- */
let seed = 7;
const rand = (): number => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]!;
const players: Sim[] = Array.from({ length: N }, (_, i) => ({
  id: i + 1,
  name: NAMES[i % NAMES.length]! + (i >= NAMES.length ? ` ${Math.floor(i / NAMES.length) + 1}` : ''),
  avatar: { animal: pick(ANIMAL_IDS), accessory: pick(ACCESSORY_IDS) },
  score: 0,
  correct: 0,
  wrong: 0,
  streak: 0,
  next: 0,
}));

const ranked = (): PublicPlayer[] => {
  const arr = [...players].sort((a, b) => b.score - a.score || b.correct - a.correct || a.wrong - b.wrong || a.id - b.id);
  let rank = 0;
  return arr.map((p, i) => {
    const prev = arr[i - 1];
    if (!prev || prev.score !== p.score || prev.correct !== p.correct) rank = i + 1;
    return { id: p.id, name: p.name, avatar: p.avatar, online: true, left: false, score: p.score, correct: p.correct, wrong: p.wrong, streak: p.streak, maxStreak: p.streak, rank };
  });
};

/* ---------- layar asli ---------- */
const live = createLiveScreen();
live.el.hidden = false;
const app = document.getElementById('app')!;
app.append(live.el);
const list = live.el.querySelector<HTMLOListElement>('.board')!;

/* ---------- pengukuran ---------- */
const stats = {
  renders: 0,
  pushes: 0,
  rowsCreated: 0,
  rowsMoved: 0,
  avatarRebuilt: 0,
  anim: {} as Record<string, number>,
  /** board-row-in yang dimulai pada baris yang SUDAH pernah tampil (= baris berkedip dari transparan). */
  rowInRestart: 0,
  longFrames: 0,
  maxFrameMs: 0,
  startedAt: performance.now(),
};
const seen = new WeakSet<Node>();
const rowInDone = new WeakSet<Element>();
new MutationObserver((recs) => {
  for (const r of recs) {
    for (const n of r.addedNodes) {
      if (!(n instanceof Element)) continue;
      if (r.target === list && n.matches('li')) {
        if (seen.has(n)) stats.rowsMoved++;
        else {
          seen.add(n);
          stats.rowsCreated++;
        }
      } else if (n.matches('svg') && n.parentElement?.classList.contains('avatar') && seen.has(n.parentElement)) {
        stats.avatarRebuilt++;
      }
    }
  }
}).observe(list, { childList: true, subtree: true });
// avatar baru dari baris baru tidak dihitung sebagai "dibangun ulang": tandai avatar setelah baris dibuat
new MutationObserver(() => list.querySelectorAll('.avatar').forEach((a) => seen.add(a))).observe(list, { childList: true });
list.addEventListener('animationstart', (e) => {
  stats.anim[e.animationName] = (stats.anim[e.animationName] ?? 0) + 1;
  const t = e.target as Element;
  if (e.animationName === 'board-row-in' && e.pseudoElement === '') {
    if (rowInDone.has(t)) stats.rowInRestart++;
    rowInDone.add(t);
  }
});
const origRender = live.render.bind(live);
live.render = (st: HostState): void => {
  stats.renders++;
  origRender(st);
};
let lastFrame = performance.now();
const frame = (now: number): void => {
  const dt = now - lastFrame;
  lastFrame = now;
  if (document.visibilityState === 'visible') {
    if (dt > 50) stats.longFrames++;
    stats.maxFrameMs = Math.max(stats.maxFrameMs, dt);
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

/* ---------- panel ---------- */
const panel = document.createElement('pre');
panel.className = 'sim-panel';
document.body.append(panel);
const reset = (): void => {
  Object.assign(stats, { renders: 0, pushes: 0, rowsCreated: 0, rowsMoved: 0, avatarRebuilt: 0, anim: {}, rowInRestart: 0, longFrames: 0, maxFrameMs: 0, startedAt: performance.now() });
};
const show = (): void => {
  const s = (performance.now() - stats.startedAt) / 1000;
  const per = (n: number): string => (n / Math.max(s, 0.001)).toFixed(1);
  panel.textContent = [
    `${N} siswa · kirim tiap ${PUSH_MS} ms · ${s.toFixed(0)} dtk`,
    `render: ${stats.renders} (${per(stats.renders)}/dtk)`,
    `baris baru: ${stats.rowsCreated} · dipindah di DOM: ${stats.rowsMoved} (${per(stats.rowsMoved)}/dtk)`,
    `avatar dibangun ulang: ${stats.avatarRebuilt}`,
    `row-in ulang (kedip): ${stats.rowInRestart}`,
    `animasi: ${Object.entries(stats.anim).map(([k, v]) => `${k.replace('board-', '')} ${v}`).join(' · ') || '-'}`,
    `frame > 50 ms: ${stats.longFrames} · terpanjang ${stats.maxFrameMs.toFixed(0)} ms`,
    '[R] reset hitungan · [Spasi] jeda',
  ].join('\n');
};
setInterval(show, 500);

/* ---------- jalankan ---------- */
let paused = false;
let dirty = true;
let lastPush = 0;
const push = (now: number): void => {
  lastPush = now;
  dirty = false;
  stats.pushes++;
  live.render({ code: 'SIM000', status: 'playing', settings: null, remainingMs: 120000, players: ranked(), endReason: null, rejected: 0 });
};
const step = (): void => {
  const now = performance.now();
  if (!paused) {
    for (const p of players) {
      if (now < p.next) continue;
      p.next = now + 200 + rand() * 800;
      if (rand() < 0.75) {
        p.correct++;
        p.streak++;
        p.score += BURST && rand() < 0.02 ? 200 : 10 * (1 + Math.min(2, Math.floor(p.streak / 3)));
      } else {
        p.wrong++;
        p.streak = 0;
      }
      dirty = true;
    }
  }
  if (dirty && now - lastPush >= PUSH_MS) push(now);
  live.setRemaining(120000, false);
};
push(performance.now());
setInterval(step, 50);
addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') reset();
  if (e.key === ' ') {
    paused = !paused;
    e.preventDefault();
  }
});

declare global {
  interface Window {
    __boardSim: { stats: typeof stats; reset: () => void };
  }
}
window.__boardSim = { stats, reset };
