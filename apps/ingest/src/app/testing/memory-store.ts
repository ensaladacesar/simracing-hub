import type {
  LapSample,
  SessionDetail,
  TelemetryEvent,
} from '@simracing/telemetry-core';
import type { ListSessionsQuery, SampleRow, TelemetryStore } from '../db/store';

/** In-memory TelemetryStore for tests. */
export class MemoryStore implements TelemetryStore {
  readonly events: TelemetryEvent[] = [];
  readonly samples: SampleRow[] = [];
  failWrites = false;

  async recordEvent(event: TelemetryEvent): Promise<void> {
    if (this.failWrites) throw new Error('db down');
    this.events.push(event);
  }

  async insertSamples(rows: SampleRow[]): Promise<void> {
    if (this.failWrites) throw new Error('db down');
    this.samples.push(...rows);
  }

  async closeDanglingSessions(): Promise<number> {
    return 0;
  }

  async listSessions({ limit }: ListSessionsQuery) {
    return this.sessions().slice(0, limit);
  }

  async getSession(id: string) {
    return this.sessions().find((s) => s.id === id) ?? null;
  }

  async getLapSamples(sessionId: string, lapNumber: number) {
    return this.samples
      .filter((s) => s.sessionId === sessionId && s.lapNumber === lapNumber)
      .map((s): LapSample => ({
        time: new Date(s.time).toISOString(),
        speedMps: s.speedMps,
        lapDistanceM: s.lapDistanceM,
      }));
  }

  async close(): Promise<void> {
    return;
  }

  private sessions(): SessionDetail[] {
    const sessions = new Map<string, SessionDetail>();
    for (const e of this.events) {
      if (e.type === 'SessionStarted') {
        sessions.set(e.sessionId, {
          id: e.sessionId,
          game: e.game,
          startedAt: new Date(e.at).toISOString(),
          lapCount: 0,
          laps: [],
        });
      }
      const s = sessions.get(e.sessionId);
      if (!s) continue;
      if (e.type === 'SessionEnded') {
        s.endedAt = new Date(e.at).toISOString();
        s.endReason = e.reason;
      }
      if (e.type === 'LapCompleted') {
        s.laps.push({
          lapNumber: e.lapNumber,
          lapTimeS: e.lapTimeS,
          completedAt: new Date(e.at).toISOString(),
        });
        s.lapCount++;
        s.bestLapS = Math.min(s.bestLapS ?? Infinity, e.lapTimeS);
      }
    }
    return [...sessions.values()].reverse();
  }
}
