/**
 * Alur guru: beranda → "Buat Ruangan" (POST /api/rooms tanpa pengaturan) → lobi (soal diatur lewat pop-up Atur Permainan,
 * 'host:settings') → bermain → hasil → Main Lagi (pengaturan tetap) / Tutup.
 * Token guru disimpan (localStorage) sehingga refresh / tab tertutup bisa kembali ke ruangan yang sama
 * (host:restore, pola Pacuan-Kuda). Semua keadaan ruangan datang dari server ('host:state').
 */
import { ROOM } from '../config/difficulty';
import { createRoom, lanAddresses, RoomSocket } from '../net/client';
import type { HostState } from '../net/protocol';
import { hostSession } from '../net/session-store';
import type { HostSession } from '../net/session-store';
import { loadSettings, saveSettings } from '../services/storage';
import type { CountdownOverlay } from './components/countdown-overlay';
import { toast } from './components/toast';
import type { HomeScreen, LiveScreen, LobbyScreen, ResultScreen } from './screens/host-screens';
import { currentScreen, showScreen } from './screens/router';
import { musicCue, uiSound } from './ui-sound';

export interface HostScreens {
  home: HomeScreen;
  lobby: LobbyScreen;
  live: LiveScreen;
  result: ResultScreen;
  /** Overlay hitung mundur layar penuh (G4a); angka dari jam server yang sama dengan papan skor. */
  countdown: CountdownOverlay;
}

/** Link gabung untuk siswa: halaman ini + ?room=KODE (mengisi kode otomatis). */
export function joinUrl(origin: string, code: string): string {
  return `${origin}${import.meta.env.BASE_URL}?room=${code}`;
}

const isLocalHost = (host: string): boolean => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

export class HostController {
  private socket: RoomSocket | null = null;
  private session: HostSession | null = null;
  private state: HostState | null = null;
  private linkFor = '';
  private link = '';
  /** Sinkron jam: sisa waktu dari server + kapan diterima (jam lokal monotonic). */
  private remaining = { ms: 0, at: 0 };
  private wasDisconnected = false;
  private creating = false;
  /** Siswa di state sebelumnya (bunyi masuk/keluar); null = belum ada pembanding (tanpa bunyi). */
  private knownIds: Set<number> | null = null;
  private lastTickSecond = Infinity;
  /** Isyarat 'ending' (musik game keluar ±1 dtk sebelum waktu habis) sudah dikirim untuk ronde ini. */
  private endingCued = false;

  constructor(private readonly s: HostScreens) {
    s.home.createBtn.addEventListener('click', () => void this.open());
    // "Ikut Ruangan": alur gabung siswa yang sudah ada (?join = form kode + nama kosong)
    s.home.joinBtn.addEventListener('click', () => location.assign(`${import.meta.env.BASE_URL}?join`));
    // Atur / pensil: pop-up berisi pengaturan ruangan, atau pengaturan terakhir guru bila belum diatur
    const openSettings = (): void => s.lobby.openSettings(this.state?.settings ?? loadSettings());
    s.lobby.settingsBtn.addEventListener('click', openSettings);
    s.lobby.editSettingsBtn.addEventListener('click', openSettings);
    s.lobby.saveSettingsBtn.addEventListener('click', () => void this.saveSettings());
    s.lobby.startBtn.addEventListener('click', () => void this.command('host:start'));
    s.lobby.closeBtn.addEventListener('click', () => void this.closeRoom());
    s.live.endBtn.addEventListener('click', () => void this.command('host:end'));
    s.result.againBtn.addEventListener('click', () => void this.command('host:again'));
    s.result.closeBtn.addEventListener('click', () => void this.closeRoom());
    window.setInterval(() => this.frame(), 250);
  }

  /** Halaman dibuka tanpa ?room: kembali ke ruangan guru yang masih aktif, atau beranda. */
  init(): void {
    const saved = hostSession.load();
    if (saved) this.connect(saved);
    else this.toHome();
  }

  private toHome(): void {
    this.s.countdown.hide();
    showScreen('home');
    this.s.home.createBtn.focus({ preventScroll: true });
  }

  /** "Buat Ruangan": ruangan dibuat tanpa pengaturan; tombol nonaktif + memuat selama proses (tidak ada ruangan ganda). */
  private async open(): Promise<void> {
    if (this.creating) return;
    this.creating = true;
    this.s.home.setCreating(true);
    const res = await createRoom();
    this.creating = false;
    this.s.home.setCreating(false);
    if (!res.ok) {
      toast(res.message, 4000);
      this.s.home.createBtn.focus({ preventScroll: true });
      return;
    }
    const session = { code: res.data.code, hostToken: res.data.hostToken };
    hostSession.save(session);
    this.connect(session);
  }

  private connect(session: HostSession): void {
    this.socket?.close();
    this.session = session;
    this.state = null;
    this.knownIds = null;
    this.socket = new RoomSocket({
      code: session.code,
      onOpen: () => void this.restore(),
      onConnection: (up) => {
        if (!up && this.state) {
          this.wasDisconnected = true;
          toast('Koneksi terputus. Menyambung lagi…', 3000);
        }
      },
      events: {
        'host:state': (st) => this.apply(st),
        'host:replaced': () => {
          this.socket?.close();
          this.socket = null;
          toast('Ruangan ini dibuka di tab lain.', 5000);
          this.toHome();
        },
      },
    });
  }

  private async restore(): Promise<void> {
    const session = this.session;
    const socket = this.socket;
    if (!session || !socket) return;
    const res = await socket.request('host:restore', session);
    if (res.ok) {
      if (this.wasDisconnected) toast('Tersambung lagi');
      this.wasDisconnected = false;
      this.apply(res.data);
      return;
    }
    if (res.error === 'network') return; // sambung ulang otomatis mencoba lagi
    // ruangan sudah tidak ada (server restart / kedaluwarsa / ditutup)
    this.forget();
    toast('Ruangan sebelumnya sudah ditutup.', 4000);
    this.toHome();
  }

  private forget(): void {
    this.socket?.close();
    this.socket = null;
    this.session = null;
    this.state = null;
    this.knownIds = null;
    hostSession.save(null);
  }

  private async command(op: 'host:start' | 'host:end' | 'host:again'): Promise<void> {
    const res = await this.socket?.request(op, {});
    if (res && !res.ok) {
      uiSound('denied');
      toast(res.message, 3500);
    }
  }

  /** Simpan di pop-up Atur Permainan: kirim ke server (acuan), lalu ingat sebagai pengaturan terakhir guru. */
  private async saveSettings(): Promise<void> {
    const btn = this.s.lobby.saveSettingsBtn;
    if (!this.socket || btn.disabled) return;
    const settings = this.s.lobby.settingsValue();
    btn.disabled = true;
    const res = await this.socket.request('host:settings', settings);
    btn.disabled = false;
    if (!res.ok) {
      uiSound('denied');
      toast(res.message, 3500);
      return;
    }
    saveSettings(res.data);
    this.s.lobby.closeSettings();
  }

  private async closeRoom(): Promise<void> {
    await this.socket?.request('host:close', {});
    this.forget();
    this.toHome();
  }

  /** Bunyi siswa masuk/keluar (throttle di AudioManager: rentetan = beberapa bunyi pelan saja). */
  private soundRoster(st: HostState): void {
    const ids = new Set(st.players.map((p) => p.id));
    const before = this.knownIds;
    this.knownIds = ids;
    if (!before) return;
    if ([...ids].some((id) => !before.has(id))) uiSound('join');
    else if ([...before].some((id) => !ids.has(id))) uiSound('leave');
  }

  private apply(st: HostState): void {
    this.soundRoster(st);
    // hasil: fanfare podium sinkron dengan animasi blok naik (hanya saat layar hasil baru tampil)
    if (st.status === 'ended' && currentScreen() !== 'result' && st.players.length > 0) uiSound('podium');
    this.state = st;
    this.remaining = { ms: st.remainingMs, at: performance.now() };
    if (this.linkFor !== st.code) void this.prepareLink(st.code);
    const { lobby, live, result } = this.s;
    if (st.status !== 'countdown') {
      // bermain: "Mulai!" lalu memudar (hanya bila hitung mundur sempat tampil); lobi/hasil: langsung hilang
      if (st.status === 'playing') this.s.countdown.finish();
      else this.s.countdown.hide();
    }
    if (st.status === 'lobby') {
      lobby.render(st);
      this.go('lobby');
    } else if (st.status === 'countdown' || st.status === 'playing') {
      live.render(st);
      this.go('live'); // fokus dulu, baru overlay (overlay menyimpan fokus ini dan mengembalikannya setelah selesai)
      this.frame();
    } else {
      result.render(st);
      this.go('result');
    }
  }

  private go(id: 'lobby' | 'live' | 'result'): void {
    if (currentScreen() === id) return;
    showScreen(id);
    // lobi: Mulai bila soal sudah diatur, selain itu tombol Atur (Mulai masih nonaktif)
    const lobbyFocus = this.state?.settings ? this.s.lobby.startBtn : this.s.lobby.settingsBtn;
    const focus = { lobby: lobbyFocus, live: this.s.live.endBtn, result: this.s.result.againBtn }[id];
    focus.focus({ preventScroll: true });
  }

  /** Kode, QR, dan link. Saat dibuka dari localhost, link memakai IP WiFi supaya HP siswa bisa membukanya. */
  private async prepareLink(code: string): Promise<void> {
    this.linkFor = code;
    let origin = location.origin;
    if (isLocalHost(location.hostname)) {
      const lan = (await lanAddresses())[0];
      if (lan) origin = `${location.protocol}//${lan}${location.port ? `:${location.port}` : ''}`;
    }
    if (this.linkFor !== code) return;
    this.link = joinUrl(origin, code);
    this.s.lobby.setRoom(code, this.link);
  }

  private frame(): void {
    const st = this.state;
    if (!st || (st.status !== 'countdown' && st.status !== 'playing')) return;
    const ms = Math.max(0, this.remaining.ms - (performance.now() - this.remaining.at));
    this.s.live.setRemaining(ms, st.status === 'countdown');
    if (st.status === 'countdown') this.s.countdown.show(ms / 1000);
    // detik-detik terakhir: tick halus (bunyi 'tick' yang sama dengan HP siswa)
    const sec = Math.ceil(ms / 1000);
    if (st.status === 'playing' && sec > 0 && sec <= ROOM.hostTickFromSeconds && sec < this.lastTickSecond) uiSound('tick');
    this.lastTickSecond = st.status === 'playing' ? sec : Infinity;
    if (st.status !== 'playing') this.endingCued = false;
    else if (ms > 0 && ms <= ROOM.musicEndingSeconds * 1000 && !this.endingCued) {
      this.endingCued = true;
      musicCue('ending');
    }
  }
}
