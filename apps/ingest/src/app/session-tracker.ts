import { randomUUID } from 'node:crypto';
import type {
  GameId,
  SessionEndReason,
  TelemetryEvent,
  TelemetryFrame,
} from '@simracing/telemetry-core';

/** A frame stamped with its session, plus what the tracker derived from it. */
export interface TrackedFrame {
  frame: TelemetryFrame;
  /** Metres since the current lap started; unknown for a lap joined midway. */
  lapDistanceM?: number;
}

export interface TrackResult {
  tracked: TrackedFrame;
  events: TelemetryEvent[];
}

interface ActiveSession {
  id: string;
  game: GameId;
  gameSessionId?: string;
  carId?: string;
  trackId?: string;
  lapNumber?: number;
  lapStartDistanceM?: number;
  lapStartRaceS?: number;
  lastRaceS?: number;
  lastFrameAt: number;
  /** The game reported a pause: no timeout until it resumes (up to a limit). */
  paused: boolean;
}

export interface SessionTrackerOptions {
  /** End a session after this long without frames. */
  timeoutMs: number;
  newId?: () => string;
}

/** A session paused this long without resuming is closed anyway. */
export const MAX_PAUSE_MS = 30 * 60 * 1000;

/** A lap is considered "from the start" if we see it within this time. */
const LAP_START_GRACE_S = 1;

/**
 * Turns a stream of frames into sessions and laps, one session per game at a
 * time. Pure bookkeeping: no timers or I/O, so the caller drives `tick`.
 */
export class SessionTracker {
  private readonly sessions = new Map<GameId, ActiveSession>();
  private readonly newId: () => string;

  constructor(private readonly options: SessionTrackerOptions) {
    this.newId = options.newId ?? randomUUID;
  }

  process(frame: TelemetryFrame): TrackResult {
    const events: TelemetryEvent[] = [];
    const at = frame.receivedAt;
    let session = this.sessions.get(frame.game);

    if (!frame.isRaceOn) {
      if (session) events.push(this.end(session, 'race-off', at));
      return { tracked: { frame }, events };
    }

    // A pause keeps the session open; it carries no driving data to track.
    if (frame.paused) {
      if (!session) return { tracked: { frame }, events };
      session.paused = true;
      session.lastFrameAt = at;
      return {
        tracked: { frame: { ...frame, sessionId: session.id } },
        events,
      };
    }

    if (session) {
      const reason = this.breakReason(session, frame);
      if (reason) {
        events.push(this.end(session, reason, at));
        session = undefined;
      }
    }

    if (!session) {
      session = {
        id: this.newId(),
        game: frame.game,
        gameSessionId: frame.gameSessionId,
        paused: false,
        carId: frame.carId,
        trackId: frame.trackId,
        lastFrameAt: at,
      };
      this.sessions.set(frame.game, session);
      events.push({
        type: 'SessionStarted',
        game: frame.game,
        sessionId: session.id,
        at,
        carId: frame.carId,
        trackId: frame.trackId,
      });
      this.startLap(session, frame, true);
    } else if (
      frame.lapNumber !== undefined &&
      session.lapNumber !== undefined &&
      frame.lapNumber > session.lapNumber
    ) {
      const lapTimeS = this.completedLapTime(session, frame);
      if (lapTimeS !== undefined) {
        events.push({
          type: 'LapCompleted',
          game: frame.game,
          sessionId: session.id,
          at,
          lapNumber: session.lapNumber,
          lapTimeS,
          ...(frame.lastLapValid !== undefined
            ? { valid: frame.lastLapValid }
            : {}),
        });
      }
      this.startLap(session, frame, false);
    }

    session.lastFrameAt = at;
    session.lastRaceS = frame.currentRaceS;
    session.paused = false;

    // Prefer the game's own lap distance; otherwise derive it.
    const lapDistanceM =
      frame.lapDistanceM ??
      (frame.distanceM !== undefined && session.lapStartDistanceM !== undefined
        ? Math.max(0, frame.distanceM - session.lapStartDistanceM)
        : undefined);

    return {
      tracked: { frame: { ...frame, sessionId: session.id }, lapDistanceM },
      events,
    };
  }

  /** Ends sessions that stopped receiving frames. */
  tick(now: number): TelemetryEvent[] {
    const events: TelemetryEvent[] = [];
    for (const session of [...this.sessions.values()]) {
      const limit = session.paused ? MAX_PAUSE_MS : this.options.timeoutMs;
      if (now - session.lastFrameAt > limit) {
        events.push(this.end(session, 'timeout', now));
      }
    }
    return events;
  }

  endAll(reason: SessionEndReason, now: number): TelemetryEvent[] {
    return [...this.sessions.values()].map((s) => this.end(s, reason, now));
  }

  private breakReason(
    session: ActiveSession,
    frame: TelemetryFrame,
  ): SessionEndReason | undefined {
    if (frame.gameSessionId !== session.gameSessionId) return 'session-changed';
    if (frame.carId !== session.carId) return 'car-changed';
    if (frame.trackId !== session.trackId) return 'track-changed';
    if (
      frame.lapNumber !== undefined &&
      session.lapNumber !== undefined &&
      frame.lapNumber < session.lapNumber
    ) {
      return 'restarted';
    }
    if (
      frame.currentRaceS !== undefined &&
      session.lastRaceS !== undefined &&
      frame.currentRaceS + 1 < session.lastRaceS
    ) {
      return 'restarted';
    }
    return undefined;
  }

  private startLap(
    session: ActiveSession,
    frame: TelemetryFrame,
    isSessionStart: boolean,
  ): void {
    session.lapNumber = frame.lapNumber;
    // Joined midway through a lap: its distance and time are unknown.
    const fromStart =
      !isSessionStart || (frame.currentLapS ?? 0) <= LAP_START_GRACE_S;
    session.lapStartDistanceM = fromStart ? frame.distanceM : undefined;
    session.lapStartRaceS = fromStart ? frame.currentRaceS : undefined;
  }

  /** Prefers the game's own lap time; otherwise measures it from race time. */
  private completedLapTime(
    session: ActiveSession,
    frame: TelemetryFrame,
  ): number | undefined {
    if (frame.lastLapS !== undefined && frame.lastLapS > 0) {
      return frame.lastLapS;
    }
    if (
      frame.currentRaceS !== undefined &&
      session.lapStartRaceS !== undefined
    ) {
      const elapsed =
        frame.currentRaceS - (frame.currentLapS ?? 0) - session.lapStartRaceS;
      return elapsed > 0 ? elapsed : undefined;
    }
    return undefined;
  }

  private end(
    session: ActiveSession,
    reason: SessionEndReason,
    at: number,
  ): TelemetryEvent {
    this.sessions.delete(session.game);
    return {
      type: 'SessionEnded',
      game: session.game,
      sessionId: session.id,
      at,
      reason,
    };
  }
}
