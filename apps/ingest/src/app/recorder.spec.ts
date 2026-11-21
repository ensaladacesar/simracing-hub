import type { TelemetryFrame } from '@simracing/telemetry-core';
import { silentLogger } from './logger';
import { Recorder, type RecorderOptions } from './recorder';
import { MemoryStore } from './testing/memory-store';

const frame = (receivedAt: number, sessionId = 's1'): TelemetryFrame => ({
  game: 'forza-horizon',
  sessionId,
  receivedAt,
  isRaceOn: true,
  speedMps: 40,
  lapNumber: 1,
  accel: { x: 3, y: 0, z: -2 },
  tires: {
    fl: { tempC: 90 },
    fr: { tempC: 91 },
    rl: { tempC: 92 },
    rr: { tempC: 93 },
  },
});

describe('Recorder', () => {
  let store: MemoryStore;
  let recorder: Recorder;
  const options: RecorderOptions = {
    sampleHz: 20,
    flushIntervalMs: 1000,
    maxBatch: 500,
    maxBuffered: 1000,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    store = new MemoryStore();
    recorder = new Recorder(store, options, silentLogger);
  });

  afterEach(async () => {
    await recorder.close();
    vi.useRealTimers();
  });

  it('down-samples a 60 Hz stream to 20 Hz per session', async () => {
    for (let i = 0; i < 60; i++) {
      recorder.recordFrame({ frame: frame(i * (1000 / 60)) });
      recorder.recordFrame({ frame: frame(i * (1000 / 60), 's2') });
    }
    await recorder.flush();
    const perSession = (id: string) =>
      store.samples.filter((s) => s.sessionId === id).length;
    expect(perSession('s1')).toBe(20);
    expect(perSession('s2')).toBe(20);
    expect(recorder.stats.samplesWritten).toBe(40);
  });

  it('maps frame fields to sample columns', async () => {
    recorder.recordFrame({ frame: frame(1000), lapDistanceM: 123 });
    await recorder.flush();
    expect(store.samples[0]).toMatchObject({
      time: 1000,
      sessionId: 's1',
      lapNumber: 1,
      lapDistanceM: 123,
      speedMps: 40,
      accelLat: 3,
      accelLong: -2,
      tireTempFl: 90,
      tireTempRr: 93,
    });
  });

  it('does not sample paused frames', async () => {
    recorder.recordFrame({ frame: { ...frame(1000), paused: true } });
    await recorder.flush();
    expect(store.samples).toHaveLength(0);
  });

  it('ignores frames without a session', async () => {
    recorder.recordFrame({ frame: { ...frame(0), sessionId: undefined } });
    await recorder.flush();
    expect(store.samples).toHaveLength(0);
  });

  it('flushes on a timer and when the batch is full', async () => {
    recorder.recordFrame({ frame: frame(0) });
    expect(store.samples).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.samples).toHaveLength(1);

    const small = new Recorder(
      store,
      { ...options, maxBatch: 3 },
      silentLogger,
    );
    for (let i = 1; i <= 3; i++) small.recordFrame({ frame: frame(i * 100) });
    await Promise.resolve();
    await Promise.resolve();
    expect(store.samples).toHaveLength(4);
    await small.close();
  });

  it('writes events and samples in order', async () => {
    recorder.recordEvent({
      type: 'SessionStarted',
      game: 'forza-horizon',
      sessionId: 's1',
      at: 0,
    });
    recorder.recordFrame({ frame: frame(10) });
    recorder.recordEvent({
      type: 'SessionEnded',
      game: 'forza-horizon',
      sessionId: 's1',
      at: 20,
      reason: 'race-off',
    });
    await recorder.flush();
    expect(store.events.map((e) => e.type)).toEqual([
      'SessionStarted',
      'SessionEnded',
    ]);
    expect(recorder.stats.eventsWritten).toBe(2);
  });

  it('counts failed writes and keeps going', async () => {
    store.failWrites = true;
    recorder.recordFrame({ frame: frame(0) });
    await recorder.flush();
    expect(recorder.stats).toMatchObject({
      samplesDropped: 1,
      writeErrors: 1,
    });

    store.failWrites = false;
    recorder.recordFrame({ frame: frame(100) });
    await recorder.flush();
    expect(recorder.stats.samplesWritten).toBe(1);
  });

  it('caps the buffer, dropping the oldest samples', async () => {
    const capped = new Recorder(
      store,
      { ...options, maxBatch: 1000, maxBuffered: 5 },
      silentLogger,
    );
    for (let i = 0; i < 8; i++) capped.recordFrame({ frame: frame(i * 100) });
    expect(capped.stats).toMatchObject({ buffered: 5, samplesDropped: 3 });
    await capped.close();
    expect(store.samples.map((s) => s.time)).toEqual([300, 400, 500, 600, 700]);
  });
});
