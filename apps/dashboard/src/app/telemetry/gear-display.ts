/**
 * Games report neutral for an instant during every shift (Forza: "3, N, 4").
 * For display only, keep showing the previous gear while that neutral is
 * short and the car is moving; a real neutral (held, or at rest) still shows.
 * Stored and live data are untouched.
 */

/** Neutrals shorter than this while moving are treated as a shift. */
export const SHIFT_NEUTRAL_MS = 300;
/** Below this speed (m/s) neutral is shown immediately. */
const MOVING_MPS = 1.5;

export interface GearDisplayState {
  /** Gear to show: -1 = R, 0 = N, 1..n. */
  shown?: number;
  /** When the current neutral started (game frame time, ms). */
  neutralSince?: number;
}

export function holdGearThroughShift(
  previous: GearDisplayState | undefined,
  gear: number | undefined,
  speedMps: number | undefined,
  at: number,
): GearDisplayState {
  if (gear === undefined) return {};
  if (gear !== 0) return { shown: gear };

  const last = previous?.shown;
  const moving = (speedMps ?? 0) > MOVING_MPS;
  if (last === undefined || last === 0 || !moving) return { shown: 0 };

  const neutralSince = previous?.neutralSince ?? at;
  return at - neutralSince < SHIFT_NEUTRAL_MS
    ? { shown: last, neutralSince }
    : { shown: 0, neutralSince };
}
