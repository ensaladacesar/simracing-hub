import {
  brakeTempBand,
  slipState,
  formatDeltaS,
  formatGear,
  formatLapTime,
  percent,
  speedKmh,
  tireTempBand,
} from './format';

describe('format', () => {
  it('formats gears', () => {
    expect(formatGear(-1)).toBe('R');
    expect(formatGear(0)).toBe('N');
    expect(formatGear(4)).toBe('4');
    expect(formatGear(undefined)).toBe('–');
  });

  it('formats lap times', () => {
    expect(formatLapTime(83.4567)).toBe('1:23.457');
    expect(formatLapTime(59.9999)).toBe('1:00.000');
    expect(formatLapTime(5.05)).toBe('0:05.050');
    expect(formatLapTime(0)).toBe('–:––.–––');
    expect(formatLapTime(undefined)).toBe('–:––.–––');
  });

  it('formats lap time deltas', () => {
    expect(formatDeltaS(0.123)).toBe('+0.12s');
    expect(formatDeltaS(-0.08)).toBe('−0.08s');
    expect(formatDeltaS(0)).toBe('0.00s');
    expect(formatDeltaS(null)).toBe('–');
    expect(formatDeltaS(undefined)).toBe('–');
  });

  it('converts speed and percentages', () => {
    expect(speedKmh(10)).toBeCloseTo(36);
    expect(speedKmh(undefined)).toBe(0);
    expect(percent(0.456)).toBe(46);
    expect(percent(1.2)).toBe(100);
    expect(percent(undefined)).toBe(0);
  });

  it('bands tire temperatures', () => {
    expect(tireTempBand(undefined)).toBe('none');
    expect(tireTempBand(40)).toBe('cold');
    expect(tireTempBand(70)).toBe('cool');
    expect(tireTempBand(90)).toBe('optimal');
    expect(tireTempBand(110)).toBe('warm');
    expect(tireTempBand(130)).toBe('hot');
  });

  it('bands brake temperatures and classifies wheel slip', () => {
    expect(brakeTempBand(undefined)).toBe('none');
    expect(brakeTempBand(100)).toBe('cold');
    expect(brakeTempBand(400)).toBe('optimal');
    expect(brakeTempBand(700)).toBe('warm');
    expect(brakeTempBand(900)).toBe('hot');
    expect(slipState(undefined)).toBeNull();
    expect(slipState(0.05)).toBeNull();
    expect(slipState(0.3)).toBe('spin');
    expect(slipState(-0.5)).toBe('lock');
  });
});
