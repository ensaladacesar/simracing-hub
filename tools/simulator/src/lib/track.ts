/**
 * A closed track built from straights and constant-radius corners, sampled
 * every metre. Each sample knows its world position, heading, curvature and
 * the fastest speed the simulated car can carry there.
 */

export type Segment =
  | { kind: 'straight'; length: number }
  /** Positive angle = right turn. */
  | { kind: 'corner'; radius: number; angle: number };

export interface TrackSample {
  x: number;
  /** World z, forward on the map (Forza uses x/z as the ground plane). */
  z: number;
  /** Radians, 0 = +z, increasing to the right. */
  heading: number;
  /** 1/radius, positive for right turns, 0 on straights. */
  curvature: number;
  /** Max speed at this point in m/s. */
  speedLimit: number;
}

export interface TrackCorner {
  startM: number;
  endM: number;
}

export interface Track {
  length: number;
  samples: TrackSample[];
  /** In lap order; `corners[0]` is "corner 1" for `--fault` flags. */
  corners: TrackCorner[];
  /** Interpolation-free lookup; `distance` wraps around the lap. */
  at(distance: number): TrackSample;
}

export interface GripLimits {
  /** Straight-line top speed, m/s. */
  topSpeed: number;
  /** Max lateral acceleration in corners, m/s². */
  lateralAccel: number;
  /** Max braking deceleration, m/s². */
  brakeDecel: number;
}

const HALF_PI = Math.PI / 2;

/**
 * Default circuit: four right-hand 90° corners of different radii, so the
 * car uses most gears. Straights are sized so the loop closes exactly.
 */
export const DEFAULT_SEGMENTS: Segment[] = [
  { kind: 'straight', length: 740 },
  { kind: 'corner', radius: 40, angle: HALF_PI },
  { kind: 'straight', length: 300 },
  { kind: 'corner', radius: 100, angle: HALF_PI },
  { kind: 'straight', length: 700 },
  { kind: 'corner', radius: 60, angle: HALF_PI },
  { kind: 'straight', length: 300 },
  { kind: 'corner', radius: 80, angle: HALF_PI },
];

export const DEFAULT_LIMITS: GripLimits = {
  topSpeed: 78,
  lateralAccel: 14,
  brakeDecel: 12,
};

export function buildTrack(
  segments: Segment[] = DEFAULT_SEGMENTS,
  limits: GripLimits = DEFAULT_LIMITS,
  step = 1,
): Track {
  const samples: TrackSample[] = [];
  const corners: TrackCorner[] = [];
  let x = 0;
  let z = 0;
  let heading = 0;
  let segmentStartM = 0;

  for (const segment of segments) {
    const length =
      segment.kind === 'straight'
        ? segment.length
        : segment.radius * Math.abs(segment.angle);
    const curvature =
      segment.kind === 'corner' ? Math.sign(segment.angle) / segment.radius : 0;
    const cornerLimit =
      curvature === 0
        ? limits.topSpeed
        : Math.min(
            limits.topSpeed,
            Math.sqrt(limits.lateralAccel / Math.abs(curvature)),
          );
    if (segment.kind === 'corner') {
      corners.push({ startM: segmentStartM, endM: segmentStartM + length });
    }

    for (let d = 0; d < length; d += step) {
      samples.push({ x, z, heading, curvature, speedLimit: cornerLimit });
      const ds = Math.min(step, length - d);
      const mid = heading + (curvature * ds) / 2;
      x += Math.sin(mid) * ds;
      z += Math.cos(mid) * ds;
      heading += curvature * ds;
    }
    segmentStartM += length;
  }

  // Lower each point's limit so the car can always brake for what's ahead.
  // Two backward passes handle the wrap from the last corner to the first.
  const n = samples.length;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const next = samples[(i + 1) % n].speedLimit;
      const reachable = Math.sqrt(next * next + 2 * limits.brakeDecel * step);
      samples[i].speedLimit = Math.min(samples[i].speedLimit, reachable);
    }
  }

  const length = n * step;
  return {
    length,
    samples,
    corners,
    at(distance) {
      const wrapped = ((distance % length) + length) % length;
      return samples[Math.floor(wrapped / step) % n];
    },
  };
}
