/*
 * Adaptor Cloudflare: Worker + Durable Object (satu objek per kode ruangan, `idFromName(kode)`).
 * Logika ruangan sama persis dengan server Node (server/core/room.ts); di sini hanya transport.
 *
 *  - POST /api/rooms        → buat ruangan (coba kode lain bila kode sudah dipakai objek yang masih hidup)
 *  - GET  /ws?room=KODE     → WebSocket diteruskan ke Durable Object ruangan itu
 *  - GET  /api/info, /healthz
 *  - selain itu: berkas statis dist/ (Workers Static Assets, lihat wrangler.toml)
 */
import { canonicalSettings, isValidSettings } from '../../src/game/settings';
import { ERROR_TEXT, normalizeCode } from '../../src/net/protocol';
import type { CreateRoomResponse, ServerMessage } from '../../src/net/protocol';
import { roomCode } from '../core/random';
import { Room } from '../core/room';
import type { Conn } from '../core/room';

export interface Env {
  ROOMS: DurableObjectNamespace;
  ASSETS?: Fetcher;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } });

/** Ruangan menganggur lebih dari ini ditutup (sama dengan server Node). */
const IDLE_MS = 2 * 60 * 60 * 1000;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === '/healthz') return new Response('ok');
    if (url.pathname === '/api/info') return json(200, { lan: [] });

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      let body: unknown = null;
      try {
        body = await request.json();
      } catch {
        return json(400, { message: ERROR_TEXT['bad-request'] });
      }
      const settings = typeof body === 'object' && body !== null ? (body as { settings?: unknown }).settings : null;
      // tanpa pengaturan = soal belum diatur (guru mengatur di lobi); bila dikirim harus sah
      if (settings !== undefined && settings !== null && !isValidSettings(settings)) return json(400, { message: 'Pengaturan tidak sah.' });
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = roomCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch('https://room/init', { method: 'POST', body: JSON.stringify({ code, settings: settings ?? null }) });
        if (res.status === 200) return json(200, (await res.json()) as CreateRoomResponse);
        if (res.status !== 409) return json(500, { message: ERROR_TEXT.server });
      }
      return json(503, { message: 'Server sedang sibuk. Coba lagi ya.' });
    }

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Butuh WebSocket', { status: 426 });
      const code = normalizeCode(url.searchParams.get('room')) || '-';
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    }

    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Tidak ditemukan', { status: 404 });
  },
};

/** Satu ruangan. Status disimpan di memori: objek tetap hidup selama ada WebSocket yang terbuka. */
export class RoomObject {
  private room: Room | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextConn = 1;
  private readonly sockets = new Set<WebSocket>();

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/init' && request.method === 'POST') {
      if (this.room && !this.room.closed) return new Response('dipakai', { status: 409 });
      const { code, settings } = (await request.json()) as { code: string; settings: unknown };
      if (settings !== null && !isValidSettings(settings)) return new Response('pengaturan', { status: 400 });
      this.room = new Room(code, settings === null ? null : canonicalSettings(settings));
      this.startTimer();
      const out: CreateRoomResponse = { code, hostToken: this.room.hostToken };
      return Response.json(out);
    }

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    this.sockets.add(server);
    const conn: Conn = {
      id: `c${this.nextConn++}`,
      send: (msg: ServerMessage) => {
        try {
          server.send(JSON.stringify(msg));
        } catch {
          /* soket sudah tertutup */
        }
      },
      close: () => server.close(4000, 'digantikan'),
    };
    const room = this.room && !this.room.closed ? this.room : null;
    if (room) room.connect(conn);
    server.addEventListener('message', (e: MessageEvent) => {
      const raw = typeof e.data === 'string' ? e.data : '';
      if (room && !room.closed) {
        room.receive(conn, raw);
        return;
      }
      let id = 0;
      try {
        id = Number((JSON.parse(raw) as { id?: unknown }).id) || 0;
      } catch {
        /* abaikan */
      }
      conn.send({ t: 'res', id, ok: false, error: 'not-found', message: ERROR_TEXT['not-found'] });
    });
    const gone = (): void => {
      this.sockets.delete(server);
      room?.disconnect(conn);
    };
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
  }

  private startTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      const room = this.room;
      if (!room) return;
      if (!room.closed && Date.now() - room.lastActive > IDLE_MS) room.close();
      if (room.closed) {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this.room = null;
        for (const ws of this.sockets) ws.close(1000, 'ruangan ditutup');
        this.sockets.clear();
        return;
      }
      room.tick();
    }, 250);
  }
}
