import { describe, expect, it } from 'vitest';
import { buildTrackMap } from './track-map';

describe('buildTrackMap', () => {
  it('pairs each positioned sample with the delta at the nearest distance', () => {
    const samples = [
      { time: 't0', lapDistanceM: 0, x: 0, z: 0 },
      { time: 't1', lapDistanceM: 48, x: 1, z: 1 },
      { time: 't2', lapDistanceM: 102, x: 2, z: 2 },
    ];
    const comparison = {
      deltaByDistance: [
        { distanceM: 0, deltaS: 0 },
        { distanceM: 50, deltaS: -0.2 },
        { distanceM: 100, deltaS: 0.3 },
      ],
    };

    expect(buildTrackMap(samples, comparison)).toEqual([
      { x: 0, z: 0, deltaS: 0 },
      { x: 1, z: 1, deltaS: -0.2 },
      { x: 2, z: 2, deltaS: 0.3 },
    ]);
  });

  it('skips samples without a position or distance', () => {
    const samples = [
      { time: 't0', lapDistanceM: 0, x: 0, z: 0 },
      { time: 't1', lapDistanceM: 10 },
      { time: 't2', x: 2, z: 2 },
    ];
    const comparison = { deltaByDistance: [{ distanceM: 0, deltaS: 0 }] };

    expect(buildTrackMap(samples, comparison)).toEqual([
      { x: 0, z: 0, deltaS: 0 },
    ]);
  });

  it('returns no points when the comparison has no distances', () => {
    const samples = [{ time: 't0', lapDistanceM: 0, x: 0, z: 0 }];
    expect(buildTrackMap(samples, { deltaByDistance: [] })).toEqual([]);
  });
});
