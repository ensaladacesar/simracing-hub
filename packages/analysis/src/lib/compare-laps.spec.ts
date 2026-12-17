import { buildTrack, CarSim, type CarState } from '@simracing/simulator';
import { compareLaps, type CompareSample } from './compare-laps';

describe('compareLaps', () => {
  describe('with synthetic laps of a known time difference', () => {
    /** Constant-speed lap: time = distance / speedMps, brake never pressed. */
    function constantSpeedLap(
      speedMps: number,
      lengthM: number,
      stepM: number,
    ): CompareSample[] {
      const samples: CompareSample[] = [];
      for (let d = 0; d <= lengthM; d += stepM) {
        samples.push({
          lapDistanceM: d,
          lapTimeS: d / speedMps,
          speedMps,
          steer: 0,
          accelLat: 0,
          brake: 0,
        });
      }
      return samples;
    }

    it('matches the known total time difference within 50 ms', () => {
      const lap = constantSpeedLap(10, 1000, 10); // 100 s flat
      const reference = constantSpeedLap(10.5, 1000, 10); // ~95.24 s flat
      const result = compareLaps(lap, reference);
      const expectedDeltaS = 1000 / 10 - 1000 / 10.5;
      expect(
        Math.abs(result.deltaTotalS - expectedDeltaS),
      ).toBeLessThanOrEqual(0.05);
    });

    it('reports zero delta for identical laps', () => {
      const lap = constantSpeedLap(10, 1000, 10);
      const reference = constantSpeedLap(10, 1000, 10);
      const result = compareLaps(lap, reference);
      expect(result.deltaTotalS).toBeCloseTo(0, 5);
      expect(result.deltaByDistance.every((d) => d.deltaS === 0)).toBe(true);
    });
  });

  describe('with two simulated laps of the default track', () => {
    function driveTwoLaps(): {
      lap1: CarState[];
      lap2: CarState[];
      lap1TimeS: number;
      lap2TimeS: number;
    } {
      const track = buildTrack();
      const sim = new CarSim(track);
      const dt = 1 / 60;
      const byLap = new Map<number, CarState[]>();
      // `lastLapS` lands on the first sample of the *next* lap, so a lap's
      // own array never sees its own completion time — track it here instead.
      const completedLapTimes = new Map<number, number>();
      let prevLapNumber = 1;
      for (let t = 0; t < 180; t += dt) {
        const state = structuredClone(sim.step(dt));
        if (state.lapNumber !== prevLapNumber) {
          completedLapTimes.set(prevLapNumber, state.lastLapS as number);
          prevLapNumber = state.lapNumber;
        }
        if (state.lapNumber > 2) break;
        const states = byLap.get(state.lapNumber) ?? [];
        states.push(state);
        byLap.set(state.lapNumber, states);
      }
      return {
        lap1: byLap.get(1) ?? [],
        lap2: byLap.get(2) ?? [],
        lap1TimeS: completedLapTimes.get(1) as number,
        lap2TimeS: completedLapTimes.get(2) as number,
      };
    }

    function toSamples(states: CarState[], lapLengthM: number): CompareSample[] {
      const lapStartM = states[0].distanceM - (states[0].distanceM % lapLengthM);
      return states.map((s) => ({
        lapDistanceM: s.distanceM - lapStartM,
        lapTimeS: s.currentLapS,
        speedMps: s.speedMps,
        steer: s.steer,
        accelLat: s.accel.x,
        brake: s.brake,
      }));
    }

    const track = buildTrack();
    const { lap1, lap2, lap1TimeS, lap2TimeS } = driveTwoLaps();
    const lapSamples = toSamples(lap2, track.length);
    const refSamples = toSamples(lap1, track.length);
    const result = compareLaps(lapSamples, refSamples);

    it('finds the same 4 corners compareLaps detects on its own', () => {
      expect(result.corners.length).toBe(4);
    });

    it('matches the two laps actual time difference within 100 ms', () => {
      const expectedDeltaS = lap2TimeS - lap1TimeS;
      expect(
        Math.abs(result.deltaTotalS - expectedDeltaS),
      ).toBeLessThanOrEqual(0.1);
    });

    it('gives every corner a defined speed and time delta', () => {
      for (const c of result.corners) {
        expect(Number.isFinite(c.minSpeedMps)).toBe(true);
        expect(Number.isFinite(c.refMinSpeedMps)).toBe(true);
        expect(Number.isFinite(c.exitSpeedMps)).toBe(true);
        expect(Number.isFinite(c.refExitSpeedMps)).toBe(true);
        expect(Number.isFinite(c.timeDeltaS)).toBe(true);
      }
    });
  });
});
