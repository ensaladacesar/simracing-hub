import {
  DOCUMENT,
  DestroyRef,
  Injectable,
  InjectionToken,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import {
  WS_PATH,
  isGameId,
  type GameId,
  type GameSource,
  type ServerMessage,
  type TelemetryFrame,
} from '@simracing/telemetry-core';

export type ConnectionState = 'connecting' | 'open' | 'reconnecting';

/** Same host as the page; the dev server and nginx proxy /ws to ingest. */
export const TELEMETRY_WS_URL = new InjectionToken<string>('TELEMETRY_WS_URL', {
  providedIn: 'root',
  factory: () => {
    const { protocol, host } = inject(DOCUMENT).location;
    return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}${WS_PATH}`;
  },
});

export const WEBSOCKET_FACTORY = new InjectionToken<(url: string) => WebSocket>(
  'WEBSOCKET_FACTORY',
  { providedIn: 'root', factory: () => (url) => new WebSocket(url) },
);

/** If the page doesn't paint within this time (hidden tab), apply frames anyway. */
const FRAME_FALLBACK_MS = 100;

/**
 * Batches frame updates to one per display refresh. Browsers pause
 * requestAnimationFrame in hidden or covered tabs, so a timer applies the
 * update if no frame is painted soon; whichever fires first wins.
 */
export const FRAME_SCHEDULER = new InjectionToken<(cb: () => void) => void>(
  'FRAME_SCHEDULER',
  {
    providedIn: 'root',
    factory: () => (cb) => {
      let done = false;
      const run = () => {
        if (done) return;
        done = true;
        cancelAnimationFrame(raf);
        clearTimeout(timer);
        cb();
      };
      const raf = requestAnimationFrame(run);
      const timer = setTimeout(run, FRAME_FALLBACK_MS);
    },
  },
);

/**
 * Asked when the socket fails to connect: true to keep retrying, false when
 * the session is gone (then the user is sent to the login page).
 */
export const SESSION_CHECK = new InjectionToken<() => Promise<boolean>>(
  'SESSION_CHECK',
  {
    providedIn: 'root',
    factory: () => {
      const auth = inject(AuthService);
      const router = inject(Router);
      return async () => {
        // A network error is not a logout: keep retrying.
        const ok = await auth.check().catch(() => true);
        if (!ok) void router.navigate(['/login']);
        return ok;
      };
    },
  },
);

const RECONNECT_MIN_MS = 500;
const RECONNECT_MAX_MS = 5000;
/** No frame for this long means the game stopped sending (menus, pause). */
const STALE_AFTER_MS = 2000;

/**
 * Live telemetry over the WebSocket. Provided by the live dashboard (not the
 * root), so the socket closes when leaving the page or logging out.
 */
@Injectable()
export class TelemetryService {
  private readonly url = inject(TELEMETRY_WS_URL);
  private readonly createSocket = inject(WEBSOCKET_FACTORY);
  private readonly schedule = inject(FRAME_SCHEDULER);
  private readonly document = inject(DOCUMENT);
  private readonly checkSession = inject(SESSION_CHECK);

  private readonly framesByGame = signal<
    Partial<Record<GameId, TelemetryFrame>>
  >({});
  private readonly lastGame = signal<GameId | null>(null);
  private readonly _connection = signal<ConnectionState>('connecting');
  private readonly _sources = signal<GameSource[]>([]);
  private readonly _frameRate = signal(0);
  private readonly _stale = signal(true);

  /** User's choice; null follows whichever game sent data last. */
  readonly selectedGame = signal<GameId | null>(null);

  readonly connection = this._connection.asReadonly();
  readonly sources = this._sources.asReadonly();
  /** Frames per second received for the active game. */
  readonly frameRate = this._frameRate.asReadonly();
  /** True when connected but no frames arrived recently. */
  readonly stale = this._stale.asReadonly();

  readonly activeGame = computed(() => this.selectedGame() ?? this.lastGame());
  readonly frame = computed(() => {
    const game = this.activeGame();
    return game ? this.framesByGame()[game] : undefined;
  });
  /** Games offered in the selector: configured sources plus any seen. */
  readonly games = computed(() => {
    const games = new Set<GameId>(this._sources().map((s) => s.game));
    for (const game of Object.keys(this.framesByGame())) {
      if (isGameId(game)) games.add(game);
    }
    return [...games];
  });

  private socket?: WebSocket;
  private reconnectAttempt = 0;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private pending: Partial<Record<GameId, TelemetryFrame>> | null = null;
  private latestPendingGame: GameId | null = null;
  private framesThisSecond = 0;
  private lastFrameAt = 0;
  private destroyed = false;

  constructor() {
    const monitor = setInterval(() => this.tickMonitor(), 1000);
    // Browsers throttle timers (and may drop sockets) in background tabs:
    // when the page comes back, reconnect now instead of waiting the backoff.
    const onVisible = () => {
      if (this.document.visibilityState !== 'visible') return;
      if (this._connection() === 'reconnecting') {
        clearTimeout(this.reconnectTimer);
        this.reconnectAttempt = 0;
        this.connect();
      }
    };
    this.document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearInterval(monitor);
      clearTimeout(this.reconnectTimer);
      this.document.removeEventListener('visibilitychange', onVisible);
      this.socket?.close();
    });
    this.connect();
  }

  private connect(): void {
    if (this.destroyed) return;
    const socket = this.createSocket(this.url);
    this.socket = socket;

    let opened = false;
    socket.onopen = () => {
      opened = true;
      this.reconnectAttempt = 0;
      this._connection.set('open');
    };
    socket.onmessage = (event) => this.handleMessage(event.data);
    socket.onclose = () => {
      if (this.socket !== socket || this.destroyed) return;
      this._connection.set('reconnecting');
      const retry = () => {
        if (this.destroyed) return;
        const delay = Math.min(
          RECONNECT_MAX_MS,
          RECONNECT_MIN_MS * 2 ** this.reconnectAttempt++,
        );
        this.reconnectTimer = setTimeout(() => this.connect(), delay);
      };
      // A refused handshake may mean the session expired (401).
      if (opened) retry();
      else void this.checkSession().then((ok) => ok && retry());
    };
    // Errors are followed by close, which handles the retry.
    socket.onerror = () => undefined;
  }

  private handleMessage(data: unknown): void {
    if (typeof data !== 'string') return;
    let message: ServerMessage;
    try {
      message = JSON.parse(data) as ServerMessage;
    } catch {
      return;
    }
    switch (message.type) {
      case 'hello':
        this._sources.set(message.sources);
        break;
      case 'frame':
        this.queueFrame(message.frame);
        break;
    }
  }

  private queueFrame(frame: TelemetryFrame): void {
    // Games keep sending (e.g. zeroed Forza packets) in menus and pauses.
    // Keep showing the last driving frame; the page goes stale after 2 s.
    if (!frame.isRaceOn || frame.paused) return;
    this.lastFrameAt = Date.now();
    if (frame.game === this.activeGame() || this.activeGame() === null) {
      this.framesThisSecond++;
    }
    const first = this.pending === null;
    this.pending = { ...this.pending, [frame.game]: frame };
    this.latestPendingGame = frame.game;
    if (first) this.schedule(() => this.flush());
  }

  private flush(): void {
    const pending = this.pending;
    this.pending = null;
    if (!pending) return;
    this.framesByGame.update((frames) => ({ ...frames, ...pending }));
    this.lastGame.set(this.latestPendingGame);
    this._stale.set(false);
  }

  private tickMonitor(): void {
    this._frameRate.set(this.framesThisSecond);
    this.framesThisSecond = 0;
    this._stale.set(Date.now() - this.lastFrameAt > STALE_AFTER_MS);
  }
}
