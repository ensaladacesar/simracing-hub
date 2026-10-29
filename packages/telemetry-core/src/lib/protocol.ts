import type { TelemetryEvent } from './events';
import type { TelemetryFrame } from './frame';
import type { GameId } from './game';

/** WebSocket path served by the ingest service. */
export const WS_PATH = '/ws';

export interface GameSource {
  game: GameId;
  /** UDP port the ingest service listens on for this game. */
  port: number;
}

/** Messages sent from ingest to dashboard clients over WebSocket. */
export type ServerMessage =
  | { type: 'hello'; sources: GameSource[]; maxHz: number }
  | { type: 'frame'; frame: TelemetryFrame }
  | { type: 'event'; event: TelemetryEvent };
