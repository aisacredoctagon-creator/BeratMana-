/*
 * Adaptor Node: HTTP + WebSocket (`ws`) + berkas statis dist/. Dipakai untuk:
 *  - pengembangan lokal (npm run server, Vite mem-proxy /ws dan /api ke sini),
 *  - tes integrasi (port 0),
 *  - server internal sekolah (npm run build:local lalu npm start → satu alamat untuk halaman + realtime).
 * Logika ruangan ada di server/core (sama persis dengan adaptor Cloudflare).
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { ERROR_TEXT } from '../../src/net/protocol';
import type { CreateRoomResponse, ServerMessage } from '../../src/net/protocol';
import { RoomManager } from '../core/room-manager';
import type { RoomOptions } from '../core/room';
import type { Conn } from '../core/room';

export interface StartOptions {
  port?: number;
  host?: string;
  /** Folder berkas statis (hasil `vite build`). Tidak dilayani bila tidak ada. */
  staticDir?: string | null;
  room?: RoomOptions;
}

export interface RunningServer {
  port: number;
  manager: RoomManager;
  server: Server;
  close(): Promise<void>;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const n of list ?? []) if (n.family === 'IPv4' && !n.internal) out.push(n.address);
  }
  return out;
}

const ipOf = (req: IncomingMessage): string =>
  String(req.headers['cf-connecting-ip'] ?? String(req.headers['x-forwarded-for'] ?? '').split(',')[0] ?? '').trim() ||
  req.socket.remoteAddress ||
  'tidak-diketahui';

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage, limit = 4096): Promise<string> {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        fail(new Error('terlalu besar'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

export function startServer(opts: StartOptions = {}): Promise<RunningServer> {
  const manager = new RoomManager(opts.room);
  const staticDir = opts.staticDir === undefined ? null : opts.staticDir;
  const createdPerIp = new Map<string, number[]>();
  const failedPerIp = new Map<string, { n: number; until: number }>();

  async function handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');

    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      res.end();
      return;
    }
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
      return;
    }
    if (url.pathname === '/api/info' && req.method === 'GET') {
      json(res, 200, { lan: lanAddresses() });
      return;
    }
    if (url.pathname === '/api/rooms' && req.method === 'POST') {
      const ip = ipOf(req);
      const now = Date.now();
      const recent = (createdPerIp.get(ip) ?? []).filter((t) => now - t < 3600_000);
      if (recent.length >= 60) {
        json(res, 429, { message: 'Terlalu banyak ruangan dibuat dari alamat ini. Coba lagi nanti.' });
        return;
      }
      let body: unknown = null;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        json(res, 400, { message: ERROR_TEXT['bad-request'] });
        return;
      }
      const settings = typeof body === 'object' && body !== null ? (body as { settings?: unknown }).settings : null;
      const room = manager.create(settings);
      if (!room) {
        json(res, 400, { message: 'Pengaturan tidak sah atau server sedang penuh.' });
        return;
      }
      recent.push(now);
      createdPerIp.set(ip, recent);
      const out: CreateRoomResponse = { code: room.code, hostToken: room.hostToken };
      json(res, 200, out);
      return;
    }
    if (staticDir && (req.method === 'GET' || req.method === 'HEAD')) {
      serveStatic(staticDir, url.pathname, res);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Tidak ditemukan');
  }

  const server = createServer((req, res) => {
    handleHttp(req, res).catch((e: unknown) => {
      console.error('Kesalahan HTTP', e);
      if (!res.headersSent) json(res, 500, { message: ERROR_TEXT.server });
    });
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  let nextConn = 1;
  const alive = new WeakMap<WebSocket, boolean>();

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => onSocket(ws, url.searchParams.get('room'), ipOf(req)));
  });

  function onSocket(ws: WebSocket, code: string | null, ip: string): void {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    const conn: Conn = {
      id: `c${nextConn++}`,
      send: (msg: ServerMessage) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
      close: () => ws.close(4000, 'digantikan'),
    };
    const room = manager.get(code);
    if (!room) {
      // kode salah / ruangan sudah ditutup: semua permintaan dijawab not-found (dengan pembatas tebak-tebak kode)
      ws.on('message', (raw) => {
        const now = Date.now();
        const f = failedPerIp.get(ip);
        if (f && now < f.until) f.n++;
        else failedPerIp.set(ip, { n: 1, until: now + 60_000 });
        let id = 0;
        try {
          id = Number((JSON.parse(String(raw)) as { id?: unknown }).id) || 0;
        } catch {
          /* abaikan */
        }
        const blocked = (failedPerIp.get(ip)?.n ?? 0) > 40;
        conn.send({ t: 'res', id, ok: false, error: blocked ? 'rate' : 'not-found', message: blocked ? 'Terlalu banyak kode yang salah. Coba lagi satu menit lagi.' : ERROR_TEXT['not-found'] });
      });
      return;
    }
    room.connect(conn);
    ws.on('message', (raw) => room.receive(conn, String(raw)));
    ws.on('close', () => room.disconnect(conn));
    ws.on('error', () => ws.terminate());
  }

  // jaga koneksi: klien yang tidak menjawab ping dua kali berturut-turut diputus (lalu sambung ulang sendiri)
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, 20_000);
  const ticker = setInterval(() => manager.tick(), 250);
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of failedPerIp) if (now > v.until) failedPerIp.delete(k);
    for (const [k, v] of createdPerIp) if (!v.some((t) => now - t < 3600_000)) createdPerIp.delete(k);
  }, 60_000);
  heartbeat.unref();
  ticker.unref();
  sweeper.unref();

  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(opts.port ?? 8787, opts.host, () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : (opts.port ?? 8787);
      ok({
        port,
        manager,
        server,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(heartbeat);
            clearInterval(ticker);
            clearInterval(sweeper);
            for (const ws of wss.clients) ws.terminate();
            wss.close();
            server.close(() => done());
            server.closeAllConnections();
          }),
      });
    });
  });
}

function serveStatic(root: string, pathname: string, res: ServerResponse): void {
  const base = resolve(root);
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  let file = normalize(join(base, rel));
  if (!file.startsWith(base)) {
    res.writeHead(403);
    res.end();
    return;
  }
  // tidak ada berkasnya dan bukan aset: kembali ke index.html (mis. /?room=KODE)
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (extname(rel)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Tidak ditemukan');
      return;
    }
    file = join(base, 'index.html');
  }
  const ext = extname(file);
  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Cache-Control': rel.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(file).pipe(res);
}
