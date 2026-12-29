import type {
  DriverMemory,
  DriverMemoryEntry,
  LapSample,
  PracticePlan,
  ReferenceLap,
  SessionDetail,
  TelemetryEvent,
} from '@simracing/telemetry-core';
import { randomUUID } from 'node:crypto';
import type {
  AuthSessionRecord,
  NewAuthSession,
  NewUser,
  UserRecord,
  UserStore,
} from '../auth/user-store';
import type {
  DebriefUsage,
  ListSessionsQuery,
  NewPracticePlan,
  PracticePlanDecision,
  SampleRow,
  TelemetryStore,
} from '../db/store';

/** In-memory TelemetryStore and UserStore for tests. */
export class MemoryStore implements TelemetryStore, UserStore {
  readonly events: TelemetryEvent[] = [];
  readonly samples: SampleRow[] = [];
  readonly users: UserRecord[] = [];
  readonly authSessions: (AuthSessionRecord & { tokenHash: Buffer })[] = [];
  readonly referenceLaps = new Map<string, ReferenceLap>();
  /** Keyed by `${userId}:${yearMonth}`. */
  readonly debriefUsage = new Map<string, DebriefUsage>();
  /** Keyed by `${userId}:${trackId}`. */
  readonly driverMemory = new Map<string, DriverMemory>();
  readonly practicePlans = new Map<string, PracticePlan>();
  failWrites = false;
  /** Overridable clock for session expiry. */
  now = () => Date.now();

  async countUsers() {
    return this.users.length;
  }

  async createFirstAdmin(user: NewUser) {
    if (this.users.length > 0) return null;
    const record: UserRecord = {
      id: randomUUID(),
      email: user.email,
      displayName: user.displayName,
      role: 'admin',
      passwordHash: user.passwordHash,
    };
    this.users.push(record);
    return toPublic(record);
  }

  async findUserByEmail(email: string) {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async findUserById(id: string) {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async setPasswordHash(userId: string, passwordHash: string) {
    const user = this.users.find((u) => u.id === userId);
    if (user) user.passwordHash = passwordHash;
  }

  async recordLogin() {
    return;
  }

  async createAuthSession(session: NewAuthSession) {
    const record = {
      id: randomUUID(),
      userId: session.userId,
      expiresAt: session.expiresAt,
      tokenHash: session.tokenHash,
    };
    this.authSessions.push(record);
    return record;
  }

  async findAuthSession(tokenHash: Buffer) {
    const session = this.authSessions.find(
      (s) =>
        s.tokenHash.equals(tokenHash) && s.expiresAt.getTime() > this.now(),
    );
    const user = session && this.users.find((u) => u.id === session.userId);
    return session && user ? { session, user: toPublic(user) } : null;
  }

  async extendAuthSession(id: string, expiresAt: Date) {
    const session = this.authSessions.find((s) => s.id === id);
    if (session) session.expiresAt = expiresAt;
  }

  async deleteAuthSession(tokenHash: Buffer) {
    const i = this.authSessions.findIndex((s) => s.tokenHash.equals(tokenHash));
    if (i >= 0) this.authSessions.splice(i, 1);
  }

  async deleteUserAuthSessions(userId: string, keepSessionId?: string) {
    const before = this.authSessions.length;
    for (let i = this.authSessions.length - 1; i >= 0; i--) {
      const s = this.authSessions[i];
      if (s.userId === userId && s.id !== keepSessionId) {
        this.authSessions.splice(i, 1);
      }
    }
    return before - this.authSessions.length;
  }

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
      .map(
        (s): LapSample => ({
          time: new Date(s.time).toISOString(),
          lapTimeS: s.lapTimeS,
          lapDistanceM: s.lapDistanceM,
          speedMps: s.speedMps,
          rpm: s.rpm,
          gear: s.gear,
          throttle: s.throttle,
          brake: s.brake,
          steer: s.steer,
          accelLat: s.accelLat,
          accelLong: s.accelLong,
          x: s.posX,
          y: s.posY,
          z: s.posZ,
        }),
      );
  }

  async setReferenceLap(trackId: string, lap: ReferenceLap): Promise<void> {
    this.referenceLaps.set(trackId, lap);
  }

  async getReferenceLap(trackId: string): Promise<ReferenceLap | null> {
    return this.referenceLaps.get(trackId) ?? null;
  }

  async getUserDebriefUsage(
    userId: string,
    yearMonth: string,
  ): Promise<DebriefUsage> {
    return (
      this.debriefUsage.get(`${userId}:${yearMonth}`) ?? {
        count: 0,
        estimatedCostUsd: 0,
      }
    );
  }

  async getInstanceDebriefUsage(yearMonth: string): Promise<DebriefUsage> {
    let count = 0;
    let estimatedCostUsd = 0;
    for (const [key, usage] of this.debriefUsage) {
      if (key.endsWith(`:${yearMonth}`)) {
        count += usage.count;
        estimatedCostUsd += usage.estimatedCostUsd;
      }
    }
    return { count, estimatedCostUsd };
  }

  async recordDebriefUsage(
    userId: string,
    yearMonth: string,
    costUsd: number,
  ): Promise<void> {
    const key = `${userId}:${yearMonth}`;
    const current = this.debriefUsage.get(key) ?? {
      count: 0,
      estimatedCostUsd: 0,
    };
    this.debriefUsage.set(key, {
      count: current.count + 1,
      estimatedCostUsd: current.estimatedCostUsd + costUsd,
    });
  }

  async getDriverMemory(
    userId: string,
    trackId: string,
  ): Promise<DriverMemory | null> {
    return this.driverMemory.get(`${userId}:${trackId}`) ?? null;
  }

  async appendDriverMemoryEntry(
    userId: string,
    trackId: string,
    entry: DriverMemoryEntry,
  ): Promise<void> {
    const key = `${userId}:${trackId}`;
    const current = this.driverMemory.get(key);
    this.driverMemory.set(key, {
      userId,
      trackId,
      entries: [...(current?.entries ?? []), entry],
      updatedAt: new Date(this.now()).toISOString(),
    });
  }

  async createPracticePlan(plan: NewPracticePlan): Promise<PracticePlan> {
    const created: PracticePlan = {
      id: randomUUID(),
      userId: plan.userId,
      trackId: plan.trackId,
      sessionId: plan.sessionId,
      status: 'proposed',
      summary: plan.summary,
      focus: plan.focus,
      proposedAt: new Date(this.now()).toISOString(),
      edited: false,
    };
    this.practicePlans.set(created.id, created);
    return created;
  }

  async getPracticePlan(id: string): Promise<PracticePlan | null> {
    return this.practicePlans.get(id) ?? null;
  }

  async decidePracticePlan(
    id: string,
    decision: PracticePlanDecision,
  ): Promise<PracticePlan | null> {
    const current = this.practicePlans.get(id);
    if (!current || current.status !== 'proposed') {
      return null;
    }
    const updated: PracticePlan = {
      ...current,
      status: decision.status,
      summary: decision.summary ?? current.summary,
      focus: decision.focus ?? current.focus,
      edited:
        current.edited ||
        decision.summary !== undefined ||
        decision.focus !== undefined,
      decidedAt: new Date(this.now()).toISOString(),
    };
    this.practicePlans.set(id, updated);
    return updated;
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
          carId: e.carId,
          trackId: e.trackId,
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

function toPublic(user: UserRecord) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
  };
}
