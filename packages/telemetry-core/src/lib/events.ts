import type { GameId } from './game';

interface BaseEvent {
  game: GameId;
  sessionId: string;
  /** Unix epoch ms. */
  at: number;
}

export interface SessionStarted extends BaseEvent {
  type: 'SessionStarted';
  carId?: string;
  trackId?: string;
}

export type SessionEndReason =
  | 'race-off'
  | 'timeout'
  | 'car-changed'
  | 'track-changed'
  /** Lap count or race time went backwards. */
  | 'restarted'
  /** The game reported a different session (F1: practice -> qualifying). */
  | 'session-changed'
  | 'shutdown';

export interface SessionEnded extends BaseEvent {
  type: 'SessionEnded';
  reason: SessionEndReason;
}

export interface LapCompleted extends BaseEvent {
  type: 'LapCompleted';
  /** The lap that was just completed, 1-based. */
  lapNumber: number;
  lapTimeS: number;
  /** False when the game flags the lap as invalid (cut track, etc.). */
  valid?: boolean;
}

export type TelemetryEvent = SessionStarted | SessionEnded | LapCompleted;

export type TelemetryEventType = TelemetryEvent['type'];
