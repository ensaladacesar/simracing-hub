import { buildDialSeries, niceMax } from '../gauges/gauge-options';
import { gToSvg, toGPoint } from './g-force';
import { shiftLightState, shiftLightsFromFraction } from './shift-lights';
import { suspensionPercent } from './wheels';

describe('shiftLightState', () => {
  it('is off below the start and fills up towards the shift point', () => {
    expect(shiftLightState(5000, 8000, 12)).toEqual({ lit: 0, flash: false });
    expect(shiftLightState(6800, 8000, 12).lit).toBe(6);
    expect(shiftLightState(7500, 8000, 12).lit).toBe(12);
  });

  it('flashes at the shift point', () => {
    expect(shiftLightState(7700, 8000, 12)).toEqual({ lit: 12, flash: true });
  });

  it('handles a missing max rpm', () => {
    expect(shiftLightState(5000, 0, 12)).toEqual({ lit: 0, flash: false });
  });
});

describe('g-force mapping', () => {
  it('converts m/s² to g', () => {
    const p = toGPoint({ x: 9.80665, y: 0, z: -19.6133 });
    expect(p.lat).toBeCloseTo(1);
    expect(p.long).toBeCloseTo(-2);
  });

  it('puts acceleration up, braking down and clamps at 3 g', () => {
    expect(gToSvg({ lat: 0, long: 1 }).y).toBeCloseTo(-30);
    expect(gToSvg({ lat: 0, long: -1 }).y).toBeCloseTo(30);
    expect(gToSvg({ lat: 5, long: 0 }).x).toBeCloseTo(90);
  });
});

describe('dial options', () => {
  it('rounds the scale up', () => {
    expect(niceMax(7200, 1000)).toBe(8000);
    expect(niceMax(8000, 1000)).toBe(8000);
    expect(niceMax(0, 1000)).toBe(1000);
  });

  it('builds a red zone from redFrom', () => {
    const series = buildDialSeries({
      max: 8000,
      divisions: 8,
      redFrom: 7200,
      unit: 'rpm',
    });
    expect(series.axisLine?.lineStyle?.color).toEqual([
      [0.9, expect.any(String)],
      [1, expect.any(String)],
    ]);
    expect(series.animation).toBe(false);
  });
});

describe('shiftLightsFromFraction (game shift point)', () => {
  it('fills with the fraction and flashes at the shift point', () => {
    expect(shiftLightsFromFraction(0, 12)).toEqual({ lit: 0, flash: false });
    expect(shiftLightsFromFraction(0.5, 12)).toEqual({ lit: 6, flash: false });
    expect(shiftLightsFromFraction(1, 12)).toEqual({ lit: 12, flash: true });
  });
});

describe('suspensionPercent', () => {
  it('uses normalised travel as is', () => {
    expect(suspensionPercent({ travelNorm: 0.25 }, undefined)).toBe(25);
  });

  it('scales metres to the range seen so far', () => {
    const range = { min: -0.05, max: 0.05 };
    expect(suspensionPercent({ travelM: 0 }, range)).toBe(50);
    expect(suspensionPercent({ travelM: 0.05 }, range)).toBe(100);
  });

  it('waits for a usable range', () => {
    expect(
      suspensionPercent({ travelM: 0.01 }, { min: 0.01, max: 0.012 }),
    ).toBeUndefined();
    expect(suspensionPercent(undefined, undefined)).toBeUndefined();
  });
});
