import { createSocket } from 'node:dgram';
import { FORZA_HORIZON, encodePacket, parseForza } from '@simracing/parsers';
import { startIngest, type IngestApp } from './app';
import type { IngestConfig } from './config';
import { silentLogger } from './logger';
import { MemoryStore } from './testing/memory-store';

const config: IngestConfig = {
  host: '127.0.0.1',
  httpPort: 0,
  wsMaxHz: 60,
  sampleHz: 20,
  sessionTimeoutMs: 30_000,
  sources: [{ game: 'forza-horizon', port: 0, parser: parseForza }],
};

/** UDP in -> sessions, laps and samples stored -> REST out. */
describe('persistence and REST API', () => {
  let app: IngestApp;
  let store: MemoryStore;
  let cookie = '';
  const base = () => `http://127.0.0.1:${app.httpPort}/api`;
  const get = async (path: string) => {
    const res = await fetch(`${base()}${path}`, { headers: { cookie } });
    return { status: res.status, body: await res.json() };
  };
  const put = async (path: string, body: unknown) => {
    const res = await fetch(`${base()}${path}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    });
    return { status: res.status };
  };
  const post = async (path: string, body: unknown) => {
    const res = await fetch(`${base()}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };

  /** Creates the first account and keeps its session cookie. */
  async function signIn(): Promise<void> {
    const res = await fetch(`${base()}/auth/setup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@example.com',
        password: 'correct horse battery',
        displayName: 'Admin',
      }),
    });
    expect(res.status).toBe(201);
    cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  }

  async function sendUdp(packets: Uint8Array[]): Promise<void> {
    const socket = createSocket('udp4');
    for (const packet of packets) {
      await new Promise<void>((resolve, reject) =>
        socket.send(packet, app.listeners[0].port, '127.0.0.1', (err) =>
          err ? reject(err) : resolve(),
        ),
      );
    }
    socket.close();
  }

  beforeEach(async () => {
    store = new MemoryStore();
    app = await startIngest(config, silentLogger, { store });
    await signIn();
  });

  afterEach(() => app.close());

  it('stores a session with its lap and serves it over REST', async () => {
    const packet = (lapNumber: number, currentLapS: number, distance: number) =>
      encodePacket(FORZA_HORIZON, {
        IsRaceOn: 1,
        CarOrdinal: 42,
        LapNumber: lapNumber,
        CurrentLap: currentLapS,
        LastLap: lapNumber > 0 ? 61.5 : 0,
        CurrentRaceTime: 61.5 * lapNumber + currentLapS,
        DistanceTraveled: distance,
        Speed: 40,
      });
    await sendUdp([packet(0, 0, 0), packet(0, 30, 1200), packet(1, 0.1, 2480)]);
    await vi.waitFor(() =>
      expect(store.events.map((e) => e.type)).toEqual([
        'SessionStarted',
        'LapCompleted',
      ]),
    );

    const sessions = await get('/sessions');
    expect(sessions.status).toBe(200);
    expect(sessions.body).toHaveLength(1);
    const id = sessions.body[0].id;

    const detail = await get(`/sessions/${id}`);
    expect(detail.body).toMatchObject({
      id,
      game: 'forza-horizon',
      lapCount: 1,
      bestLapS: 61.5,
      laps: [{ lapNumber: 1, lapTimeS: 61.5 }],
    });

    // Samples are written by the periodic flush.
    await vi.waitFor(
      async () => {
        const lap = await get(`/sessions/${id}/laps/1/samples`);
        expect(lap.body.length).toBeGreaterThan(0);
      },
      { timeout: 3000 },
    );

    // A lap compared against itself has no delta anywhere.
    const compare = await get(`/sessions/${id}/laps/1/compare?ref=1`);
    expect(compare.status).toBe(200);
    expect(compare.body.deltaTotalS).toBe(0);
    expect(Array.isArray(compare.body.corners)).toBe(true);

    expect((await get(`/sessions/${id}/laps/1/compare?ref=99`)).status).toBe(
      404,
    );
    expect(
      (await get(`/sessions/${id}/laps/1/compare?ref=${id}:99`)).status,
    ).toBe(404);

    // No ANTHROPIC_API_KEY in this test's config: debrief is disabled, no
    // Claude API call is ever attempted.
    const debrief = await post(`/sessions/${id}/debrief`, {
      lapNumber: 1,
      ref: '1',
    });
    expect(debrief.status).toBe(503);
  });

  it('marks and uses a reference lap for comparisons without ?ref', async () => {
    const sessionId = '11111111-1111-4111-8111-111111111111';
    const trackId = 'horizon-test-track';
    const at = Date.now();
    await store.recordEvent({
      type: 'SessionStarted',
      sessionId,
      game: 'forza-horizon',
      at,
      trackId,
    });
    await store.recordEvent({
      type: 'LapCompleted',
      sessionId,
      game: 'forza-horizon',
      at,
      lapNumber: 1,
      lapTimeS: 61.5,
    });
    await store.insertSamples([
      { time: at, sessionId, lapNumber: 1, lapTimeS: 0, lapDistanceM: 0, speedMps: 40, steer: 0, accelLat: 0, brake: 0 },
      { time: at + 61_500, sessionId, lapNumber: 1, lapTimeS: 61.5, lapDistanceM: 1000, speedMps: 40, steer: 0, accelLat: 0, brake: 0 },
    ]);

    expect((await get(`/sessions/${sessionId}/laps/1/compare`)).status).toBe(404);
    expect((await get(`/tracks/${trackId}/reference-lap`)).status).toBe(404);

    expect(
      (await put(`/tracks/${trackId}/reference-lap`, { sessionId, lapNumber: 1 }))
        .status,
    ).toBe(204);

    const marked = await get(`/tracks/${trackId}/reference-lap`);
    expect(marked.body).toEqual({ sessionId, lapNumber: 1 });

    const compare = await get(`/sessions/${sessionId}/laps/1/compare`);
    expect(compare.status).toBe(200);
    expect(compare.body.deltaTotalS).toBe(0);
  });

  it('ends open sessions with reason shutdown on close', async () => {
    await sendUdp([encodePacket(FORZA_HORIZON, { IsRaceOn: 1 })]);
    await vi.waitFor(() => expect(store.events).toHaveLength(1));
    await app.close();
    expect(store.events[1]).toMatchObject({
      type: 'SessionEnded',
      reason: 'shutdown',
    });
    app = await startIngest(config, silentLogger, { store });
  });

  it.each([
    ['/sessions?limit=0', 400],
    ['/sessions?before=yesterday', 400],
    ['/sessions/not-a-uuid', 400],
    ['/sessions/00000000-0000-4000-8000-000000000000', 404],
    ['/sessions/00000000-0000-4000-8000-000000000000/laps/x/samples', 400],
    ['/sessions/00000000-0000-4000-8000-000000000000/laps/1/compare', 404],
    ['/tracks/unknown-track/reference-lap', 404],
    [
      '/sessions/00000000-0000-4000-8000-000000000000/laps/1/compare?ref=x',
      400,
    ],
    [
      '/sessions/00000000-0000-4000-8000-000000000000/laps/1/compare?ref=1',
      404,
    ],
    ['/nope', 404],
  ])('GET %s -> %i', async (path, status) => {
    expect((await get(path)).status).toBe(status);
  });

  it('requires a session', async () => {
    cookie = '';
    expect((await get('/sessions')).status).toBe(401);
  });

  it('answers 503 when persistence is disabled', async () => {
    await app.close();
    app = await startIngest(config, silentLogger, { store: null });
    expect((await get('/sessions')).status).toBe(503);
  });
});
