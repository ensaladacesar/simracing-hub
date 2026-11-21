import type { TelemetryFrame } from '@simracing/telemetry-core';
import { MAX_PAUSE_MS, SessionTracker } from './session-tracker';

let ids = 0;
const tracker = () =>
  new SessionTracker({ timeoutMs: 30_000, newId: () => `s${++ids}` });

const frame = (overrides: Partial<TelemetryFrame> = {}): TelemetryFrame => ({
  game: 'forza-horizon',
  receivedAt: 1000,
  isRaceOn: true,
  carId: 'car-1',
  lapNumber: 1,
  currentLapS: 0,
  currentRaceS: 0,
  distanceM: 0,
  ...overrides,
});

describe('SessionTracker', () => {
  beforeEach(() => (ids = 0));

  it('starts a session on the first racing frame and stamps frames', () => {
    const t = tracker();
    const first = t.process(frame());
    expect(first.events).toEqual([
      {
        type: 'SessionStarted',
        game: 'forza-horizon',
        sessionId: 's1',
        at: 1000,
        carId: 'car-1',
        trackId: undefined,
      },
    ]);
    expect(first.tracked.frame.sessionId).toBe('s1');

    const next = t.process(frame({ receivedAt: 1100, distanceM: 30 }));
    expect(next.events).toEqual([]);
    expect(next.tracked.frame.sessionId).toBe('s1');
    expect(next.tracked.lapDistanceM).toBe(30);
  });

  it('does not start a session while the race is off', () => {
    const result = tracker().process(frame({ isRaceOn: false }));
    expect(result.events).toEqual([]);
    expect(result.tracked.frame.sessionId).toBeUndefined();
  });

  it('emits LapCompleted with the game lap time and resets lap distance', () => {
    const t = tracker();
    t.process(frame());
    t.process(frame({ distanceM: 2400, currentLapS: 60, currentRaceS: 60 }));
    const lap = t.process(
      frame({
        receivedAt: 61_000,
        lapNumber: 2,
        lastLapS: 60.25,
        currentLapS: 0.02,
        currentRaceS: 60.27,
        distanceM: 2481,
      }),
    );
    expect(lap.events).toEqual([
      expect.objectContaining({
        type: 'LapCompleted',
        sessionId: 's1',
        lapNumber: 1,
        lapTimeS: 60.25,
      }),
    ]);
    expect(lap.tracked.lapDistanceM).toBe(0);
    expect(
      t.process(frame({ lapNumber: 2, distanceM: 2581, currentRaceS: 63 }))
        .tracked.lapDistanceM,
    ).toBe(100);
  });

  it('measures the lap time from race time when the game has none', () => {
    const t = tracker();
    t.process(frame());
    const lap = t.process(
      frame({ lapNumber: 2, currentLapS: 0.5, currentRaceS: 58.5 }),
    );
    expect(lap.events[0]).toMatchObject({ lapNumber: 1, lapTimeS: 58 });
  });

  it('leaves the lap distance unknown when joining midway through a lap', () => {
    const t = tracker();
    const joined = t.process(frame({ currentLapS: 20, distanceM: 900 }));
    expect(joined.tracked.lapDistanceM).toBeUndefined();
    const next = t.process(
      frame({ lapNumber: 2, lastLapS: 55, currentLapS: 0.01, distanceM: 2400 }),
    );
    expect(next.events[0]).toMatchObject({ lapNumber: 1, lapTimeS: 55 });
    expect(next.tracked.lapDistanceM).toBe(0);
  });

  it.each([
    ['race-off', { isRaceOn: false }],
    ['car-changed', { carId: 'car-2' }],
    ['track-changed', { trackId: 'monza' }],
    ['restarted', { currentRaceS: 0 }],
  ] as const)('ends the session on %s', (reason, change) => {
    const t = tracker();
    t.process(frame({ currentRaceS: 100, lapNumber: 3 }));
    const result = t.process(
      frame({ currentRaceS: 100, lapNumber: 3, ...change }),
    );
    expect(result.events[0]).toMatchObject({
      type: 'SessionEnded',
      sessionId: 's1',
      reason,
    });
    if (reason !== 'race-off') {
      expect(result.events[1]).toMatchObject({
        type: 'SessionStarted',
        sessionId: 's2',
      });
    }
  });

  it('uses the game lap distance and validity, and splits on game session', () => {
    const t = tracker();
    t.process(frame({ gameSessionId: 'q1', lapDistanceM: 10 }));
    const lap = t.process(
      frame({
        gameSessionId: 'q1',
        lapNumber: 2,
        lastLapS: 90,
        lastLapValid: false,
        lapDistanceM: 3,
      }),
    );
    expect(lap.events[0]).toMatchObject({ lapNumber: 1, valid: false });
    expect(lap.tracked.lapDistanceM).toBe(3);

    const next = t.process(frame({ gameSessionId: 'race', lapNumber: 1 }));
    expect(next.events[0]).toMatchObject({
      type: 'SessionEnded',
      reason: 'session-changed',
    });
    expect(next.events[1]).toMatchObject({ type: 'SessionStarted' });
  });

  it('keeps a paused session open past the timeout, up to the pause limit', () => {
    const t = tracker();
    t.process(frame({ receivedAt: 1000, currentRaceS: 50 }));
    const paused = t.process(
      frame({ receivedAt: 2000, paused: true, currentRaceS: 50 }),
    );
    expect(paused.events).toEqual([]);
    expect(paused.tracked.frame.sessionId).toBe('s1');

    // Well past the 30 s timeout, still open.
    expect(t.tick(2000 + 10 * 60 * 1000)).toEqual([]);
    // Resumes the same session.
    const resumed = t.process(
      frame({ receivedAt: 2000 + 10 * 60 * 1000, currentRaceS: 50.1 }),
    );
    expect(resumed.events).toEqual([]);
    expect(resumed.tracked.frame.sessionId).toBe('s1');
    // Back to the normal timeout once driving again.
    expect(t.tick(2000 + 10 * 60 * 1000 + 31_000)).toEqual([
      expect.objectContaining({ sessionId: 's1', reason: 'timeout' }),
    ]);
  });

  it('closes a session paused for longer than the limit', () => {
    const t = tracker();
    t.process(frame({ receivedAt: 1000 }));
    t.process(frame({ receivedAt: 2000, paused: true }));
    expect(t.tick(2000 + MAX_PAUSE_MS + 1)).toEqual([
      expect.objectContaining({ reason: 'timeout' }),
    ]);
  });

  it('does not start a session from a pause', () => {
    const result = tracker().process(frame({ paused: true }));
    expect(result.events).toEqual([]);
    expect(result.tracked.frame.sessionId).toBeUndefined();
  });

  it('ends the session when the lap number goes backwards', () => {
    const t = tracker();
    t.process(frame({ lapNumber: 3 }));
    const result = t.process(frame({ lapNumber: 1 }));
    expect(result.events[0]).toMatchObject({ reason: 'restarted' });
  });

  it('times out silent sessions and ends all on shutdown', () => {
    const t = tracker();
    t.process(frame({ receivedAt: 1000 }));
    t.process(frame({ game: 'forza-motorsport', receivedAt: 20_000 }));
    expect(t.tick(25_000)).toEqual([]);
    expect(t.tick(31_001)).toEqual([
      expect.objectContaining({ sessionId: 's1', reason: 'timeout' }),
    ]);
    expect(t.endAll('shutdown', 32_000)).toEqual([
      expect.objectContaining({ sessionId: 's2', reason: 'shutdown' }),
    ]);
    expect(t.endAll('shutdown', 33_000)).toEqual([]);
  });
});
