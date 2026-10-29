/** Unit conversions into (and out of) the system's normalized units. */

const KMH_PER_MPS = 3.6;
const MPH_PER_MPS = 3600 / 1609.344;
const KPA_PER_PSI = 6.894757293168361;
const KPA_PER_BAR = 100;

export const kmhToMps = (kmh: number): number => kmh / KMH_PER_MPS;
export const mpsToKmh = (mps: number): number => mps * KMH_PER_MPS;
export const mphToMps = (mph: number): number => mph / MPH_PER_MPS;
export const mpsToMph = (mps: number): number => mps * MPH_PER_MPS;

export const fahrenheitToCelsius = (f: number): number => ((f - 32) * 5) / 9;
export const celsiusToFahrenheit = (c: number): number => (c * 9) / 5 + 32;

export const psiToKpa = (psi: number): number => psi * KPA_PER_PSI;
export const kpaToPsi = (kpa: number): number => kpa / KPA_PER_PSI;
export const barToKpa = (bar: number): number => bar * KPA_PER_BAR;
export const kpaToBar = (kpa: number): number => kpa / KPA_PER_BAR;

export const degToRad = (deg: number): number => (deg * Math.PI) / 180;
export const radToDeg = (rad: number): number => (rad * 180) / Math.PI;

export const msToSeconds = (ms: number): number => ms / 1000;
export const secondsToMs = (s: number): number => s * 1000;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Maps an unsigned raw value in [0, max] to [0, 1]. */
export function normalizeUnsigned(raw: number, max: number): number {
  return clamp(raw / max, 0, 1);
}

/** Maps a signed raw value in [-max, max] to [-1, 1]. */
export function normalizeSigned(raw: number, max: number): number {
  return clamp(raw / max, -1, 1);
}
