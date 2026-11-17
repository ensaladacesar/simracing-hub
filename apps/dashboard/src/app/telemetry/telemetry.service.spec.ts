import { TestBed } from '@angular/core/testing';
import type { ServerMessage, TelemetryFrame } from '@simracing/telemetry-core';
import {
  FRAME_SCHEDULER,
  SESSION_CHECK,
  TELEMETRY_WS_URL,
  TelemetryService,
  WEBSOCKET_FACTORY,
} from './telemetry.service';

class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  constructor(readonly url: string) {}

  open() {
    this.onopen?.();
  }
  receive(message: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  drop() {
    this.onclose?.();
  }
  close() {
    this.closed = true;
  }
}

const frame = (game: TelemetryFrame['game'], rpm: number): TelemetryFrame => ({
  game,
  receivedAt: 0,
  isRaceOn: true,
  rpm,
});

describe('TelemetryService', () => {
  let sockets: FakeSocket[];
  let service: TelemetryService;
  let sessionValid: boolean;
  let sessionChecks: number;

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    sessionValid = true;
    sessionChecks = 0;
    TestBed.configureTestingModule({
      providers: [
        TelemetryService,
        {
          provide: SESSION_CHECK,
          useValue: async () => {
            sessionChecks++;
            return sessionValid;
          },
        },
        { provide: TELEMETRY_WS_URL, useValue: 'ws://test/ws' },
        {
          provide: WEBSOCKET_FACTORY,
          useValue: (url: string) => {
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket as unknown as WebSocket;
          },
        },
        // Flush synchronously instead of on the next animation frame.
        { provide: FRAME_SCHEDULER, useValue: (cb: () => void) => cb() },
      ],
    });
    service = TestBed.inject(TelemetryService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('connects and tracks the connection state', () => {
    expect(sockets).toHaveLength(1);
    expect(sockets[0].url).toBe('ws://test/ws');
    expect(service.connection()).toBe('connecting');
    sockets[0].open();
    expect(service.connection()).toBe('open');
  });

  it('stores sources from hello and exposes them as games', () => {
    sockets[0].open();
    sockets[0].receive({
      type: 'hello',
      sources: [{ game: 'forza-horizon', port: 5602 }],
      maxHz: 60,
    });
    expect(service.sources()).toEqual([{ game: 'forza-horizon', port: 5602 }]);
    expect(service.games()).toEqual(['forza-horizon']);
  });

  it('follows the latest game automatically, or the selected one', () => {
    sockets[0].open();
    sockets[0].receive({ type: 'frame', frame: frame('forza-horizon', 5000) });
    expect(service.activeGame()).toBe('forza-horizon');
    expect(service.frame()?.rpm).toBe(5000);
    expect(service.stale()).toBe(false);

    sockets[0].receive({
      type: 'frame',
      frame: frame('forza-motorsport', 7000),
    });
    expect(service.frame()?.rpm).toBe(7000);

    service.selectedGame.set('forza-horizon');
    expect(service.frame()?.rpm).toBe(5000);
    expect(service.games()).toEqual(['forza-horizon', 'forza-motorsport']);
  });

  it('ignores frames sent outside of driving (menus, pause)', () => {
    sockets[0].open();
    sockets[0].receive({ type: 'frame', frame: frame('forza-horizon', 5000) });
    sockets[0].receive({
      type: 'frame',
      frame: { ...frame('forza-horizon', 0), isRaceOn: false },
    });
    expect(service.frame()?.rpm).toBe(5000);
    vi.advanceTimersByTime(3000);
    expect(service.stale()).toBe(true);
  });

  it('reconnects immediately when the page becomes visible again', () => {
    sockets[0].open();
    sockets[0].drop();
    // A backoff timer is pending; becoming visible skips it.
    document.dispatchEvent(new Event('visibilitychange'));
    // jsdom reports visible, so the service reconnects without waiting.
    expect(sockets).toHaveLength(2);
    sockets[1].open();
    expect(service.connection()).toBe('open');
  });

  it('checks the session when the handshake is refused, and stops if it is gone', async () => {
    // Never opened: e.g. 401 on the upgrade.
    sockets[0].drop();
    await Promise.resolve();
    expect(sessionChecks).toBe(1);
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);

    sessionValid = false;
    sockets[1].drop();
    await Promise.resolve();
    vi.advanceTimersByTime(10_000);
    expect(sockets).toHaveLength(2);
  });

  it('ignores malformed messages', () => {
    sockets[0].open();
    sockets[0].onmessage?.({ data: 'not json' });
    sockets[0].onmessage?.({ data: new ArrayBuffer(4) });
    expect(service.frame()).toBeUndefined();
  });

  it('reconnects with backoff after the socket closes', async () => {
    sockets[0].open();
    sockets[0].drop();
    expect(service.connection()).toBe('reconnecting');

    vi.advanceTimersByTime(499);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);

    // Second failure in a row (handshake refused) waits longer.
    sockets[1].drop();
    await vi.advanceTimersByTimeAsync(999);
    expect(sockets).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets).toHaveLength(3);

    sockets[2].open();
    expect(service.connection()).toBe('open');
  });

  it('reports frame rate and goes stale when frames stop', () => {
    sockets[0].open();
    for (let i = 0; i < 30; i++) {
      sockets[0].receive({ type: 'frame', frame: frame('forza-horizon', i) });
    }
    vi.advanceTimersByTime(1000);
    expect(service.frameRate()).toBe(30);
    expect(service.stale()).toBe(false);

    vi.advanceTimersByTime(2000);
    expect(service.frameRate()).toBe(0);
    expect(service.stale()).toBe(true);
  });

  it('closes the socket and stops reconnecting when destroyed', () => {
    sockets[0].open();
    TestBed.resetTestingModule();
    expect(sockets[0].closed).toBe(true);
    sockets[0].drop();
    vi.advanceTimersByTime(10_000);
    expect(sockets).toHaveLength(1);
  });
});

describe('FRAME_SCHEDULER', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('falls back to a timer when the page does not paint (hidden tab)', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', () => 1); // never fires
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const schedule = TestBed.inject(FRAME_SCHEDULER);
    const cb = vi.fn();
    schedule(cb);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('runs once, on the animation frame, when the page paints', () => {
    vi.useFakeTimers();
    let paint: () => void = () => undefined;
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => {
      paint = fn;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const cb = vi.fn();
    TestBed.inject(FRAME_SCHEDULER)(cb);
    paint();
    vi.advanceTimersByTime(200);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
