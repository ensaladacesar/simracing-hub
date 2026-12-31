import { randomUUID } from 'node:crypto';
import {
  buildTrack,
  CarSim,
  DEFAULT_CAR,
  DEFAULT_LIMITS,
  type Fault,
  type Track,
} from '@simracing/simulator';
import type { SampleRow } from '../db/store';
import { MemoryStore } from '../testing/memory-store';

const SAMPLE_HZ = 20;
const FAULT_KINDS: Fault['kind'][] = ['late-brake', 'timid-exit'];

/**
 * One golden-set case: a session with a single known driving mistake at
 * `faultCorner`, plus a fault-free reference lap for the same track already
 * saved as the track's reference — so `compare_laps` has real signal to
 * find, the same way a real driver's session would.
 */
export interface GoldenCase {
  id: string;
  userId: string;
  trackId: string;
  /** The session the coach agent should be asked to analyze. */
  sessionId: string;
  /** 1-based, matching `detectCorners`'s lap-order numbering. */
  faultCorner: number;
  fault: Fault;
  store: MemoryStore;
}

/** Deterministic pseudo-random in [0, 1), seeded by `n` — reproducible across runs, no `Math.random`. */
function pseudoRandom(n: number): number {
  const x = Math.sin(n * 999331) * 10000;
  return x - Math.floor(x);
}

/** How far past the finish line to keep recording, so a corner near the end
 * of the lap (brake point, exit speed) isn't clipped right at the lap
 * boundary — `CarState.distanceM` only grows, it's never wrapped, so this
 * overrun stays naturally in order right after the lap's own samples. */
const OVERRUN_M = 20;

/** Drives one lap (optionally with a fault), plus a short overrun past the
 * finish line so corners near the end of the lap aren't clipped. */
function driveLap(
  track: Track,
  sessionId: string,
  faults: readonly Fault[],
): { rows: SampleRow[]; lapTimeS: number } {
  const sim = new CarSim(track, DEFAULT_CAR, DEFAULT_LIMITS, faults);
  const dt = 1 / SAMPLE_HZ;
  const rows: SampleRow[] = [];
  let timeMs = 0;
  let lapTimeS: number | null = null;

  while (lapTimeS === null || sim.state.distanceM < track.length + OVERRUN_M) {
    const before = sim.state.lapNumber;
    const s = sim.step(dt);
    timeMs += dt * 1000;
    if (lapTimeS === null && s.lapNumber !== before) {
      lapTimeS = s.lastLapS ?? 0;
    }
    rows.push({
      time: timeMs,
      sessionId,
      lapNumber: 1,
      // Keep growing through the overrun instead of resetting at the lap
      // boundary, so `lapTimeS` stays monotonic with `lapDistanceM`.
      lapTimeS: s.lapNumber > 1 ? (lapTimeS ?? 0) + s.currentLapS : s.currentLapS,
      lapDistanceM: s.distanceM,
      speedMps: s.speedMps,
      rpm: s.rpm,
      gear: s.gear,
      throttle: s.throttle,
      brake: s.brake,
      steer: s.steer,
      accelLat: s.accel.x,
      accelLong: s.accel.z,
      posX: s.position.x,
      posY: s.position.y,
      posZ: s.position.z,
      fuelNorm: s.fuelNorm,
    });
  }
  return { rows, lapTimeS: lapTimeS ?? 0 };
}

function buildCase(index: number, track: Track): GoldenCase {
  const cornerCount = track.corners.length;
  const faultCorner = (index % cornerCount) + 1;
  const kind = FAULT_KINDS[index % FAULT_KINDS.length];
  const meters = 10 + Math.round(pseudoRandom(index) * 20); // 10..30
  const fault: Fault = { kind, corner: faultCorner, meters };

  const store = new MemoryStore();
  const userId = randomUUID();
  const trackId = `golden-${index}`;
  const refSessionId = randomUUID();
  const testSessionId = randomUUID();

  const reference = driveLap(track, refSessionId, []);
  const test = driveLap(track, testSessionId, [fault]);

  for (const sessionId of [refSessionId, testSessionId]) {
    store.events.push({
      type: 'SessionStarted',
      game: 'forza-motorsport',
      sessionId,
      at: 0,
      trackId,
      carId: 'golden-car',
    });
  }
  store.events.push({
    type: 'LapCompleted',
    game: 'forza-motorsport',
    sessionId: refSessionId,
    at: reference.lapTimeS * 1000,
    lapNumber: 1,
    lapTimeS: reference.lapTimeS,
  });
  store.events.push({
    type: 'LapCompleted',
    game: 'forza-motorsport',
    sessionId: testSessionId,
    at: test.lapTimeS * 1000,
    lapNumber: 1,
    lapTimeS: test.lapTimeS,
  });
  store.samples.push(...reference.rows, ...test.rows);
  store.referenceLaps.set(trackId, { sessionId: refSessionId, lapNumber: 1 });

  return {
    id: trackId,
    userId,
    trackId,
    sessionId: testSessionId,
    faultCorner,
    fault,
    store,
  };
}

/** Builds `count` deterministic golden-set cases, cycling through fault kinds and corners. */
export function buildGoldenSet(count = 50): GoldenCase[] {
  const track = buildTrack();
  return Array.from({ length: count }, (_, i) => buildCase(i, track));
}
