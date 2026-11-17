import { holdGearThroughShift, type GearDisplayState } from './gear-display';

/** Feeds [gear, speed m/s, time ms] samples and returns what is shown. */
function run(
  samples: [number | undefined, number, number][],
): (number | undefined)[] {
  let state: GearDisplayState | undefined;
  return samples.map(([gear, speed, at]) => {
    state = holdGearThroughShift(state, gear, speed, at);
    return state.shown;
  });
}

describe('holdGearThroughShift', () => {
  it('hides the brief neutral of an upshift', () => {
    expect(
      run([
        [3, 30, 0],
        [0, 30, 16],
        [0, 30, 100],
        [4, 30, 150],
      ]),
    ).toEqual([3, 3, 3, 4]);
  });

  it('shows neutral once it lasts longer than a shift', () => {
    expect(
      run([
        [3, 30, 0],
        [0, 30, 16],
        [0, 30, 200],
        [0, 30, 400],
      ]),
    ).toEqual([3, 3, 3, 0]);
  });

  it('shows neutral immediately at rest', () => {
    expect(
      run([
        [1, 0.5, 0],
        [0, 0.2, 16],
      ]),
    ).toEqual([1, 0]);
  });

  it('holds reverse through a brief neutral while rolling back', () => {
    expect(
      run([
        [-1, 3, 0],
        [0, 3, 50],
        [1, 0, 200],
      ]),
    ).toEqual([-1, -1, 1]);
  });

  it('times each neutral on its own', () => {
    expect(
      run([
        [2, 20, 0],
        [0, 20, 10],
        [3, 20, 200],
        [0, 25, 1000],
        [0, 25, 1200],
        [4, 25, 1250],
      ]),
    ).toEqual([2, 2, 3, 3, 3, 4]);
  });

  it('shows nothing without a gear', () => {
    expect(run([[undefined, 10, 0]])).toEqual([undefined]);
  });
});
