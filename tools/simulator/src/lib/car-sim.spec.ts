import { CarSim, DEFAULT_CAR, type CarState } from './car-sim';
import { buildTrack } from './track';

describe('CarSim', () => {
  const dt = 1 / 60;

  function drive(seconds: number): CarState[] {
    const sim = new CarSim(buildTrack());
    const states: CarState[] = [];
    for (let t = 0; t < seconds; t += dt) {
      states.push(structuredClone(sim.step(dt)));
    }
    return states;
  }

  const states = drive(200);

  it('completes laps with consistent, plausible times', () => {
    const last = states[states.length - 1];
    expect(last.lapNumber).toBeGreaterThanOrEqual(3);
    expect(last.lastLapS).toBeGreaterThan(40);
    expect(last.lastLapS).toBeLessThan(90);
    // Laps vary a little from one to the next.
    expect(last.lastLapS).toBeLessThan((last.bestLapS ?? 0) * 1.05);
    expect(last.fuelNorm).toBeLessThan(1);
  });

  it('uses the gearbox and stays within the rev range', () => {
    const gears = new Set(states.map((s) => s.gear));
    expect(gears.size).toBeGreaterThanOrEqual(4);
    // Plain comparisons: one expect per state would be ~12,000 calls.
    const rpms = states.map((s) => s.rpm);
    expect(Math.min(...rpms)).toBeGreaterThanOrEqual(DEFAULT_CAR.rpmIdle);
    expect(Math.max(...rpms)).toBeLessThanOrEqual(DEFAULT_CAR.rpmMax);
  });

  it('produces pedals, steering and g-forces in range', () => {
    expect(states.some((s) => s.throttle === 1)).toBe(true);
    expect(states.some((s) => s.brake > 0.5)).toBe(true);
    expect(states.some((s) => s.steer > 0)).toBe(true);
    expect(states.some((s) => Math.abs(s.accel.x) > 10)).toBe(true);
    const temps = states.flatMap((s) => Object.values(s.tireTempC));
    expect(states.filter((s) => s.throttle * s.brake !== 0)).toEqual([]);
    expect(
      Math.max(...states.map((s) => Math.abs(s.steer))),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.max(...states.map((s) => Math.abs(s.accel.x))),
    ).toBeLessThanOrEqual(14.5);
    expect(Math.min(...temps)).toBeGreaterThan(29);
    expect(Math.max(...temps)).toBeLessThan(130);
  });
});
