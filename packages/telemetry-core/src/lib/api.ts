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

// --- AI coach (/api/coach): driver memory and practice plans ---

/** One past observation the coach keeps about a driver, on a given track. */
export interface DriverMemoryEntry {
  /** ISO 8601. */
  at: string;
  cornerIndex?: number;
  /** What was wrong, in the coach's own words. */
  issue: string;
  /** The advice given at the time. */
  advice: string;
  /** Whether a later session showed the advice helped; unset = not yet judged. */
  worked?: boolean;
}

/** Everything the coach remembers about one driver on one track. */
export interface DriverMemory {
  userId: string;
  trackId: string;
  /** Oldest first. */
  entries: DriverMemoryEntry[];
  updatedAt: string;
}

export type PracticePlanStatus = 'proposed' | 'accepted' | 'rejected';

export interface PracticePlanFocus {
  cornerIndex: number;
  /** Short, actionable, in Spanish — same tone as the debrief tips. */
  action: string;
}

/**
 * A practice plan the coach proposes after analyzing a session; the driver
 * accepts it as is, edits it, or rejects it. It only becomes the next
 * session's goal once accepted.
 */
export interface PracticePlan {
  id: string;
  userId: string;
  trackId: string;
  /** The session the plan was derived from. */
  sessionId: string;
  status: PracticePlanStatus;
  /** One or two sentences, in Spanish. */
  summary: string;
  /** Worst corners first; at most a handful. */
  focus: PracticePlanFocus[];
  proposedAt: string;
  decidedAt?: string;
  /** True if the driver edited the plan before accepting it. */
  edited: boolean;
}
