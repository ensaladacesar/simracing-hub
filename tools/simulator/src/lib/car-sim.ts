import type { Corner, PerCorner } from '@simracing/telemetry-core';
import { DEFAULT_LIMITS, type GripLimits, type Track } from './track';

/**
 * A simple, deterministic car driving laps of a Track. Not physics: it follows
 * the track's speed limit with bounded acceleration and braking, which is
 * enough to produce believable pedals, gears, rpm, g-forces and lap times.
 * Values are in the system's normalized units (m/s, rad, °C, s).
 */

export interface CarSpec {
  rpmIdle: number;
  rpmMax: number;
  upshiftRpm: number;
  downshiftRpm: number;
  gearRatios: number[];
  finalDrive: number;
  wheelRadius: number;
  wheelbase: number;
  maxSteerAngle: number;
  /** Peak acceleration at zero speed, m/s². */
  maxAccel: number;
  /** Fuel used per lap, 0..1. */
  fuelPerLap: number;
}

export const DEFAULT_CAR: CarSpec = {
  rpmIdle: 900,
  rpmMax: 8000,
  upshiftRpm: 7600,
  downshiftRpm: 3800,
  gearRatios: [3.2, 2.3, 1.75, 1.4, 1.15, 0.95],
  finalDrive: 3.7,
  wheelRadius: 0.33,
  wheelbase: 2.6,
  maxSteerAngle: 0.5,
  maxAccel: 9,
  fuelPerLap: 0.03,
};

export interface CarState {
  timeS: number;
  speedMps: number;
  rpm: number;
  gear: number;
  throttle: number;
  brake: number;
  steer: number;
  /** Local space: x = right, y = up, z = forward (m/s²). */
  accel: { x: number; y: number; z: number };
  yawRate: number;
  heading: number;
  position: { x: number; y: number; z: number };
  distanceM: number;
  /** 1-based. */
  lapNumber: number;
  currentLapS: number;
  lastLapS?: number;
  bestLapS?: number;
  fuelNorm: number;
  tireTempC: PerCorner<number>;
  suspensionNorm: PerCorner<number>;
}

const AMBIENT_TIRE_C = 30;
const CORNERS: Corner[] = ['fl', 'fr', 'rl', 'rr'];

export class CarSim {
  readonly state: CarState;

  constructor(
    private readonly track: Track,
    private readonly car: CarSpec = DEFAULT_CAR,
    private readonly limits: GripLimits = DEFAULT_LIMITS,
  ) {
    const start = track.at(0);
    this.state = {
      timeS: 0,
      speedMps: 0,
      rpm: car.rpmIdle,
      gear: 1,
      throttle: 0,
      brake: 0,
      steer: 0,
      accel: { x: 0, y: 0, z: 0 },
      yawRate: 0,
      heading: start.heading,
      position: { x: start.x, y: 0, z: start.z },
      distanceM: 0,
      lapNumber: 1,
      currentLapS: 0,
      fuelNorm: 1,
      tireTempC: { fl: 60, fr: 60, rl: 60, rr: 60 },
      suspensionNorm: { fl: 0.5, fr: 0.5, rl: 0.5, rr: 0.5 },
    };
  }

  step(dt: number): CarState {
    const s = this.state;
    const { car, limits } = this;
    const here = this.track.at(s.distanceM);
    const ahead = this.track.at(s.distanceM + s.speedMps * dt);

    // Longitudinal: chase the speed limit with bounded accel and braking.
    const accelAvailable = car.maxAccel * (1 - s.speedMps / limits.topSpeed);
    const target = ahead.speedLimit * lapPace(s.lapNumber);
    const wanted = (target - s.speedMps) / dt;
    const longAccel = Math.max(
      -limits.brakeDecel,
      Math.min(accelAvailable, wanted),
    );
    s.throttle =
      longAccel > 0
        ? Math.min(1, longAccel / Math.max(accelAvailable, 0.1))
        : 0;
    s.brake = longAccel < 0 ? Math.min(1, -longAccel / limits.brakeDecel) : 0;
    s.speedMps = Math.max(0, s.speedMps + longAccel * dt);

    // Lateral and steering from the track's curvature.
    const latAccel = s.speedMps * s.speedMps * here.curvature;
    s.accel = { x: latAccel, y: 0, z: longAccel };
    s.yawRate = s.speedMps * here.curvature;
    s.steer = Math.max(
      -1,
      Math.min(
        1,
        Math.atan(car.wheelbase * here.curvature) / car.maxSteerAngle,
      ),
    );

    this.shiftAndRev();
    this.advance(s.speedMps * dt, dt);
    this.updateTires(dt);

    s.suspensionNorm = {
      fl: clamp01(0.5 + latAccel / 60 + longAccel / 80),
      fr: clamp01(0.5 - latAccel / 60 + longAccel / 80),
      rl: clamp01(0.5 + latAccel / 60 - longAccel / 80),
      rr: clamp01(0.5 - latAccel / 60 - longAccel / 80),
    };
    return s;
  }

  private shiftAndRev(): void {
    const s = this.state;
    const { car } = this;
    const rpmFor = (gear: number) =>
      ((s.speedMps / car.wheelRadius) *
        car.gearRatios[gear - 1] *
        car.finalDrive *
        60) /
      (2 * Math.PI);

    if (rpmFor(s.gear) > car.upshiftRpm && s.gear < car.gearRatios.length) {
      s.gear++;
    } else if (rpmFor(s.gear) < car.downshiftRpm && s.gear > 1) {
      s.gear--;
    }
    s.rpm = Math.min(car.rpmMax, Math.max(car.rpmIdle, rpmFor(s.gear)));
  }

  private advance(ds: number, dt: number): void {
    const s = this.state;
    const lapBefore = Math.floor(s.distanceM / this.track.length);
    s.distanceM += ds;
    s.timeS += dt;
    s.currentLapS += dt;

    if (Math.floor(s.distanceM / this.track.length) > lapBefore) {
      s.lastLapS = s.currentLapS;
      s.bestLapS = Math.min(s.bestLapS ?? Infinity, s.currentLapS);
      s.currentLapS = 0;
      s.lapNumber++;
      s.fuelNorm = Math.max(0, s.fuelNorm - this.car.fuelPerLap);
    }

    const at = this.track.at(s.distanceM);
    s.position = { x: at.x, y: 0, z: at.z };
    s.heading = at.heading;
  }

  private updateTires(dt: number): void {
    const s = this.state;
    // Right turns (positive lateral accel) load the left tires, and so on.
    const load: PerCorner<number> = {
      fl: Math.max(0, s.accel.x) + Math.max(0, -s.accel.z) * 0.6,
      fr: Math.max(0, -s.accel.x) + Math.max(0, -s.accel.z) * 0.6,
      rl: Math.max(0, s.accel.x) * 0.8 + Math.max(0, s.accel.z) * 0.5,
      rr: Math.max(0, -s.accel.x) * 0.8 + Math.max(0, s.accel.z) * 0.5,
    };
    for (const corner of CORNERS) {
      const target = 75 + load[corner] * 3;
      const rate = s.tireTempC[corner] < target ? 0.15 : 0.05;
      s.tireTempC[corner] += (target - s.tireTempC[corner]) * rate * dt;
      s.tireTempC[corner] = Math.max(AMBIENT_TIRE_C, s.tireTempC[corner]);
    }
  }
}

/**
 * Deterministic per-lap pace between 97% and 100% of the limit, so laps
 * differ a little (useful for lap comparison) but runs are reproducible.
 */
function lapPace(lap: number): number {
  const noise = Math.sin(lap * 12.9898) * 43758.5453;
  return 0.97 + 0.03 * (noise - Math.floor(noise));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
