import { detectCorners, type CornerSample, type TrackCorner } from './corners';

/** The subset of a `samples` row `compareLaps` needs, in distance order. */
export interface CompareSample extends CornerSample {
  /** Seconds since the lap started. */
  lapTimeS: number;
  brake: number;
}

export interface CornerComparison {
  corner: TrackCorner;
  /** Distance where braking began for this corner, or null if it never did. */
  brakePointM: number | null;
  refBrakePointM: number | null;
  minSpeedMps: number;
  refMinSpeedMps: number;
  /** Speed a little past the corner exit — how well the car got back to power. */
  exitSpeedMps: number;
  refExitSpeedMps: number;
  /** Time gained (negative) or lost (positive) between this corner's start and end. */
  timeDeltaS: number;
}

export interface LapComparison {
  /** Positive: `lap` was slower than `reference`, by this many seconds. */
  deltaTotalS: number;
  /** Cumulative delta at each of `lap`'s own sample distances. */
  deltaByDistance: { distanceM: number; deltaS: number }[];
  corners: CornerComparison[];
}

export interface CompareLapsOptions {
  steerThreshold?: number;
  lateralAccelThreshold?: number;
  /** How far past a corner's end to sample exit speed, in metres. */
  exitOffsetM?: number;
  /** Brake input above which a point counts as braking. */
  brakeThreshold?: number;
}

const DEFAULT_EXIT_OFFSET_M = 10;
const DEFAULT_BRAKE_THRESHOLD = 0.1;

/**
 * Compares two laps by distance, not by time, so a braking point 15 m late
 * shows up as 15 m late regardless of how the lap time evolved before it.
 * Both arrays must cover one lap each, sorted by `lapDistanceM`.
 */
export function compareLaps(
  lap: readonly CompareSample[],
  reference: readonly CompareSample[],
  options: CompareLapsOptions = {},
): LapComparison {
  if (lap.length === 0 || reference.length === 0) {
    throw new Error('compareLaps needs at least one sample in each lap');
  }

  const exitOffsetM = options.exitOffsetM ?? DEFAULT_EXIT_OFFSET_M;
  const brakeThreshold = options.brakeThreshold ?? DEFAULT_BRAKE_THRESHOLD;

  const deltaAt = (distanceM: number) =>
    interpolate(lap, distanceM, (s) => s.lapTimeS) -
    interpolate(reference, distanceM, (s) => s.lapTimeS);

  const deltaByDistance = lap.map((s) => ({
    distanceM: s.lapDistanceM,
    deltaS: deltaAt(s.lapDistanceM),
  }));
  const deltaTotalS = deltaByDistance[deltaByDistance.length - 1].deltaS;

  const corners = detectCorners(lap, options).map((corner): CornerComparison => {
    const exitAtM = corner.endM + exitOffsetM;
    return {
      corner,
      brakePointM: lastBrakeOnset(lap, corner.apexM, brakeThreshold),
      refBrakePointM: lastBrakeOnset(reference, corner.apexM, brakeThreshold),
      minSpeedMps: corner.apexSpeedMps,
      refMinSpeedMps: interpolate(reference, corner.apexM, (s) => s.speedMps),
      exitSpeedMps: interpolate(lap, exitAtM, (s) => s.speedMps),
      refExitSpeedMps: interpolate(reference, exitAtM, (s) => s.speedMps),
      timeDeltaS: deltaAt(corner.endM) - deltaAt(corner.startM),
    };
  });

  return { deltaTotalS, deltaByDistance, corners };
}

/** Linear interpolation by `lapDistanceM`; clamps at either end of the lap. */
function interpolate<T extends CornerSample>(
  samples: readonly T[],
  distanceM: number,
  select: (s: T) => number,
): number {
  if (distanceM <= samples[0].lapDistanceM) return select(samples[0]);
  const last = samples[samples.length - 1];
  if (distanceM >= last.lapDistanceM) return select(last);

  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].lapDistanceM < distanceM) lo = mid + 1;
    else hi = mid;
  }
  const b = samples[lo];
  const a = samples[lo - 1];
  const span = b.lapDistanceM - a.lapDistanceM;
  const t = span === 0 ? 0 : (distanceM - a.lapDistanceM) / span;
  return select(a) + t * (select(b) - select(a));
}

/**
 * Scans backward from `beforeM` for the start of the braking run that covers
 * it, if any — the point where the driver first pressed the brake for this
 * corner, not just a brush of the pedal somewhere on the straight before.
 */
function lastBrakeOnset(
  samples: readonly CompareSample[],
  beforeM: number,
  brakeThreshold: number,
): number | null {
  let idx = samples.length - 1;
  while (idx >= 0 && samples[idx].lapDistanceM > beforeM) idx--;
  if (idx < 0 || samples[idx].brake <= brakeThreshold) return null;
  while (idx > 0 && samples[idx - 1].brake > brakeThreshold) idx--;
  return samples[idx].lapDistanceM;
}
