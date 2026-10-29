import { createSocket } from 'node:dgram';
import { FORZA_HORIZON, encodePacket, parseForza } from '@simracing/parsers';
import { WS_PATH, type ServerMessage } from '@simracing/telemetry-core';
import WebSocket from 'ws';
import { startIngest, type IngestApp } from './app';
import { silentLogger } from './logger';

/** UDP in -> frame out over WebSocket, on ephemeral ports. */
describe('ingest (integration)', () => {
  let app: IngestApp;

  beforeEach(async () => {
    app = await startIngest(
      {
        host: '127.0.0.1',
        httpPort: 0,
        wsMaxHz: 1000,
        sampleHz: 20,
        sessionTimeoutMs: 30_000,
        sources: [{ game: 'forza-horizon', port: 0, parser: parseForza }],
      },
      silentLogger,
      { store: null },
    );
  });

  afterEach(() => app.close());

  const udpPort = () => app.listeners[0].port;

  async function sendUdp(payload: Uint8Array): Promise<void> {
    const socket = createSocket('udp4');
    await new Promise<void>((resolve, reject) =>
      socket.send(payload, udpPort(), '127.0.0.1', (err) =>
        err ? reject(err) : resolve(),
      ),
    );
    socket.close();
  }

  async function connect(): Promise<{
    ws: WebSocket;
    next: () => Promise<ServerMessage>;
  }> {
    const ws = new WebSocket(`ws://127.0.0.1:${app.httpPort}${WS_PATH}`);
    const queue: ServerMessage[] = [];
    const waiters: ((m: ServerMessage) => void)[] = [];
    ws.on('message', (data) => {
      const message = JSON.parse(String(data)) as ServerMessage;
      const waiter = waiters.shift();
      if (waiter) waiter(message);
      else queue.push(message);
    });
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    const next = () => {
      const queued = queue.shift();
      return queued
        ? Promise.resolve(queued)
        : new Promise<ServerMessage>((resolve) => waiters.push(resolve));
    };
    return { ws, next };
  }

  it('greets clients with the configured sources', async () => {
    const { ws, next } = await connect();
    expect(await next()).toEqual({
      type: 'hello',
      sources: [{ game: 'forza-horizon', port: udpPort() }],
      maxHz: 1000,
    });
    ws.close();
  });

  it('forwards a parsed UDP packet as a frame', async () => {
    const { ws, next } = await connect();
    await next(); // hello

    await sendUdp(
      encodePacket(FORZA_HORIZON, {
        IsRaceOn: 1,
        CurrentEngineRpm: 7000,
        Speed: 50,
        Gear: 3,
      }),
    );

    // The first racing frame opens a session, announced before the frame.
    expect(await next()).toMatchObject({
      type: 'event',
      event: { type: 'SessionStarted', game: 'forza-horizon' },
    });
    const message = await next();
    expect(message.type).toBe('frame');
    if (message.type !== 'frame') return;
    expect(message.frame).toMatchObject({
      game: 'forza-horizon',
      isRaceOn: true,
      rpm: 7000,
      speedMps: 50,
      gear: 3,
      sessionId: expect.any(String),
    });
    ws.close();
  });

  it('counts dropped packets and reports them on /health', async () => {
    await sendUdp(new Uint8Array(10));
    await sendUdp(encodePacket(FORZA_HORIZON, { IsRaceOn: 1 }));
    await vi.waitFor(() => expect(app.listeners[0].stats.received).toBe(2));

    const res = await fetch(`http://127.0.0.1:${app.httpPort}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: 'ok',
      sources: [
        {
          game: 'forza-horizon',
          received: 2,
          parsed: 1,
          dropped: { 'unexpected-length': 1 },
        },
      ],
      ws: { clients: 0 },
    });
  });

  it('returns 404 for unknown routes', async () => {
    const res = await fetch(`http://127.0.0.1:${app.httpPort}/nope`);
    expect(res.status).toBe(404);
  });
});
