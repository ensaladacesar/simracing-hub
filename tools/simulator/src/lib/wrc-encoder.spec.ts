import { createWrcParser } from '@simracing/parsers';
import { CarSim, DEFAULT_CAR } from './car-sim';
import { buildTrack } from './track';
import { encodeWrcEnd, encodeWrcStart, encodeWrcUpdate } from './wrc-encoder';

describe('WRC encoder', () => {
  const track = buildTrack();
  const stage = { vehicleId: 7, routeId: 12, lengthM: track.length };
  const ctx = { receivedAt: 0 };

  it('round-trips a cornering car through the WRC parser', () => {
    const sim = new CarSim(track);
    // Drive until the car is cornering hard, so lateral g is non-zero.
    let state = sim.step(1 / 60);
    for (let i = 0; i < 60 * 60 && Math.abs(state.accel.x) < 5; i++) {
      state = sim.step(1 / 60);
    }
    expect(Math.abs(state.accel.x)).toBeGreaterThan(5);

    const parse = createWrcParser();
    parse(encodeWrcStart(1, stage), ctx);
    const result = parse(encodeWrcUpdate(2, stage, state, DEFAULT_CAR), ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const f = result.frame;
    expect(f).toMatchObject({ game: 'ea-wrc', carId: '7', trackId: '12' });
    expect(f.speedMps).toBeCloseTo(state.speedMps, 3);
    expect(f.gear).toBe(state.gear);
    expect(f.accel?.x).toBeCloseTo(state.accel.x, 3);
    expect(f.accel?.z).toBeCloseTo(state.accel.z, 3);
    expect(f.velocity?.z).toBeCloseTo(state.speedMps, 3);
    expect(f.position?.x).toBeCloseTo(state.position.x, 2);
    expect(f.position?.z).toBeCloseTo(state.position.z, 2);
    expect(f.yaw).toBeCloseTo(state.heading, 4);
    expect(f.distanceM).toBeCloseTo(state.distanceM, 3);
    // Structure v2 extras.
    expect(f.wheels?.fl?.brakeTempC).toBeGreaterThan(200);
    expect(f.wheels?.fr?.slip).toBeCloseTo(0, 3);
    expect(f.suspension?.fl?.travelM).toBeDefined();
    expect(f.shiftLights?.rpmEnd).toBe(DEFAULT_CAR.upshiftRpm);
  });

  it('turns a finished stage into lap 2 with the stage time', () => {
    const parse = createWrcParser();
    parse(encodeWrcStart(1, stage), ctx);
    const end = parse(encodeWrcEnd(2, stage, 61.25, stage.lengthM), ctx);
    expect(end.ok && end.frame).toMatchObject({
      lapNumber: 2,
      lastLapS: 61.25,
    });
  });
});
