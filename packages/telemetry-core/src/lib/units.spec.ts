import {
  barToKpa,
  celsiusToFahrenheit,
  clamp,
  degToRad,
  fahrenheitToCelsius,
  kmhToMps,
  kpaToBar,
  kpaToPsi,
  mphToMps,
  mpsToKmh,
  mpsToMph,
  msToSeconds,
  normalizeSigned,
  normalizeUnsigned,
  psiToKpa,
  radToDeg,
  secondsToMs,
} from './units';

describe('units', () => {
  it('converts speeds', () => {
    expect(kmhToMps(36)).toBeCloseTo(10);
    expect(mpsToKmh(10)).toBeCloseTo(36);
    expect(mphToMps(60)).toBeCloseTo(26.8224, 4);
    expect(mpsToMph(26.8224)).toBeCloseTo(60, 4);
  });

  it('converts temperatures', () => {
    expect(fahrenheitToCelsius(32)).toBeCloseTo(0);
    expect(fahrenheitToCelsius(212)).toBeCloseTo(100);
    expect(fahrenheitToCelsius(-40)).toBeCloseTo(-40);
    expect(celsiusToFahrenheit(100)).toBeCloseTo(212);
  });

  it('converts pressures', () => {
    expect(psiToKpa(1)).toBeCloseTo(6.894757, 6);
    expect(psiToKpa(30)).toBeCloseTo(206.8427, 4);
    expect(kpaToPsi(psiToKpa(27.5))).toBeCloseTo(27.5);
    expect(barToKpa(2.1)).toBeCloseTo(210);
    expect(kpaToBar(210)).toBeCloseTo(2.1);
  });

  it('converts angles', () => {
    expect(degToRad(180)).toBeCloseTo(Math.PI);
    expect(radToDeg(Math.PI / 2)).toBeCloseTo(90);
  });

  it('converts times', () => {
    expect(msToSeconds(83_456)).toBeCloseTo(83.456);
    expect(secondsToMs(1.5)).toBe(1500);
  });

  it('clamps and normalizes', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(normalizeUnsigned(255, 255)).toBe(1);
    expect(normalizeUnsigned(0, 255)).toBe(0);
    expect(normalizeUnsigned(51, 255)).toBeCloseTo(0.2);
    expect(normalizeSigned(-127, 127)).toBe(-1);
    expect(normalizeSigned(-128, 127)).toBe(-1);
    expect(normalizeSigned(0, 127)).toBe(0);
  });
});
