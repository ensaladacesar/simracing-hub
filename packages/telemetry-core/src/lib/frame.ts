import type { GameId } from './game';

/**
 * Normalized telemetry model shared by every parser, the ingest service and
 * the dashboard.
 *
 * Units are fixed for the whole system:
 * - speed: m/s
 * - angles: radians
 * - temperatures: °C
 * - pressures: kPa
 * - times: seconds (except `receivedAt` and `gameTimestampMs`, in ms)
 *
 * Optional fields are omitted when a game does not expose them.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const CORNERS = ['fl', 'fr', 'rl', 'rr'] as const;

export type Corner = (typeof CORNERS)[number];

export type PerCorner<T> = Record<Corner, T>;

export interface TireState {
  tempC?: number;
  pressureKpa?: number;
  /** 0 = new, 1 = fully worn. */
  wearNorm?: number;
  /** 0 = full grip; |value| > 1 means loss of grip. */
  slipRatio?: number;
  /** 0 = full grip; |value| > 1 means loss of grip. */
  slipAngle?: number;
  onRumble?: boolean;
}

export interface SuspensionState {
  /** 0 = max extension, 1 = max compression. */
  travelNorm?: number;
}

/** Gear convention: -1 = reverse, 0 = neutral, 1..n = forward gears. */
export type Gear = number;

export interface TelemetryFrame {
  // Identity
  game: GameId;
  /** Assigned by the ingest service, not by parsers. */
  sessionId?: string;
  /** Unix epoch ms when the packet was received. */
  receivedAt: number;
  /** Game-provided timestamp in ms, when available. May wrap around. */
  gameTimestampMs?: number;
  /**
   * The game's own session identifier (F1: practice, qualifying and race are
   * different sessions). A change starts a new session in ingest.
   */
  gameSessionId?: string;

  // State
  isRaceOn: boolean;
  carId?: string;
  trackId?: string;

  // Engine
  rpm?: number;
  rpmMax?: number;
  rpmIdle?: number;
  gear?: Gear;
  speedMps?: number;

  // Inputs: 0..1, steer -1 (full left) .. 1 (full right)
  throttle?: number;
  brake?: number;
  clutch?: number;
  handbrake?: number;
  steer?: number;

  // Dynamics, in the car's local space (x = right, y = up, z = forward)
  /** m/s². */
  accel?: Vec3;
  /** m/s. */
  velocity?: Vec3;
  /** rad/s; x = pitch, y = yaw, z = roll. */
  angularVelocity?: Vec3;
  yaw?: number;
  pitch?: number;
  roll?: number;

  // Tires and suspension
  tires?: PerCorner<TireState>;
  suspension?: PerCorner<SuspensionState>;

  // Position, in world space (m)
  position?: Vec3;
  distanceM?: number;
  /** Length of the track or rally stage, when the game reports it. */
  trackLengthM?: number;
  /** Metres into the current lap, when the game reports it. */
  lapDistanceM?: number;
  /** Current lap, 1-based. */
  lapNumber?: number;
  /** 1-based. */
  racePosition?: number;

  // Timing (s)
  currentLapS?: number;
  lastLapS?: number;
  /** False when the game flagged the last lap as invalid (track limits). */
  lastLapValid?: boolean;
  bestLapS?: number;
  currentRaceS?: number;

  // Fuel: 0 = empty, 1 = full
  fuelNorm?: number;
}
