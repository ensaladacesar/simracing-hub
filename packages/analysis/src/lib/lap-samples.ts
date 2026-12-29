import type { LapSample } from '@simracing/telemetry-core';
import type { CompareSample } from './compare-laps';

/** Drops samples missing a field lap analysis needs, then sorts by distance. */
export function toCompareSamples(rows: LapSample[]): CompareSample[] {
  return rows
    .filter(
      (
        r,
      ): r is LapSample &
        Required<
          Pick<
            LapSample,
            'lapDistanceM' | 'lapTimeS' | 'speedMps' | 'steer' | 'accelLat' | 'brake'
          >
        > =>
        r.lapDistanceM !== undefined &&
        r.lapTimeS !== undefined &&
        r.speedMps !== undefined &&
        r.steer !== undefined &&
        r.accelLat !== undefined &&
        r.brake !== undefined,
    )
    .map((r) => ({
      lapDistanceM: r.lapDistanceM,
      lapTimeS: r.lapTimeS,
      speedMps: r.speedMps,
      steer: r.steer,
      accelLat: r.accelLat,
      brake: r.brake,
    }))
    .sort((a, b) => a.lapDistanceM - b.lapDistanceM);
}
