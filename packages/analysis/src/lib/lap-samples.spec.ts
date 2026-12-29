import type { LapSample } from '@simracing/telemetry-core';
import { toCompareSamples } from './lap-samples';

describe('toCompareSamples', () => {
  it('drops rows missing a field compareLaps needs', () => {
    const rows: LapSample[] = [
      {
        time: '2026-01-01T00:00:00Z',
        lapDistanceM: 10,
        lapTimeS: 1,
        speedMps: 20,
        steer: 0,
        accelLat: 0,
        brake: 0,
      },
      {
        time: '2026-01-01T00:00:01Z',
        // missing brake
        lapDistanceM: 20,
        lapTimeS: 2,
        speedMps: 20,
        steer: 0,
        accelLat: 0,
      },
    ];
    expect(toCompareSamples(rows)).toHaveLength(1);
  });

  it('sorts the surviving rows by lapDistanceM', () => {
    const row = (lapDistanceM: number): LapSample => ({
      time: '2026-01-01T00:00:00Z',
      lapDistanceM,
      lapTimeS: lapDistanceM / 10,
      speedMps: 10,
      steer: 0,
      accelLat: 0,
      brake: 0,
    });
    const result = toCompareSamples([row(30), row(10), row(20)]);
    expect(result.map((s) => s.lapDistanceM)).toEqual([10, 20, 30]);
  });
});
