import { randomUUID } from 'node:crypto';
import type { SampleRow } from '../db/store';
import { MemoryStore } from '../testing/memory-store';
import { createCoachTools } from './coach-tools';

const USER_ID = 'user-1';
const TRACK_ID = 'monza';

/** A flat-speed lap with one corner (steer/accelLat spike partway through). */
function seedLap(
  store: MemoryStore,
  sessionId: string,
  lapNumber: number,
  lapTimeS: number,
): void {
  store.events.push({
    type: 'SessionStarted',
    game: 'forza-horizon',
    sessionId,
    at: 0,
    trackId: TRACK_ID,
    carId: 'car-1',
  });
  store.events.push({
    type: 'LapCompleted',
    game: 'forza-horizon',
    sessionId,
    at: lapTimeS * 1000,
    lapNumber,
    lapTimeS,
  });
  const rows: SampleRow[] = [];
  for (let d = 0; d <= 100; d += 10) {
    const turning = d >= 40 && d <= 60;
    rows.push({
      time: d,
      sessionId,
      lapNumber,
      lapDistanceM: d,
      lapTimeS: d / 10,
      speedMps: turning ? 20 : 40,
      steer: turning ? 0.5 : 0,
      accelLat: turning ? 3 : 0,
      brake: turning ? 0.5 : 0,
    });
  }
  store.samples.push(...rows);
}

describe('createCoachTools', () => {
  let store: MemoryStore;
  let tools: ReturnType<typeof createCoachTools>;

  beforeEach(() => {
    store = new MemoryStore();
    tools = createCoachTools(store, USER_ID);
  });

  function tool(name: string) {
    const found = tools.find((t) => t.name === name);
    if (!found) throw new Error(`no tool named ${name}`);
    return found;
  }

  it('list_sessions filters by trackId', async () => {
    const a = randomUUID();
    const b = randomUUID();
    seedLap(store, a, 1, 60);
    store.events.push({
      type: 'SessionStarted',
      game: 'forza-horizon',
      sessionId: b,
      at: 0,
      trackId: 'spa',
    });

    const result = JSON.parse(
      (await tool('list_sessions').run({ trackId: TRACK_ID })) as string,
    );
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(a);
  });

  it('get_lap_summary returns the matching lap with its session context', async () => {
    const sessionId = randomUUID();
    seedLap(store, sessionId, 1, 61.5);

    const result = JSON.parse(
      (await tool('get_lap_summary').run({ sessionId, lapNumber: 1 })) as string,
    );
    expect(result).toMatchObject({
      trackId: TRACK_ID,
      lapNumber: 1,
      lapTimeS: 61.5,
    });
  });

  it('get_lap_summary reports an error for a lap that does not exist', async () => {
    const result = JSON.parse(
      (await tool('get_lap_summary').run({
        sessionId: randomUUID(),
        lapNumber: 1,
      })) as string,
    );
    expect(result).toEqual({ error: 'lap not found' });
  });

  it('compare_laps uses the saved reference lap when none is given', async () => {
    const sessionId = randomUUID();
    seedLap(store, sessionId, 1, 10);
    await store.setReferenceLap(TRACK_ID, { sessionId, lapNumber: 1 });

    const result = JSON.parse(
      (await tool('compare_laps').run({ sessionId, lapNumber: 1 })) as string,
    );
    expect(result.deltaTotalS).toBe(0);
    expect(Array.isArray(result.corners)).toBe(true);
  });

  it('compare_laps reports an error when no reference lap is set', async () => {
    const sessionId = randomUUID();
    seedLap(store, sessionId, 1, 10);

    const result = JSON.parse(
      (await tool('compare_laps').run({ sessionId, lapNumber: 1 })) as string,
    );
    expect(result).toEqual({ error: 'no reference lap set for this track' });
  });

  it('get_corner_stats detects the seeded corner', async () => {
    const sessionId = randomUUID();
    seedLap(store, sessionId, 1, 10);

    const result = JSON.parse(
      (await tool('get_corner_stats').run({ sessionId, lapNumber: 1 })) as string,
    );
    expect(result).toHaveLength(1);
    expect(result[0].apexSpeedMps).toBe(20);
  });

  it('get_driver_profile returns an empty log when the coach has no memory yet', async () => {
    const result = JSON.parse(
      (await tool('get_driver_profile').run({ trackId: TRACK_ID })) as string,
    );
    expect(result).toEqual({ entries: [] });
  });

  it('get_driver_profile returns the stored entries for this user and track', async () => {
    await store.appendDriverMemoryEntry(USER_ID, TRACK_ID, {
      at: '2026-01-01T00:00:00Z',
      issue: 'frena tarde en la curva 3',
      advice: 'frena 10 metros antes',
    });

    const result = JSON.parse(
      (await tool('get_driver_profile').run({ trackId: TRACK_ID })) as string,
    );
    expect(result.entries).toHaveLength(1);
  });
});
