import { parseForza } from '@simracing/parsers';
import { CarSim, DEFAULT_CAR } from './car-sim';
import { encodeForza } from './forza-encoder';
import { buildTrack } from './track';

describe('encodeForza', () => {
  const sim = new CarSim(buildTrack());
  for (let i = 0; i < 60 * 30; i++) sim.step(1 / 60);
  const state = sim.state;

  it.each(['forza-horizon', 'forza-motorsport'] as const)(
    'round-trips through the %s parser',
    (game) => {
      const result = parseForza(encodeForza(game, state, DEFAULT_CAR), {
        receivedAt: 0,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const f = result.frame;
      expect(f.game).toBe(game);
      expect(f.isRaceOn).toBe(true);
      expect(f.rpm).toBeCloseTo(state.rpm, 0);
      expect(f.speedMps).toBeCloseTo(state.speedMps, 3);
      expect(f.gear).toBe(state.gear);
      expect(f.throttle).toBeCloseTo(state.throttle, 2);
      expect(f.brake).toBeCloseTo(state.brake, 2);
      expect(f.steer).toBeCloseTo(state.steer, 1);
      expect(f.lapNumber).toBe(state.lapNumber);
      expect(f.currentLapS).toBeCloseTo(state.currentLapS, 3);
      expect(f.tires?.fl.tempC).toBeCloseTo(state.tireTempC.fl, 3);
      expect(f.position?.x).toBeCloseTo(state.position.x, 3);
      expect(f.accel?.x).toBeCloseTo(state.accel.x, 3);
    },
  );
});
