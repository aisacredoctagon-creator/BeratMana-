import { describe, expect, it } from 'vitest';
import { QuestionSequence } from '../../src/generator/sequence';
import type { RoomSettings } from '../../src/game/settings';
import { ERROR_TEXT } from '../../src/net/protocol';
import type { HostState, ServerMessage, StudentState } from '../../src/net/protocol';
import { Room } from './room';
import type { Conn } from './room';

import { isAccessoryId, isAnimalId } from '../../src/game/avatar';
const ISA = (a: { animal: unknown; accessory: unknown }): boolean => isAnimalId(a.animal) && isAccessoryId(a.accessory);

const SETTINGS: RoomSettings = { difficulty: 'easy', types: ['add'], duration: 60 };

/** Koneksi palsu: mencatat semua pesan yang dikirim server. */
class FakeConn implements Conn {
  static n = 0;
  readonly id = `t${FakeConn.n++}`;
  readonly inbox: ServerMessage[] = [];
  closed = false;
  private seq = 1;
  constructor(private readonly room: Room) {
    room.connect(this);
  }
  send(msg: ServerMessage): void {
    this.inbox.push(msg);
  }
  close(): void {
    this.closed = true;
  }
  /** Kirim permintaan dan kembalikan balasannya. */
  req(op: string, data: unknown = {}): { ok: boolean; data?: unknown; error?: string } {
    const id = this.seq++;
    this.room.receive(this, JSON.stringify({ id, op, data }));
    const res = this.inbox.find((m) => m.t === 'res' && m.id === id);
    if (!res || res.t !== 'res') throw new Error('tanpa balasan');
    return res.ok ? { ok: true, data: res.data } : { ok: false, error: res.error };
  }
  events(ev: string): unknown[] {
    return this.inbox.filter((m) => m.t === 'ev' && m.ev === ev).map((m) => (m.t === 'ev' ? m.data : null));
  }
  last<T>(ev: string): T {
    const all = this.events(ev);
    return all[all.length - 1] as T;
  }
}

function setup(settings: RoomSettings | null = SETTINGS) {
  let now = 1_000_000;
  const clock = { advance: (ms: number) => (now += ms), get: () => now };
  const room = new Room('ABC234', settings && { ...settings }, { now: () => now, countdownMs: 3000, lobbyDropMs: 30_000, offlineEndMs: 60_000 });
  const host = new FakeConn(room);
  expect(host.req('host:restore', { code: 'ABC234', hostToken: room.hostToken }).ok).toBe(true);
  return { room, host, clock };
}

const join = (room: Room, name: string, token?: string) => {
  const c = new FakeConn(room);
  const r = c.req('student:join', { code: 'abc234', name, token });
  return { c, r, state: r.data as StudentState };
};

describe('Room: masuk ruangan', () => {
  it('guru dengan token salah ditolak', () => {
    const { room } = setup();
    const other = new FakeConn(room);
    expect(other.req('host:restore', { code: 'ABC234', hostToken: 'salah' }).error).toBe('not-found');
    expect(other.req('host:start').error).toBe('not-host');
  });

  it('siswa masuk dan muncul di daftar guru', () => {
    const { room, host, clock } = setup();
    const a = join(room, '  Budi  ');
    expect(a.r.ok).toBe(true);
    expect(a.state.me.name).toBe('Budi');
    expect(a.state.status).toBe('lobby');
    clock.advance(300);
    room.tick();
    expect(host.last<HostState>('host:state').players.map((p) => p.name)).toEqual(['Budi']);
  });

  it('ruang tunggu: jumlah siswa ikut diperbarui saat siswa lain masuk atau keluar', () => {
    const { room } = setup();
    const a = join(room, 'Ani');
    room.tick();
    join(room, 'Budi');
    const c = join(room, 'Citra');
    room.tick();
    expect(a.c.last<StudentState>('student:state').count).toBe(3);
    c.c.req('student:leave');
    room.tick();
    expect(a.c.last<StudentState>('student:state').count).toBe(2);
  });

  it('menolak kode salah, nama kosong, nama kasar, dan nama kembar (tanpa beda huruf besar/kecil)', () => {
    const { room } = setup();
    const c = new FakeConn(room);
    expect(c.req('student:join', { code: 'ZZZZZZ', name: 'Ani' }).error).toBe('not-found');
    expect(c.req('student:join', { code: 'ABC234', name: '   ' }).error).toBe('name-empty');
    expect(c.req('student:join', { code: 'ABC234', name: 'b4ngs4t' }).error).toBe('name-rude');
    expect(join(room, 'Ani').r.ok).toBe(true);
    expect(join(room, 'ANI').r.error).toBe('name-taken');
  });

  it('ruangan terkunci setelah guru menekan Mulai', () => {
    const { room, host } = setup();
    join(room, 'Ani');
    expect(host.req('host:start').ok).toBe(true);
    expect(join(room, 'Telat').r.error).toBe('locked');
  });

  it('Mulai tanpa siswa ditolak', () => {
    const { host } = setup();
    expect(host.req('host:start').error).toBe('no-players');
  });

  it('tab guru baru menggantikan tab lama', () => {
    const { room, host } = setup();
    const tab2 = new FakeConn(room);
    expect(tab2.req('host:restore', { code: 'ABC234', hostToken: room.hostToken }).ok).toBe(true);
    expect(host.events('host:replaced')).toHaveLength(1);
    expect(host.req('host:start').error).toBe('not-host');
  });
});

describe('Room: pengaturan soal diatur di lobi', () => {
  it('ruangan baru tanpa pengaturan: guru melihat null, Mulai ditolak sampai diatur', () => {
    const { room, host } = setup(null);
    join(room, 'Ani');
    expect(room.hostState().settings).toBeNull();
    expect(host.req('host:start').error).toBe('no-settings');
    expect(room.status).toBe('lobby');
    const res = host.req('host:settings', { difficulty: 'hard', types: ['mul', 'add'], duration: 180 });
    expect(res.ok).toBe(true);
    expect(res.data).toEqual({ difficulty: 'hard', types: ['add', 'mul'], duration: 180 });
    expect(host.last<HostState>('host:state').settings).toEqual({ difficulty: 'hard', types: ['add', 'mul'], duration: 180 });
    expect(host.req('host:start').ok).toBe(true);
  });

  it('pengaturan tidak sah ditolak, hanya guru yang boleh mengatur', () => {
    const { room, host } = setup(null);
    expect(host.req('host:settings', { difficulty: 'super', types: ['add'], duration: 60 }).error).toBe('bad-request');
    expect(host.req('host:settings', { difficulty: 'easy', types: [], duration: 60 }).error).toBe('bad-request');
    expect(host.req('host:settings', { difficulty: 'easy', types: ['add'], duration: 61 }).error).toBe('bad-request');
    expect(join(room, 'Ani').c.req('host:settings', SETTINGS).error).toBe('not-host');
    expect(room.settings).toBeNull();
  });

  it('pengaturan terkunci setelah Mulai dan tetap berlaku saat Main Lagi', () => {
    const { room, host, clock } = setup(null);
    join(room, 'Ani');
    host.req('host:settings', SETTINGS);
    host.req('host:start');
    expect(host.req('host:settings', { ...SETTINGS, duration: 300 }).error).toBe('settings-locked');
    clock.advance(3000);
    room.tick();
    clock.advance(60_000);
    room.tick();
    expect(room.status).toBe('ended');
    expect(host.req('host:again').ok).toBe(true);
    expect(room.hostState().settings).toEqual(SETTINGS);
  });

  it('siswa di lobi tetap bisa masuk walau soal belum diatur', () => {
    const { room } = setup(null);
    const a = join(room, 'Ani');
    expect(a.r.ok).toBe(true);
    expect(a.state.settings).toBeNull();
  });
});

describe('Room: alur permainan', () => {
  it('lobi → hitung mundur → bermain → waktu habis', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    host.req('host:start');
    expect(room.status).toBe('countdown');
    expect(a.c.last<StudentState>('student:state').status).toBe('countdown');
    clock.advance(3000);
    room.tick();
    expect(room.status).toBe('playing');
    const playing = a.c.last<StudentState>('student:state');
    expect(playing.seed).not.toBe(0);
    expect(playing.remainingMs).toBe(60_000);
    clock.advance(60_000);
    room.tick();
    expect(room.status).toBe('ended');
    const end = a.c.last<StudentState>('student:state');
    expect(end.endReason).toBe('time');
    expect(end.board).toMatchObject([{ rank: 1, name: 'Ani', score: 0 }]);
  });

  it('skor dihitung server dari urutan soal yang sama dengan klien; jawaban ganda diabaikan', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    const st = a.c.last<StudentState>('student:state');
    const seq = new QuestionSequence({ seed: st.seed, difficulty: SETTINGS.difficulty, types: SETTINGS.types });

    // soal 0 benar, soal 1 salah, soal 2 benar
    const q0 = seq.at(0);
    clock.advance(500);
    let r = a.c.req('student:answer', { no: 0, side: q0.heavier });
    expect(r.data).toMatchObject({ correct: true, stats: { score: 10, correct: 1, streak: 1, next: 1 } });

    // jawaban ganda untuk soal 0 (mis. klik dua kali) tidak mengubah skor
    clock.advance(500);
    r = a.c.req('student:answer', { no: 0, side: q0.heavier });
    expect(r.data).toMatchObject({ stale: true, stats: { score: 10, next: 1 } });

    const q1 = seq.at(1);
    clock.advance(500);
    r = a.c.req('student:answer', { no: 1, side: q1.heavier === 'left' ? 'right' : 'left' });
    expect(r.data).toMatchObject({ correct: false, stats: { score: 10, wrong: 1, streak: 0, next: 2 } });

    clock.advance(500);
    r = a.c.req('student:answer', { no: 2, side: seq.at(2).heavier });
    expect(r.data).toMatchObject({ correct: true, stats: { score: 20, correct: 2 } });

    clock.advance(300);
    room.tick();
    expect(host.last<HostState>('host:state').players[0]).toMatchObject({ name: 'Ani', score: 20, correct: 2, wrong: 1 });
  });

  it('jawaban di luar waktu bermain ditolak', () => {
    const { room, host } = setup();
    const a = join(room, 'Ani');
    expect(a.c.req('student:answer', { no: 0, side: 'left' }).error).toBe('not-playing');
    host.req('host:start');
    expect(a.c.req('student:answer', { no: 0, side: 'left' }).error).toBe('not-playing'); // masih hitung mundur
  });

  it('guru menekan Akhiri', () => {
    const { room, host, clock } = setup();
    join(room, 'Ani');
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    expect(host.req('host:end').ok).toBe(true);
    expect(room.status).toBe('ended');
    expect(host.last<HostState>('host:state').endReason).toBe('host');
  });

  it('selesai bila semua siswa keluar', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    const b = join(room, 'Budi');
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    a.c.req('student:leave');
    expect(room.status).toBe('playing');
    b.c.req('student:leave');
    expect(room.status).toBe('ended');
    expect(host.last<HostState>('host:state').endReason).toBe('all-left');
  });

  it('selesai bila semua siswa putus lebih dari 60 detik', () => {
    const { room, host, clock } = setup({ ...SETTINGS, duration: 300 });
    const a = join(room, 'Ani');
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    room.disconnect(a.c);
    clock.advance(59_000);
    room.tick();
    expect(room.status).toBe('playing');
    clock.advance(1_000);
    room.tick();
    expect(room.status).toBe('ended');
    expect(host.last<HostState>('host:state').endReason).toBe('all-left');
  });

  it('Main Lagi: kembali ke lobi, skor direset, siswa yang keluar dibuang', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    const b = join(room, 'Budi');
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    b.c.req('student:leave');
    host.req('host:end');
    expect(host.req('host:again').ok).toBe(true);
    expect(room.status).toBe('lobby');
    const st = a.c.last<StudentState>('student:state');
    expect(st.status).toBe('lobby');
    expect(st.stats.score).toBe(0);
    expect(host.last<HostState>('host:state').players.map((p) => p.name)).toEqual(['Ani']);
  });
});

describe('Room: putus dan sambung ulang', () => {
  it('siswa yang refresh saat bermain kembali dengan skor dan nomor soal yang sama', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    const st = a.c.last<StudentState>('student:state');
    const seq = new QuestionSequence({ seed: st.seed, difficulty: 'easy', types: ['add'] });
    clock.advance(500);
    a.c.req('student:answer', { no: 0, side: seq.at(0).heavier });

    room.disconnect(a.c);
    clock.advance(5000);
    room.tick();
    expect(host.last<HostState>('host:state').players[0]?.online).toBe(false);

    const again = join(room, 'nama diabaikan', a.state.token);
    expect(again.r.ok).toBe(true);
    expect(again.state).toMatchObject({ status: 'playing', seed: st.seed, me: { name: 'Ani' }, stats: { score: 10, next: 1 } });
    clock.advance(300);
    room.tick();
    expect(host.last<HostState>('host:state').players[0]?.online).toBe(true);
  });

  it('token hilang: nama yang sama mengambil alih siswa yang terputus (juga saat bermain), tetapi tidak yang masih online', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    join(room, 'Budi');
    expect(join(room, 'ani').r).toMatchObject({ ok: false, error: 'name-taken' }); // Ani masih online
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    expect(join(room, 'Ani').r).toMatchObject({ ok: false, error: 'locked' }); // online + sudah mulai
    room.disconnect(a.c);
    clock.advance(5000);
    room.tick();
    const back = join(room, 'ANI'); // tanpa token, huruf beda
    expect(back.r.ok).toBe(true);
    expect(back.state).toMatchObject({ status: 'playing', me: { name: 'Ani' } });
    expect(host.last<HostState>('host:state').players).toHaveLength(2); // tidak membuat siswa kembar
    expect(join(room, 'Citra').r).toMatchObject({ ok: false, error: 'locked' }); // siswa baru tetap ditolak
  });

  it('ruangan penuh: siswa baru ditolak dengan pesan singkat, tetapi siswa yang terputus tetap bisa kembali', () => {
    const room = new Room('ABC234', { ...SETTINGS }, { now: () => 1_000_000, countdownMs: 3000, lobbyDropMs: 30_000, offlineEndMs: 60_000, maxPlayers: 2 });
    const a = join(room, 'Ani');
    join(room, 'Budi');
    const full = join(room, 'Citra');
    expect(full.r).toMatchObject({ ok: false, error: 'full' });
    expect(ERROR_TEXT.full.length).toBeLessThanOrEqual(40);
    room.disconnect(a.c);
    expect(join(room, 'Ani').r.ok).toBe(true); // mengambil alih kursinya sendiri, tidak menambah pemain
  });

  it('siswa yang menekan Keluar tidak bisa mengambil alih nama setelah permainan dimulai', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    join(room, 'Budi');
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    a.c.req('student:leave');
    expect(join(room, 'Ani').r).toMatchObject({ ok: false, error: 'locked' });
  });

  it('guru menerima semua siswa (urut peringkat) di lobi, saat bermain, dan di hasil', () => {
    const { room, host, clock } = setup();
    const kids = Array.from({ length: 12 }, (_, i) => join(room, `S${i}`));
    clock.advance(300);
    room.tick();
    expect(host.last<HostState>('host:state').players).toHaveLength(12);
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    clock.advance(1000);
    room.tick();
    const live = host.last<HostState>('host:state').players;
    expect(live).toHaveLength(12);
    expect(live.every((p, i) => !i || (live[i - 1]?.rank ?? 0) <= p.rank)).toBe(true);
    expect(kids[0]?.c.closed).toBe(false);
    host.req('host:end');
    expect(host.last<HostState>('host:state').players).toHaveLength(12);
  });

  it('koneksi lama ditutup bila token yang sama masuk dari tab baru', () => {
    const { room } = setup();
    const a = join(room, 'Ani');
    join(room, '', a.state.token);
    expect(a.c.closed).toBe(true);
  });

  it('siswa yang putus di lobi dihapus setelah 30 detik (nama bisa dipakai lagi)', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    room.disconnect(a.c);
    clock.advance(29_000);
    room.tick();
    expect(host.last<HostState>('host:state').players).toHaveLength(1);
    clock.advance(2_000);
    room.tick();
    expect(host.last<HostState>('host:state').players).toHaveLength(0);
    expect(join(room, 'Ani').r.ok).toBe(true);
  });

  it('peringkat seri berbagi nomor', () => {
    const { room, host, clock } = setup();
    join(room, 'Ani');
    join(room, 'Budi');
    clock.advance(300);
    room.tick();
    expect(host.last<HostState>('host:state').players.map((p) => p.rank)).toEqual([1, 1]);
  });

  it('Tutup ruangan memberi tahu siswa', () => {
    const { room, host } = setup();
    const a = join(room, 'Ani');
    host.req('host:close');
    expect(room.closed).toBe(true);
    expect(a.c.events('closed')).toHaveLength(1);
  });

  it('pesan rusak tidak mematikan ruangan', () => {
    const { room } = setup();
    const c = new FakeConn(room);
    room.receive(c, 'bukan json');
    room.receive(c, JSON.stringify({ id: 1, op: 'tidak-ada' }));
    expect(c.inbox[0]).toMatchObject({ t: 'res', id: 1, ok: false, error: 'bad-request' });
  });
});

describe('Room: karakter (avatar)', () => {
  const MINE = { animal: 'panda', accessory: 'crown' };

  it('siswa selalu punya avatar sah: acak bila tidak dikirim, atau pakai pilihan localStorage bila sah', () => {
    const { room } = setup();
    const a = join(room, 'Ani');
    expect(ISA(a.state.me.avatar)).toBe(true);
    const b = new FakeConn(room);
    const r = b.req('student:join', { code: 'ABC234', name: 'Budi', avatar: MINE });
    expect((r.data as StudentState).me.avatar).toEqual(MINE);
    const c = new FakeConn(room);
    const bad = c.req('student:join', { code: 'ABC234', name: 'Cici', avatar: { animal: 'rabbit', accessory: 'glasses' } });
    expect(ISA((bad.data as StudentState).me.avatar)).toBe(true);
  });

  it('ganti karakter di lobi: guru dan teman melihatnya; id tidak sah ditolak', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    const b = join(room, 'Budi');
    expect(a.c.req('student:avatar', { animal: 'zebra', accessory: 'none' }).error).toBe('bad-request');
    expect(a.c.req('student:avatar', MINE).ok).toBe(true);
    clock.advance(300);
    room.tick();
    const players = host.last<HostState>('host:state').players;
    expect(players.find((p) => p.name === 'Ani')?.avatar).toEqual(MINE);
    // teman (Budi) menerima state baru berisi avatar Ani
    expect(b.c.last<StudentState>('student:state').friends).toContainEqual(MINE);
  });

  it('terkunci setelah guru menekan Mulai, lalu terbuka lagi di Main Lagi', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    host.req('host:start');
    expect(a.c.req('student:avatar', MINE).error).toBe('avatar-locked');
    clock.advance(3000);
    room.tick();
    expect(a.c.req('student:avatar', MINE).error).toBe('avatar-locked');
    host.req('host:end');
    host.req('host:again');
    expect(a.c.req('student:avatar', MINE).ok).toBe(true);
  });

  it('avatar bertahan saat sambung ulang dengan token dan ikut ke papan hasil', () => {
    const { room, host, clock } = setup();
    const a = join(room, 'Ani');
    a.c.req('student:avatar', MINE);
    room.disconnect(a.c);
    const again = join(room, 'Ani', a.state.token);
    expect(again.state.me.avatar).toEqual(MINE);
    host.req('host:start');
    clock.advance(3000);
    room.tick();
    host.req('host:end');
    expect(again.c.last<StudentState>('student:state').board?.[0]?.avatar).toEqual(MINE);
  });

  it('friends: paling banyak 5, tidak termasuk diri sendiri', () => {
    const { room } = setup();
    const first = join(room, 'S0');
    for (let i = 1; i < 9; i++) join(room, `S${i}`);
    room.tick();
    const st = first.c.last<StudentState>('student:state');
    expect(st.count).toBe(9);
    expect(st.friends).toHaveLength(5);
  });
});
