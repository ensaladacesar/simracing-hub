import { createThrottle } from './throttle';

describe('createThrottle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('emits the first value immediately and the latest one per interval', () => {
    const emitted: number[] = [];
    const throttle = createThrottle<number>(100, (v) => emitted.push(v));

    throttle.push(1);
    expect(emitted).toEqual([1]);

    vi.advanceTimersByTime(10);
    throttle.push(2);
    throttle.push(3);
    expect(emitted).toEqual([1]);

    vi.advanceTimersByTime(90);
    expect(emitted).toEqual([1, 3]);

    vi.advanceTimersByTime(500);
    expect(emitted).toEqual([1, 3]);
    throttle.push(4);
    expect(emitted).toEqual([1, 3, 4]);
  });

  it('caps the rate under a steady 60 Hz input', () => {
    let count = 0;
    const throttle = createThrottle<number>(1000 / 20, () => count++);
    for (let i = 0; i < 60; i++) {
      throttle.push(i);
      vi.advanceTimersByTime(1000 / 60);
    }
    expect(count).toBeGreaterThanOrEqual(19);
    expect(count).toBeLessThanOrEqual(21);
  });

  it('drops pending values on dispose', () => {
    const emitted: number[] = [];
    const throttle = createThrottle<number>(100, (v) => emitted.push(v));
    throttle.push(1);
    throttle.push(2);
    throttle.dispose();
    vi.advanceTimersByTime(200);
    expect(emitted).toEqual([1]);
  });
});
