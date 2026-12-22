import type { LapComparison } from '@simracing/analysis';
import type { LapSample } from '@simracing/telemetry-core';

export interface TrackMapPoint {
  /** `x`/`z`: the track's horizontal plane (`y` is up). */
  x: number;
  z: number;
  /** Seconds gained (negative) or lost (positive) at this point on track. */
  deltaS: number;
}

/**
 * Pairs each sample that has a position with the delta at the closest
 * distance `compareLaps` computed, so the track map can be coloured by
 * gain/loss even though the two arrays don't share indices.
 */
export function buildTrackMap(
  samples: readonly LapSample[],
  comparison: Pick<LapComparison, 'deltaByDistance'>,
): TrackMapPoint[] {
  const deltas = comparison.deltaByDistance;
  if (deltas.length === 0) return [];

  let i = 0;
  const points: TrackMapPoint[] = [];
  for (const s of samples) {
    if (s.x === undefined || s.z === undefined || s.lapDistanceM === undefined) {
      continue;
    }
    while (
      i < deltas.length - 1 &&
      Math.abs(deltas[i + 1].distanceM - s.lapDistanceM) <=
        Math.abs(deltas[i].distanceM - s.lapDistanceM)
    ) {
      i++;
    }
    points.push({ x: s.x, z: s.z, deltaS: deltas[i].deltaS });
  }
  return points;
}
