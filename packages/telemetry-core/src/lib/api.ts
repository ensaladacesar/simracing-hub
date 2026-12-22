import type { SessionEndReason } from './events';
import type { GameId } from './game';

/** REST API served by ingest. Timestamps are ISO 8601 strings. */
export const API_PREFIX = '/api';

export interface SessionSummary {
  id: string;
  game: GameId;
  carId?: string;
  trackId?: string;
  startedAt: string;
  endedAt?: string;
  /** `interrupted` when ingest stopped without closing the session. */
  endReason?: SessionEndReason | 'interrupted';
  lapCount: number;
  bestLapS?: number;
}

export interface LapSummary {
  lapNumber: number;
  lapTimeS: number;
  completedAt: string;
  valid?: boolean;
}

export interface SessionDetail extends SessionSummary {
  laps: LapSummary[];
}

/** One stored sample, trimmed to what lap analysis needs. */
export interface LapSample {
  time: string;
  /** Seconds since the lap started. */
  lapTimeS?: number;
  /** Metres since the lap started; missing for a lap joined midway. */
  lapDistanceM?: number;
  speedMps?: number;
  rpm?: number;
  gear?: number;
  throttle?: number;
  brake?: number;
  steer?: number;
  /** Lateral and longitudinal acceleration, m/s². */
  accelLat?: number;
  accelLong?: number;
  /** World position; `y` is up, so `x`/`z` is the track's horizontal plane. */
  x?: number;
  y?: number;
  z?: number;
}

/** GET/PUT /api/tracks/:trackId/reference-lap */
export interface ReferenceLap {
  sessionId: string;
  lapNumber: number;
}

// --- Authentication (/api/auth) ---

export type UserRole = 'admin' | 'user';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
}

/** GET /api/auth/state: what the login screen should offer. */
export interface AuthState {
  /** False when ingest runs without a database (development only). */
  authEnabled: boolean;
  /** True until the first (admin) account is created. */
  needsSetup: boolean;
}

/** Minimum password length, enforced by both the server and the forms. */
export const PASSWORD_MIN_LENGTH = 10;
