import { createF1Parser } from '@simracing/parsers';
import { CarSim, DEFAULT_CAR } from './car-sim';
import { encodeF1Packets } from './f1-encoder';
import { buildTrack } from './track';

describe('F1 encoder', () => {
  it('round-trips a cornering car through the F1 parser', () => {
    const track = buildTrack();
    const sim = new CarSim(track);
    let state = sim.step(1 / 60);
    for (let i = 0; i < 60 * 60 && Math.abs(state.accel.x) < 5; i++) {
      state = sim.step(1 / 60);
    }
    expect(Math.abs(state.accel.x)).toBeGreaterThan(5);

    const parse = createF1Parser();
    const results = encodeF1Packets(
      state,
      DEFAULT_CAR,
      track.length,
      77,
      true,
    ).map((p) => parse(p, { receivedAt: 0 }));
    // Session, damage, motion, lap and status update state; telemetry is the frame.
    expect(
      results.slice(0, -1).every((r) => !r.ok && r.reason === 'control-packet'),
    ).toBe(true);
    const last = results[results.length - 1];
    expect(last.ok).toBe(true);
    if (!last.ok) return;
    const f = last.frame;
    expect(f).toMatchObject({
      game: 'f1',
      gameSessionId: '77',
      trackId: '7',
      gear: state.gear,
      lapNumber: state.lapNumber,
      rpmMax: DEFAULT_CAR.rpmMax,
    });
    expect(f.speedMps).toBeCloseTo(state.speedMps, 0);
    expect(f.rpm).toBeCloseTo(state.rpm, -1);
    expect(f.accel?.x).toBeCloseTo(state.accel.x, 3);
    expect(f.velocity?.z).toBeCloseTo(state.speedMps, 1);
    expect(f.lapDistanceM).toBeCloseTo(state.distanceM, 1);
    expect(f.tires?.fl.pressureKpa).toBeCloseTo(160, 3);
    expect(f.fuelNorm).toBeCloseTo(state.fuelNorm, 5);
  });
});
