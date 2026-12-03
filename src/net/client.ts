/**
 * Klien jaringan ruangan: WebSocket + balasan per permintaan + sambung ulang otomatis.
 * Meniru kebiasaan klien Socket.IO di Pacuan-Kuda (reconnectionDelay 500 ms s.d. 4 dtk, sinkron ulang saat tab
 * kembali terlihat / jaringan kembali), tetapi memakai WebSocket polos supaya server bisa berjalan di Cloudflare
 * Workers maupun Node.
 */
import { ERROR_TEXT } from './protocol';
import type { CreateRoomResponse, ErrorCode, EventName, Events, Op, Requests, ServerMessage } from './protocol';
import type { RoomSettings } from '../game/settings';

export type Result<T> = { ok: true; data: T } | { ok: false; error: ErrorCode | 'network'; message: string };

const NETWORK_TEXT = 'Koneksi ke server terputus. Mencoba menyambung lagi…';
const REQUEST_TIMEOUT_MS = 10_000;
const RETRY_MIN_MS = 500;
const RETRY_MAX_MS = 4000;

/**
 * Alamat server ruangan. Bawaan = alamat halaman ini (Cloudflare / server internal / Vite dev dengan proxy).
 * Bila halaman di-host terpisah (mis. GitHub Pages), isi VITE_SERVER_URL saat build.
 */
export function serverBase(): string {
  const env = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();
  return (env || location.origin).replace(/\/+$/, '');
}

/** POST /api/rooms: membuat ruangan baru (tanpa pengaturan = soal belum diatur), mengembalikan kode + token guru. */
export async function createRoom(settings?: RoomSettings): Promise<Result<CreateRoomResponse>> {
  try {
    const res = await fetch(`${serverBase()}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings ? { settings } : {}),
    });
    const body = (await res.json().catch(() => ({}))) as Partial<CreateRoomResponse> & { message?: string };
    if (res.ok && body.code && body.hostToken) return { ok: true, data: { code: body.code, hostToken: body.hostToken } };
    return { ok: false, error: 'server', message: body.message ?? ERROR_TEXT.server };
  } catch {
    return { ok: false, error: 'network', message: 'Server ruangan tidak bisa dihubungi. Cek koneksi internet lalu coba lagi.' };
  }
}

/** Alamat IP WiFi server (hanya bermakna saat server berjalan di komputer ini). */
export async function lanAddresses(): Promise<string[]> {
  try {
    const res = await fetch(`${serverBase()}/api/info`);
    const body = (await res.json()) as { lan?: unknown };
    return Array.isArray(body.lan) ? body.lan.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

type Handlers = {
  [E in EventName]?: (data: Events[E]) => void;
};

export interface RoomSocketOptions {
  code: string;
  /** Dipanggil setiap koneksi (ulang) terbuka: tempat mengirim host:restore / student:join. */
  onOpen: () => void;
  /** Perubahan status koneksi (untuk penanda "menyambung lagi…"). */
  onConnection?: (connected: boolean) => void;
  events: Handlers;
}

interface Pending {
  resolve: (r: Result<unknown>) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class RoomSocket {
  private ws: WebSocket | null = null;
  private seq = 1;
  private readonly pending = new Map<number, Pending>();
  private retry = RETRY_MIN_MS;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private readonly wake = (): void => {
    if (!document.hidden) this.reconnectNow();
  };

  constructor(private readonly opts: RoomSocketOptions) {
    this.open();
    document.addEventListener('visibilitychange', this.wake);
    window.addEventListener('online', this.wake);
    window.addEventListener('pageshow', this.wake);
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /** Mengirim permintaan dan menunggu balasan. Tidak pernah melempar: kegagalan jaringan menjadi `network`. */
  request<O extends Op>(op: O, data: Requests[O]['req']): Promise<Result<Requests[O]['res']>> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return Promise.resolve({ ok: false, error: 'network', message: NETWORK_TEXT });
    }
    const id = this.seq++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: 'network', message: NETWORK_TEXT });
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve: resolve as (r: Result<unknown>) => void, timer });
      ws.send(JSON.stringify({ id, op, data }));
    });
  }

  /** Menutup koneksi untuk selamanya (keluar dari ruangan). */
  close(): void {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    document.removeEventListener('visibilitychange', this.wake);
    window.removeEventListener('online', this.wake);
    window.removeEventListener('pageshow', this.wake);
    this.failPending();
    this.ws?.close();
    this.ws = null;
  }

  private open(): void {
    if (this.closed) return;
    const url = `${serverBase().replace(/^http/, 'ws')}/ws?room=${encodeURIComponent(this.opts.code)}`;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.retry = RETRY_MIN_MS;
      this.opts.onConnection?.(true);
      this.opts.onOpen();
    });
    ws.addEventListener('message', (e: MessageEvent) => {
      if (this.ws !== ws) return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(e.data)) as ServerMessage;
      } catch {
        return;
      }
      if (msg.t === 'res') {
        const p = this.pending.get(msg.id);
        if (!p) return;
        clearTimeout(p.timer);
        this.pending.delete(msg.id);
        p.resolve(msg.ok ? { ok: true, data: msg.data } : { ok: false, error: msg.error, message: msg.message });
      } else {
        const handler = this.opts.events[msg.ev] as ((d: unknown) => void) | undefined;
        handler?.(msg.data);
      }
    });
    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.failPending();
      this.opts.onConnection?.(false);
      this.scheduleRetry();
    });
  }

  private failPending(): void {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.resolve({ ok: false, error: 'network', message: NETWORK_TEXT });
    }
    this.pending.clear();
  }

  private scheduleRetry(): void {
    if (this.closed || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.open();
    }, this.retry);
    this.retry = Math.min(RETRY_MAX_MS, this.retry * 2);
  }

  private reconnectNow(): void {
    if (this.closed || this.ws) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.retry = RETRY_MIN_MS;
    this.open();
  }
}
