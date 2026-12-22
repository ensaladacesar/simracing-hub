import { mpsToKmh } from '@simracing/telemetry-core';

/** -1 = R, 0 = N, otherwise the gear number. */
export function formatGear(gear: number | undefined): string {
  if (gear === undefined) return '–';
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  return String(gear);
}

/** m:ss.mmm, or a dash when there is no time. */
export function formatLapTime(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return '–:––.–––';
  }
  const totalMs = Math.round(seconds * 1000);
  const minutes = Math.floor(totalMs / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${minutes}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/** "+0.12s" lost, "−0.08s" gained, or a dash when there is nothing to show. */
export function formatDeltaS(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '–';
  }
  const sign = seconds > 0 ? '+' : seconds < 0 ? '−' : '';
  return `${sign}${Math.abs(seconds).toFixed(2)}s`;
}

export function speedKmh(speedMps: number | undefined): number {
  return speedMps === undefined ? 0 : Math.max(0, mpsToKmh(speedMps));
}

export type TempBand = 'none' | 'cold' | 'cool' | 'optimal' | 'warm' | 'hot';

/**
 * Generic racing tire bands in °C. Real windows depend on the compound;
 * these are a reasonable default until per-game tuning exists.
 */
export function tireTempBand(tempC: number | undefined): TempBand {
  if (tempC === undefined) return 'none';
  if (tempC < 60) return 'cold';
  if (tempC < 75) return 'cool';
  if (tempC <= 100) return 'optimal';
  if (tempC <= 115) return 'warm';
  return 'hot';
}

/** Generic brake disc bands in °C (race pads work roughly 150-650 °C). */
export function brakeTempBand(tempC: number | undefined): TempBand {
  if (tempC === undefined) return 'none';
  if (tempC < 150) return 'cold';
  if (tempC <= 650) return 'optimal';
  if (tempC <= 850) return 'warm';
  return 'hot';
}

/** Wheelspin beyond this slip, locking below the negative threshold. */
export const SPIN_SLIP = 0.15;
export const LOCK_SLIP = -0.3;

export function slipState(slip: number | undefined): 'spin' | 'lock' | null {
  if (slip === undefined) return null;
  if (slip > SPIN_SLIP) return 'spin';
  if (slip < LOCK_SLIP) return 'lock';
  return null;
}

export function percent(norm: number | undefined): number {
  return Math.round(Math.max(0, Math.min(1, norm ?? 0)) * 100);
}
