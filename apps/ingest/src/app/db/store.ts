import type {
  DriverMemory,
  DriverMemoryEntry,
  LapSample,
  PracticePlan,
  PracticePlanFocus,
  ReferenceLap,
  SessionDetail,
  SessionSummary,
  TelemetryEvent,
} from '@simracing/telemetry-core';

/** One row of the samples hypertable. */
export interface SampleRow {
  time: number;
  sessionId: string;
  lapNumber?: number;
  lapTimeS?: number;
  lapDistanceM?: number;
  distanceM?: number;
  speedMps?: number;
  rpm?: number;
  gear?: number;
  throttle?: number;
  brake?: number;
  clutch?: number;
  steer?: number;
  accelLat?: number;
  accelLong?: number;
  posX?: number;
  posY?: number;
  posZ?: number;
  fuelNorm?: number;
  tireTempFl?: number;
  tireTempFr?: number;
  tireTempRl?: number;
  tireTempRr?: number;
}

export interface DebriefUsage {
  count: number;
  estimatedCostUsd: number;
}

export interface ListSessionsQuery {
  limit: number;
  /** Only sessions started before this time (for paging). */
  before?: Date;
}

export interface NewPracticePlan {
  userId: string;
  trackId: string;
  sessionId: string;
  summary: string;
  focus: PracticePlanFocus[];
}

export interface PracticePlanDecision {
  status: 'accepted' | 'rejected';
  /** Present when the driver edited the plan before accepting it. */
  summary?: string;
  focus?: PracticePlanFocus[];
}

/** Persistence used by ingest; the Postgres implementation is in pg-store.ts. */
export interface TelemetryStore {
  recordEvent(event: TelemetryEvent): Promise<void>;
  insertSamples(rows: SampleRow[]): Promise<void>;
  /**
   * Closes sessions left open by a crash: those still open that started
   * before `startedBefore` (this instance's start). Returns how many.
   */
  closeDanglingSessions(startedBefore: Date): Promise<number>;
  listSessions(query: ListSessionsQuery): Promise<SessionSummary[]>;
  getSession(id: string): Promise<SessionDetail | null>;
  getLapSamples(sessionId: string, lapNumber: number): Promise<LapSample[]>;
  /** Marks a lap as the one to compare future laps on this track against. */
  setReferenceLap(trackId: string, lap: ReferenceLap): Promise<void>;
  getReferenceLap(trackId: string): Promise<ReferenceLap | null>;
  /** This user's own debrief count/cost for `yearMonth` (e.g. "2026-12"). */
  getUserDebriefUsage(userId: string, yearMonth: string): Promise<DebriefUsage>;
  /** Every user's debrief count/cost combined, for the instance-wide cap. */
  getInstanceDebriefUsage(yearMonth: string): Promise<DebriefUsage>;
  /** Adds one call and its estimated cost to this user's monthly usage. */
  recordDebriefUsage(
    userId: string,
    yearMonth: string,
    costUsd: number,
  ): Promise<void>;
  /** Null if the coach has no memory of this driver on this track yet. */
  getDriverMemory(userId: string, trackId: string): Promise<DriverMemory | null>;
  /** Appends one entry to the driver's memory for this track (creates it if needed). */
  appendDriverMemoryEntry(
    userId: string,
    trackId: string,
    entry: DriverMemoryEntry,
  ): Promise<void>;
  createPracticePlan(plan: NewPracticePlan): Promise<PracticePlan>;
  getPracticePlan(id: string): Promise<PracticePlan | null>;
  /** Null if the plan doesn't exist or isn't still `proposed`. */
  decidePracticePlan(
    id: string,
    decision: PracticePlanDecision,
  ): Promise<PracticePlan | null>;
  close(): Promise<void>;
}
