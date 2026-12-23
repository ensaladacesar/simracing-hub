import { CarSim, DEFAULT_CAR, type CarState } from './car-sim';
import type { Fault } from './faults';
import { buildTrack, type Track } from './track';

const dt = 1 / 60;
const BRAKE_THRESHOLD = 0.1;

/** Drives until lap 2 completes and returns only that lap's samples, so the
 * standing-start transient of lap 1 doesn't affect the comparison. */
function driveSecondLap(faults: Fault[] = []): { track: Track; lap: CarState[] } {
  const track = buildTrack();
  const sim = new CarSim(track, DEFAULT_CAR, undefined, faults);
  const states: CarState[] = [];
  while (states.length === 0 || states[states.length - 1].lapNumber < 3) {
    states.push(structuredClone(sim.step(dt)));
  }
  return { track, lap: states.filter((s) => s.lapNumber === 2) };
}

function nearestByDistance(lap: CarState[], distanceM: number): CarState {
  return lap.reduce((best, s) =>
    Math.abs(s.distanceM - distanceM) < Math.abs(best.distanceM - distanceM)
      ? s
      : best,
  );
}

/** First point, scanning forward from `fromM` up to `toM`, where braking begins. */
function brakeOnset(lap: CarState[], fromM: number, toM: number): number {
  const sample = lap.find(
    (s) => s.distanceM >= fromM && s.distanceM <= toM && s.brake > BRAKE_THRESHOLD,
  );
  if (!sample) throw new Error('car never braked in the expected window');
  return sample.distanceM;
}

describe('CarSim faults', () => {
  it('late-brake delays the brake point for the targeted corner only', () => {
    const CORNER = 3;
    const { track, lap: baseline } = driveSecondLap();
    const { lap: faulty } = driveSecondLap([
      { kind: 'late-brake', corner: CORNER, meters: 15 },
    ]);
    const lapOffset = track.length; // lap 2 samples live in [length, 2*length)

    track.corners.forEach((corner, i) => {
      const fromM = corner.startM - 250 + lapOffset;
      const toM = corner.endM + lapOffset;
      const delta =
        brakeOnset(faulty, fromM, toM) - brakeOnset(baseline, fromM, toM);
      if (i === CORNER - 1) {
        expect(delta).toBeGreaterThan(10);
        expect(delta).toBeLessThan(20);
      } else {
        expect(Math.abs(delta)).toBeLessThan(3);
      }
    });
  });

  it('timid-exit lowers the exit speed for the targeted corner only', () => {
    const CORNER = 1;
    const EXIT_OFFSET_M = 20;
    const { track, lap: baseline } = driveSecondLap();
    const { lap: faulty } = driveSecondLap([
      { kind: 'timid-exit', corner: CORNER, meters: 20 },
    ]);
    const lapOffset = track.length;

    track.corners.forEach((corner, i) => {
      const exitAtM = corner.endM + EXIT_OFFSET_M + lapOffset;
      const baseExit = nearestByDistance(baseline, exitAtM).speedMps;
      const faultExit = nearestByDistance(faulty, exitAtM).speedMps;
      if (i === CORNER - 1) {
        expect(faultExit).toBeLessThan(baseExit - 1.5);
      } else {
        expect(Math.abs(faultExit - baseExit)).toBeLessThan(1);
      }
    });
  });
});
