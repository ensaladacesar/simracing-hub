/**
 * Detects corners from telemetry samples along a single lap, using only
 * signals every supported game provides: steering input and lateral
 * acceleration. A point counts as "in a corner" when both exceed a small
 * threshold at once, which keeps straight-line noise (road camber, a bump)
 * from registering as a corner on its own.
 */

/** The subset of a `samples` row this module needs, in distance order. */
export interface CornerSample {
  /** Metres since the lap started. */
  lapDistanceM: number;
  speedMps: number;
  /** Driver steering input, -1..1. */
  steer: number;
  /** Lateral acceleration, m/s² (right turn = positive, matches `steer`). */
  accelLat: number;
}

export interface TrackCorner {
  /** 1-based, in the order the car reaches each corner during the lap. */
  index: number;
  startM: number;
  endM: number;
  /** Distance of the lowest speed inside the corner — the braking point's target. */
  apexM: number;
  apexSpeedMps: number;
  /** Right turn (positive steer/lateral accel) or left. */
  direction: 'left' | 'right';
}

export interface DetectCornersOptions {
  /** Steering input magnitude above which a point counts as turning. */
  steerThreshold?: number;
  /** Lateral accel magnitude (m/s²) above which a point counts as turning. */
  lateralAccelThreshold?: number;
}

const DEFAULT_STEER_THRESHOLD = 0.03;
const DEFAULT_LATERAL_ACCEL_THRESHOLD = 1.5;

/**
 * `samples` must cover one full lap already sorted by `lapDistanceM` — pass
 * one lap at a time, not a whole session. A corner that straddles the
 * start/finish line (first and last sample both turning) is merged into one,
 * since the lap is a closed loop.
 */
export function detectCorners(
  samples: readonly CornerSample[],
  options: DetectCornersOptions = {},
): TrackCorner[] {
  const steerThreshold = options.steerThreshold ?? DEFAULT_STEER_THRESHOLD;
  const lateralAccelThreshold =
    options.lateralAccelThreshold ?? DEFAULT_LATERAL_ACCEL_THRESHOLD;

  const turning = samples.map(
    (s) =>
      Math.abs(s.steer) > steerThreshold &&
      Math.abs(s.accelLat) > lateralAccelThreshold,
  );

  const runs = groupRuns(turning);
  if (runs.length === 0) return [];

  // Merge a run touching the end with one touching the start: same corner,
  // split only by where the lap happened to start recording.
  if (
    runs.length > 1 &&
    runs[0].start === 0 &&
    runs[runs.length - 1].end === samples.length - 1
  ) {
    const first = runs.shift() as Run;
    const last = runs.pop() as Run;
    runs.push({ start: last.start, end: first.end, wraps: true });
  }

  return runs
    .map((run, i) => toCorner(i + 1, run, samples))
    .sort((a, b) => a.startM - b.startM);
}

interface Run {
  start: number;
  end: number;
  wraps?: boolean;
}

function groupRuns(turning: readonly boolean[]): Run[] {
  const runs: Run[] = [];
  let start: number | null = null;
  for (let i = 0; i < turning.length; i++) {
    if (turning[i] && start === null) {
      start = i;
    } else if (!turning[i] && start !== null) {
      runs.push({ start, end: i - 1 });
      start = null;
    }
  }
  if (start !== null) runs.push({ start, end: turning.length - 1 });
  return runs;
}

function toCorner(
  index: number,
  run: Run,
  samples: readonly CornerSample[],
): TrackCorner {
  const indices = run.wraps
    ? [
        ...range(run.start, samples.length - 1),
        ...range(0, run.end),
      ]
    : range(run.start, run.end);

  let apex = indices[0];
  for (const i of indices) {
    if (samples[i].speedMps < samples[apex].speedMps) apex = i;
  }

  let signedSteer = 0;
  for (const i of indices) signedSteer += samples[i].steer;

  return {
    index,
    startM: samples[run.start].lapDistanceM,
    endM: samples[run.end].lapDistanceM,
    apexM: samples[apex].lapDistanceM,
    apexSpeedMps: samples[apex].speedMps,
    direction: signedSteer >= 0 ? 'right' : 'left',
  };
}

function range(start: number, end: number): number[] {
  const out: number[] = [];
  for (let i = start; i <= end; i++) out.push(i);
  return out;
}
