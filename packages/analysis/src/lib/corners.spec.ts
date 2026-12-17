import {
  buildTrack,
  CarSim,
  DEFAULT_SEGMENTS,
  type CarState,
  type Segment,
} from '@simracing/simulator';
import { detectCorners, type CornerSample } from './corners';

/** Cumulative [start, end] distance of each corner, from the segment list. */
function expectedCornerRanges(
  segments: readonly Segment[],
): { startM: number; endM: number }[] {
  const ranges: { startM: number; endM: number }[] = [];
  let distance = 0;
  for (const segment of segments) {
    const length =
      segment.kind === 'straight'
        ? segment.length
        : segment.radius * Math.abs(segment.angle);
    if (segment.kind === 'corner') {
      ranges.push({ startM: distance, endM: distance + length });
    }
    distance += length;
  }
  return ranges;
}

/** Drives one full lap (lap 1) and returns its states, in distance order. */
function driveOneLap(): CarState[] {
  const sim = new CarSim(buildTrack());
  const dt = 1 / 60;
  const states: CarState[] = [];
  for (let t = 0; t < 180; t += dt) {
    const state = structuredClone(sim.step(dt));
    if (state.lapNumber > 1) break;
    states.push(state);
  }
  return states;
}

describe('detectCorners', () => {
  const states = driveOneLap();
  const samples: CornerSample[] = states.map((s) => ({
    lapDistanceM: s.distanceM,
    speedMps: s.speedMps,
    steer: s.steer,
    accelLat: s.accel.x,
  }));
  const detected = detectCorners(samples);
  const expected = expectedCornerRanges(DEFAULT_SEGMENTS);

  it('finds every corner of the default track', () => {
    expect(detected.length).toBe(expected.length);
  });

  it('places each corner within 20 m of its real start and end', () => {
    detected.forEach((corner, i) => {
      expect(Math.abs(corner.startM - expected[i].startM)).toBeLessThanOrEqual(
        20,
      );
      expect(Math.abs(corner.endM - expected[i].endM)).toBeLessThanOrEqual(20);
    });
  });

  it('marks every corner as a right turn, matching the default track', () => {
    expect(detected.every((c) => c.direction === 'right')).toBe(true);
  });

  it('picks an apex slower than the straight leading into it', () => {
    for (const corner of detected) {
      const approach = samples.filter(
        (s) =>
          s.lapDistanceM < corner.startM - 20 &&
          s.lapDistanceM > corner.startM - 200,
      );
      expect(approach.length).toBeGreaterThan(0);
      const approachSpeed = Math.max(...approach.map((s) => s.speedMps));
      expect(corner.apexSpeedMps).toBeLessThan(approachSpeed);
    }
  });
});
