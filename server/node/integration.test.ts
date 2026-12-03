/**
 * Tes integrasi lewat jaringan sungguhan: server Node di port acak, 1 guru + 3 siswa dengan WebSocket.
 * Mengikuti pola tes socket Pacuan-Kuda (mulaiServer({port: 0, uji: true}) + klien socket).
 */
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { RoomSettings } from '../../src/game/settings';
import { QuestionSequence } from '../../src/generator/sequence';
import type { CreateRoomResponse, HostState, ServerMessage, StudentState } from '../../src/net/protocol';
import { startServer } from './server';
import type { RunningServer } from './server';

const SETTINGS: RoomSettings = { difficulty: 'medium', types: ['add', 'sub', 'mul'], duration: 60 };

class Client {
  private seq = 1;
  private readonly waiting = new Map<number, (m: ServerMessage) => void>();
  readonly events: { ev: string; data: unknown }[] = [];
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw)) as ServerMessage;
      if (m.t === 'res') this.waiting.get(m.id)?.(m);
      else this.events.push({ ev: m.ev, data: m.data });
    });
  }
  static open(port: number, code: string): Promise<Client> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?room=${code}`);
    return new Promise((ok, fail) => {
      ws.once('open', () => ok(new Client(ws)));
      ws.once('error', fail);
    });
  }
  req<T = unknown>(op: string, data: unknown = {}): Promise<{ ok: boolean; data: T; error?: string }> {
    const id = this.seq++;
    return new Promise((ok) => {
      this.waiting.set(id, (m) => ok(m.t === 'res' && m.ok ? { ok: true, data: m.data as T } : { ok: false, data: null as T, error: m.t === 'res' && !m.ok ? m.error : '' }));
      this.ws.send(JSON.stringify({ id, op, data }));
    });
  }
  async waitFor<T>(ev: string, pred: (d: T) => boolean = () => true, ms = 5000): Promise<T> {
    const start = Date.now();
    while (Date.now() - start < ms) {
      const hit = [...this.events].reverse().find((e) => e.ev === ev && pred(e.data as T));
      if (hit) return hit.data as T;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`tidak menerima ${ev}`);
  }
  close(): void {
    this.ws.close();
  }
}

let srv: RunningServer | null = null;
const clients: Client[] = [];
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await srv?.close();
  srv = null;
});

async function createRoom(port: number): Promise<CreateRoomResponse> {
  const res = await fetch(`http://127.0.0.1:${port}/api/rooms`, { method: 'POST', body: JSON.stringify({ settings: SETTINGS }) });
  expect(res.status).toBe(200);
  return (await res.json()) as CreateRoomResponse;
}

describe('server Node: 1 guru + 3 siswa', () => {
  it('buat ruangan → gabung → mulai → skor realtime di guru → sambung ulang → selesai', async () => {
    srv = await startServer({ port: 0, room: { countdownMs: 200 } });
    const { port } = srv;
    const { code, hostToken } = await createRoom(port);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    const host = await Client.open(port, code);
    clients.push(host);
    expect((await host.req('host:restore', { code, hostToken })).ok).toBe(true);

    // kode salah ditolak
    const wrong = await Client.open(port, 'ZZZZZZ');
    clients.push(wrong);
    expect((await wrong.req('student:join', { code: 'ZZZZZZ', name: 'X' })).error).toBe('not-found');

    const names = ['Ani', 'Budi', 'Citra'];
    const students: { c: Client; state: StudentState }[] = [];
    for (const name of names) {
      const c = await Client.open(port, code);
      clients.push(c);
      const r = await c.req<StudentState>('student:join', { code: code.toLowerCase(), name });
      expect(r.ok).toBe(true);
      students.push({ c, state: r.data });
    }
    // nama kembar ditolak
    const dup = await Client.open(port, code);
    clients.push(dup);
    expect((await dup.req('student:join', { code, name: 'budi' })).error).toBe('name-taken');

    await host.waitFor<HostState>('host:state', (s) => s.players.length === 3);

    expect((await host.req('host:start')).ok).toBe(true);
    // siswa terlambat ditolak karena ruangan terkunci
    expect((await dup.req('student:join', { code, name: 'Telat' })).error).toBe('locked');

    const playing = await Promise.all(students.map((s) => s.c.waitFor<StudentState>('student:state', (d) => d.status === 'playing')));
    const seeds = new Set(playing.map((p) => p.seed));
    expect(seeds.size).toBe(1); // semua siswa mendapat urutan soal yang sama
    const seq = new QuestionSequence({ seed: playing[0]!.seed, difficulty: SETTINGS.difficulty, types: SETTINGS.types });

    // Ani menjawab 3 benar, Budi 1 benar, Citra 1 salah
    const answer = async (i: number, no: number, right: boolean) => {
      const q = seq.at(no);
      const side = right ? q.heavier : q.heavier === 'left' ? 'right' : 'left';
      await new Promise((r) => setTimeout(r, 160));
      return students[i]!.c.req('student:answer', { no, side });
    };
    for (let n = 0; n < 3; n++) expect((await answer(0, n, true)).ok).toBe(true);
    await answer(1, 0, true);
    await answer(2, 0, false);

    const board = await host.waitFor<HostState>('host:state', (s) => s.players.find((p) => p.name === 'Ani')?.correct === 3);
    expect(board.status).toBe('playing');
    expect(board.players.map((p) => p.name)).toEqual(['Ani', 'Budi', 'Citra']);
    expect(board.players[0]!.score).toBeGreaterThan(board.players[1]!.score);

    // Budi putus lalu masuk lagi dengan tokennya: skor tetap
    students[1]!.c.close();
    await host.waitFor<HostState>('host:state', (s) => s.players.find((p) => p.name === 'Budi')?.online === false);
    const back = await Client.open(port, code);
    clients.push(back);
    const rejoin = await back.req<StudentState>('student:join', { code, name: '', token: students[1]!.state.token });
    expect(rejoin.ok).toBe(true);
    expect(rejoin.data).toMatchObject({ status: 'playing', me: { name: 'Budi' }, stats: { correct: 1, next: 1 } });
    await host.waitFor<HostState>('host:state', (s) => s.players.find((p) => p.name === 'Budi')?.online === true);

    // guru mengakhiri: semua siswa menerima papan hasil yang sama
    expect((await host.req('host:end')).ok).toBe(true);
    const ended = await students[0]!.c.waitFor<StudentState>('student:state', (d) => d.status === 'ended');
    expect(ended.endReason).toBe('host');
    expect(ended.board?.map((b) => b.name)).toEqual(['Ani', 'Budi', 'Citra']);
    expect(ended.rank).toBe(1);
  });

  it('melayani /healthz dan menolak pengaturan tidak sah', async () => {
    srv = await startServer({ port: 0 });
    const health = await fetch(`http://127.0.0.1:${srv.port}/healthz`);
    expect(await health.text()).toBe('ok');
    const bad = await fetch(`http://127.0.0.1:${srv.port}/api/rooms`, { method: 'POST', body: JSON.stringify({ settings: { difficulty: 'super' } }) });
    expect(bad.status).toBe(400);
  });

  it('ruangan bisa dibuat tanpa pengaturan (soal diatur di lobi)', async () => {
    srv = await startServer({ port: 0 });
    const res = await fetch(`http://127.0.0.1:${srv.port}/api/rooms`, { method: 'POST', body: JSON.stringify({}) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { code: string; hostToken: string };
    expect(body.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(body.hostToken.length).toBeGreaterThan(10);
  });
});
