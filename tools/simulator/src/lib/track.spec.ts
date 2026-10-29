import { DEFAULT_LIMITS, buildTrack } from './track';

describe('buildTrack', () => {
  const track = buildTrack();

  it('builds a closed loop', () => {
    const first = track.samples[0];
    const last = track.samples[track.samples.length - 1];
    // The last sample is at most one step from the start.
    expect(Math.hypot(last.x - first.x, last.z - first.z)).toBeLessThan(1.5);
    expect(track.length).toBeGreaterThan(2400);
    expect(track.length).toBeLessThan(2600);
  });

  it('wraps distance lookups', () => {
    expect(track.at(track.length + 10)).toBe(track.at(10));
    expect(track.at(-1)).toBe(track.samples[track.samples.length - 1]);
  });

  it('limits speed in corners and before them', () => {
    const tightest = Math.sqrt(DEFAULT_LIMITS.lateralAccel * 40);
    const cornerSamples = track.samples.filter((s) => s.curvature !== 0);
    for (const s of cornerSamples) {
      expect(s.speedLimit).toBeLessThanOrEqual(
        Math.sqrt(DEFAULT_LIMITS.lateralAccel / s.curvature) + 1e-9,
      );
    }
    expect(Math.min(...track.samples.map((s) => s.speedLimit))).toBeCloseTo(
      tightest,
    );
    // Braking zones: no step asks for more than the max deceleration.
    for (let i = 0; i < track.samples.length; i++) {
      const a = track.samples[i].speedLimit;
      const b = track.samples[(i + 1) % track.samples.length].speedLimit;
      expect((a * a - b * b) / 2).toBeLessThanOrEqual(
        DEFAULT_LIMITS.brakeDecel + 1e-6,
      );
    }
  });
});
