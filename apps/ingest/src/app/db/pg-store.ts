import {
  isGameId,
  type DriverMemory,
  type DriverMemoryEntry,
  type LapSample,
  type PracticePlan,
  type PracticePlanFocus,
  type ReferenceLap,
  type SessionDetail,
  type SessionSummary,
  type TelemetryEvent,
} from '@simracing/telemetry-core';
import { Pool } from 'pg';
import type {
  AuthSessionRecord,
  NewAuthSession,
  NewUser,
  UserRecord,
  UserStore,
} from '../auth/user-store';
import type { Logger } from '../logger';
import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import type {
  DebriefUsage,
  ListSessionsQuery,
  NewPracticePlan,
  PracticePlanDecision,
  SampleRow,
  TelemetryStore,
} from './store';

/** Column name, Postgres array type and value for each sample field. */
const SAMPLE_COLUMNS: [string, string, (r: SampleRow) => unknown][] = [
  ['time', 'timestamptz', (r) => new Date(r.time)],
  ['session_id', 'uuid', (r) => r.sessionId],
  ['lap_number', 'integer', (r) => r.lapNumber],
  ['lap_time_s', 'real', (r) => r.lapTimeS],
  ['lap_distance_m', 'real', (r) => r.lapDistanceM],
  ['distance_m', 'real', (r) => r.distanceM],
  ['speed_mps', 'real', (r) => r.speedMps],
  ['rpm', 'real', (r) => r.rpm],
  ['gear', 'smallint', (r) => r.gear],
  ['throttle', 'real', (r) => r.throttle],
  ['brake', 'real', (r) => r.brake],
  ['clutch', 'real', (r) => r.clutch],
  ['steer', 'real', (r) => r.steer],
  ['accel_lat', 'real', (r) => r.accelLat],
  ['accel_long', 'real', (r) => r.accelLong],
  ['pos_x', 'real', (r) => r.posX],
  ['pos_y', 'real', (r) => r.posY],
  ['pos_z', 'real', (r) => r.posZ],
  ['fuel_norm', 'real', (r) => r.fuelNorm],
  ['tire_temp_fl', 'real', (r) => r.tireTempFl],
  ['tire_temp_fr', 'real', (r) => r.tireTempFr],
  ['tire_temp_rl', 'real', (r) => r.tireTempRl],
  ['tire_temp_rr', 'real', (r) => r.tireTempRr],
];

/** One parameter per column (an array of all rows), not one per value. */
const INSERT_SAMPLES_SQL = `
  INSERT INTO samples (${SAMPLE_COLUMNS.map(([c]) => c).join(', ')})
  SELECT * FROM unnest(${SAMPLE_COLUMNS.map(([, type], i) => `$${i + 1}::${type}[]`).join(', ')})
`;

const SESSION_COLUMNS = `
  id, game, car_id, track_id, started_at, ended_at, end_reason, lap_count, best_lap_s
`;

interface SessionRow {
  id: string;
  game: string;
  car_id: string | null;
  track_id: string | null;
  started_at: Date;
  ended_at: Date | null;
  end_reason: string | null;
  lap_count: number;
  best_lap_s: number | null;
}

/** Serialises first-admin creation across concurrent requests. */
const FIRST_ADMIN_LOCK_KEY = 4_815_162_343;

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: 'admin' | 'user';
  password_hash: string;
}

const toUser = (r: UserRow) => ({
  id: r.id,
  email: r.email,
  displayName: r.display_name,
  role: r.role,
});
const toUserRecord = (r: UserRow): UserRecord => ({
  ...toUser(r),
  passwordHash: r.password_hash,
});
const USER_COLUMNS = 'id, email, display_name, role, password_hash';

export class PgStore implements TelemetryStore, UserStore {
  private constructor(private readonly pool: Pool) {}

  /** Connects and brings the schema up to date. */
  static async connect(url: string, logger: Logger): Promise<PgStore> {
    const pool = new Pool({ connectionString: url, max: 4 });
    // Without a listener, an idle client error would crash the process.
    pool.on('error', (err) =>
      logger.error('Database connection error', { error: err.message }),
    );
    try {
      await migrate(pool, MIGRATIONS, logger);
    } catch (err) {
      await pool.end();
      throw err;
    }
    return new PgStore(pool);
  }

  async recordEvent(event: TelemetryEvent): Promise<void> {
    const at = new Date(event.at);
    switch (event.type) {
      case 'SessionStarted':
        await this.pool.query(
          `INSERT INTO sessions (id, game, car_id, track_id, started_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO NOTHING`,
          [event.sessionId, event.game, event.carId, event.trackId, at],
        );
        return;
      case 'SessionEnded':
        await this.pool.query(
          `UPDATE sessions SET ended_at = $2, end_reason = $3
           WHERE id = $1 AND ended_at IS NULL`,
          [event.sessionId, at, event.reason],
        );
        return;
      case 'LapCompleted':
        await this.pool.query(
          `WITH lap AS (
             INSERT INTO laps (session_id, lap_number, lap_time_s, completed_at, valid)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT DO NOTHING
             RETURNING lap_time_s
           )
           UPDATE sessions s
           SET lap_count = s.lap_count + 1,
               best_lap_s = LEAST(s.best_lap_s, lap.lap_time_s)
           FROM lap WHERE s.id = $1`,
          [event.sessionId, event.lapNumber, event.lapTimeS, at, event.valid],
        );
        return;
    }
  }

  async insertSamples(rows: SampleRow[]): Promise<void> {
    if (rows.length === 0) return;
    const params = SAMPLE_COLUMNS.map(([, , value]) =>
      rows.map((row) => value(row) ?? null),
    );
    await this.pool.query(INSERT_SAMPLES_SQL, params);
  }

  async closeDanglingSessions(startedBefore: Date): Promise<number> {
    const { rowCount } = await this.pool.query(
      `UPDATE sessions s
       SET ended_at = COALESCE(
             (SELECT max(time) FROM samples WHERE session_id = s.id),
             s.started_at),
           end_reason = 'interrupted'
       WHERE ended_at IS NULL AND started_at < $1`,
      [startedBefore],
    );
    return rowCount ?? 0;
  }

  async listSessions({ limit, before }: ListSessionsQuery) {
    const { rows } = await this.pool.query<SessionRow>(
      `SELECT ${SESSION_COLUMNS} FROM sessions
       WHERE $2::timestamptz IS NULL OR started_at < $2
       ORDER BY started_at DESC
       LIMIT $1`,
      [limit, before ?? null],
    );
    return rows.map(toSessionSummary);
  }

  async getSession(id: string): Promise<SessionDetail | null> {
    const { rows } = await this.pool.query<SessionRow>(
      `SELECT ${SESSION_COLUMNS} FROM sessions WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) return null;
    const laps = await this.pool.query<{
      lap_number: number;
      lap_time_s: number;
      completed_at: Date;
      valid: boolean | null;
    }>(
      `SELECT lap_number, lap_time_s, completed_at, valid FROM laps
       WHERE session_id = $1 ORDER BY lap_number`,
      [id],
    );
    return {
      ...toSessionSummary(rows[0]),
      laps: laps.rows.map((l) => ({
        lapNumber: l.lap_number,
        lapTimeS: l.lap_time_s,
        completedAt: l.completed_at.toISOString(),
        ...(l.valid === null ? {} : { valid: l.valid }),
      })),
    };
  }

  async getLapSamples(sessionId: string, lapNumber: number) {
    const { rows } = await this.pool.query<{
      time: Date;
      lap_time_s: number | null;
      lap_distance_m: number | null;
      speed_mps: number | null;
      rpm: number | null;
      gear: number | null;
      throttle: number | null;
      brake: number | null;
      steer: number | null;
      accel_lat: number | null;
      accel_long: number | null;
      pos_x: number | null;
      pos_y: number | null;
      pos_z: number | null;
    }>(
      `SELECT time, lap_time_s, lap_distance_m, speed_mps, rpm, gear, throttle,
              brake, steer, accel_lat, accel_long, pos_x, pos_y, pos_z
       FROM samples
       WHERE session_id = $1 AND lap_number = $2
       ORDER BY time`,
      [sessionId, lapNumber],
    );
    return rows.map(
      (r): LapSample =>
        dropNulls({
          time: r.time.toISOString(),
          lapTimeS: r.lap_time_s,
          lapDistanceM: r.lap_distance_m,
          speedMps: r.speed_mps,
          rpm: r.rpm,
          gear: r.gear,
          throttle: r.throttle,
          brake: r.brake,
          steer: r.steer,
          accelLat: r.accel_lat,
          accelLong: r.accel_long,
          x: r.pos_x,
          y: r.pos_y,
          z: r.pos_z,
        }) as LapSample,
    );
  }

  async setReferenceLap(trackId: string, lap: ReferenceLap): Promise<void> {
    await this.pool.query(
      `INSERT INTO reference_laps (track_id, session_id, lap_number, set_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (track_id)
       DO UPDATE SET session_id = $2, lap_number = $3, set_at = now()`,
      [trackId, lap.sessionId, lap.lapNumber],
    );
  }

  async getReferenceLap(trackId: string): Promise<ReferenceLap | null> {
    const { rows } = await this.pool.query<{
      session_id: string;
      lap_number: number;
    }>(
      'SELECT session_id, lap_number FROM reference_laps WHERE track_id = $1',
      [trackId],
    );
    return rows[0]
      ? { sessionId: rows[0].session_id, lapNumber: rows[0].lap_number }
      : null;
  }

  async getUserDebriefUsage(
    userId: string,
    yearMonth: string,
  ): Promise<DebriefUsage> {
    const { rows } = await this.pool.query<{
      count: number;
      estimated_cost_usd: number;
    }>(
      'SELECT count, estimated_cost_usd FROM debrief_usage WHERE user_id = $1 AND year_month = $2',
      [userId, yearMonth],
    );
    return rows[0]
      ? { count: rows[0].count, estimatedCostUsd: rows[0].estimated_cost_usd }
      : { count: 0, estimatedCostUsd: 0 };
  }

  async getInstanceDebriefUsage(yearMonth: string): Promise<DebriefUsage> {
    const { rows } = await this.pool.query<{
      count: string | null;
      estimated_cost_usd: number | null;
    }>(
      'SELECT sum(count) AS count, sum(estimated_cost_usd) AS estimated_cost_usd FROM debrief_usage WHERE year_month = $1',
      [yearMonth],
    );
    return {
      count: Number(rows[0]?.count ?? 0),
      estimatedCostUsd: rows[0]?.estimated_cost_usd ?? 0,
    };
  }

  async recordDebriefUsage(
    userId: string,
    yearMonth: string,
    costUsd: number,
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO debrief_usage (user_id, year_month, count, estimated_cost_usd)
       VALUES ($1, $2, 1, $3)
       ON CONFLICT (user_id, year_month)
       DO UPDATE SET count = debrief_usage.count + 1,
                      estimated_cost_usd = debrief_usage.estimated_cost_usd + $3`,
      [userId, yearMonth, costUsd],
    );
  }

  async getDriverMemory(
    userId: string,
    trackId: string,
  ): Promise<DriverMemory | null> {
    const { rows } = await this.pool.query<{
      entries: DriverMemoryEntry[];
      updated_at: Date;
    }>(
      'SELECT entries, updated_at FROM driver_memory WHERE user_id = $1 AND track_id = $2',
      [userId, trackId],
    );
    return rows[0]
      ? {
          userId,
          trackId,
          entries: rows[0].entries,
          updatedAt: rows[0].updated_at.toISOString(),
        }
      : null;
  }

  async appendDriverMemoryEntry(
    userId: string,
    trackId: string,
    entry: DriverMemoryEntry,
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO driver_memory (user_id, track_id, entries, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (user_id, track_id)
       DO UPDATE SET entries = driver_memory.entries || $3::jsonb,
                      updated_at = now()`,
      [userId, trackId, JSON.stringify([entry])],
    );
  }

  async createPracticePlan(plan: NewPracticePlan): Promise<PracticePlan> {
    const { rows } = await this.pool.query<{
      id: string;
      status: PracticePlan['status'];
      proposed_at: Date;
    }>(
      `INSERT INTO practice_plans (user_id, track_id, session_id, summary, focus)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id, status, proposed_at`,
      [
        plan.userId,
        plan.trackId,
        plan.sessionId,
        plan.summary,
        JSON.stringify(plan.focus),
      ],
    );
    const row = rows[0];
    return {
      id: row.id,
      userId: plan.userId,
      trackId: plan.trackId,
      sessionId: plan.sessionId,
      status: row.status,
      summary: plan.summary,
      focus: plan.focus,
      proposedAt: row.proposed_at.toISOString(),
      edited: false,
    };
  }

  async getPracticePlan(id: string): Promise<PracticePlan | null> {
    const { rows } = await this.pool.query<PracticePlanRow>(
      `SELECT id, user_id, track_id, session_id, status, summary, focus,
              proposed_at, decided_at, edited
       FROM practice_plans WHERE id = $1`,
      [id],
    );
    return rows[0] ? toPracticePlan(rows[0]) : null;
  }

  async decidePracticePlan(
    id: string,
    decision: PracticePlanDecision,
  ): Promise<PracticePlan | null> {
    const { rows } = await this.pool.query<PracticePlanRow>(
      `UPDATE practice_plans
       SET status = $2,
           summary = coalesce($3, summary),
           focus = coalesce($4::jsonb, focus),
           edited = edited OR $3 IS NOT NULL OR $4 IS NOT NULL,
           decided_at = now()
       WHERE id = $1 AND status = 'proposed'
       RETURNING id, user_id, track_id, session_id, status, summary, focus,
                 proposed_at, decided_at, edited`,
      [
        id,
        decision.status,
        decision.summary ?? null,
        decision.focus ? JSON.stringify(decision.focus) : null,
      ],
    );
    return rows[0] ? toPracticePlan(rows[0]) : null;
  }

  // --- Users and login sessions ---------------------------------------------

  async countUsers(): Promise<number> {
    const { rows } = await this.pool.query<{ n: string }>(
      'SELECT count(*) AS n FROM users',
    );
    return Number(rows[0].n);
  }

  async createFirstAdmin(user: NewUser) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [
        FIRST_ADMIN_LOCK_KEY,
      ]);
      const { rows } = await client.query<UserRow>(
        `INSERT INTO users (email, display_name, password_hash, role)
         SELECT $1, $2, $3, 'admin'
         WHERE NOT EXISTS (SELECT 1 FROM users)
         RETURNING ${USER_COLUMNS}`,
        [user.email, user.displayName, user.passwordHash],
      );
      await client.query('COMMIT');
      return rows[0] ? toUser(rows[0]) : null;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async findUserByEmail(email: string) {
    const { rows } = await this.pool.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM users WHERE email = $1`,
      [email],
    );
    return rows[0] ? toUserRecord(rows[0]) : null;
  }

  async findUserById(id: string) {
    const { rows } = await this.pool.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM users WHERE id = $1`,
      [id],
    );
    return rows[0] ? toUserRecord(rows[0]) : null;
  }

  async setPasswordHash(userId: string, passwordHash: string): Promise<void> {
    await this.pool.query(
      'UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1',
      [userId, passwordHash],
    );
  }

  async recordLogin(userId: string): Promise<void> {
    await this.pool.query(
      'UPDATE users SET last_login_at = now() WHERE id = $1',
      [userId],
    );
  }

  async createAuthSession(session: NewAuthSession): Promise<AuthSessionRecord> {
    // Housekeeping: drop this user's expired sessions on each login.
    await this.pool.query(
      'DELETE FROM auth_sessions WHERE user_id = $1 AND expires_at < now()',
      [session.userId],
    );
    const { rows } = await this.pool.query<{ id: string; expires_at: Date }>(
      `INSERT INTO auth_sessions (user_id, token_hash, expires_at, ip, user_agent)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, expires_at`,
      [
        session.userId,
        session.tokenHash,
        session.expiresAt,
        session.ip ?? null,
        session.userAgent ?? null,
      ],
    );
    return {
      id: rows[0].id,
      userId: session.userId,
      expiresAt: rows[0].expires_at,
    };
  }

  async findAuthSession(tokenHash: Buffer) {
    const { rows } = await this.pool.query<
      UserRow & { session_id: string; expires_at: Date }
    >(
      `SELECT s.id AS session_id, s.expires_at,
              u.id, u.email, u.display_name, u.role, u.password_hash
       FROM auth_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [tokenHash],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      session: {
        id: row.session_id,
        userId: row.id,
        expiresAt: row.expires_at,
      },
      user: toUser(row),
    };
  }

  async extendAuthSession(id: string, expiresAt: Date): Promise<void> {
    await this.pool.query(
      'UPDATE auth_sessions SET expires_at = $2 WHERE id = $1',
      [id, expiresAt],
    );
  }

  async deleteAuthSession(tokenHash: Buffer): Promise<void> {
    await this.pool.query('DELETE FROM auth_sessions WHERE token_hash = $1', [
      tokenHash,
    ]);
  }

  async deleteUserAuthSessions(
    userId: string,
    keepSessionId?: string,
  ): Promise<number> {
    const { rowCount } = await this.pool.query(
      `DELETE FROM auth_sessions
       WHERE user_id = $1 AND ($2::uuid IS NULL OR id <> $2)`,
      [userId, keepSessionId ?? null],
    );
    return rowCount ?? 0;
  }

  close(): Promise<void> {
    return this.pool.end();
  }
}

function toSessionSummary(row: SessionRow): SessionSummary {
  if (!isGameId(row.game)) {
    throw new Error(`Unknown game "${row.game}" in session ${row.id}`);
  }
  return dropNulls({
    id: row.id,
    game: row.game,
    carId: row.car_id,
    trackId: row.track_id,
    startedAt: row.started_at.toISOString(),
    endedAt: row.ended_at?.toISOString(),
    endReason: row.end_reason,
    lapCount: row.lap_count,
    bestLapS: row.best_lap_s,
  }) as SessionSummary;
}

interface PracticePlanRow {
  id: string;
  user_id: string;
  track_id: string;
  session_id: string;
  status: PracticePlan['status'];
  summary: string;
  focus: PracticePlanFocus[];
  proposed_at: Date;
  decided_at: Date | null;
  edited: boolean;
}

function toPracticePlan(row: PracticePlanRow): PracticePlan {
  return dropNulls({
    id: row.id,
    userId: row.user_id,
    trackId: row.track_id,
    sessionId: row.session_id,
    status: row.status,
    summary: row.summary,
    focus: row.focus,
    proposedAt: row.proposed_at.toISOString(),
    decidedAt: row.decided_at?.toISOString(),
    edited: row.edited,
  }) as PracticePlan;
}

/** JSON responses omit missing values instead of sending nulls. */
function dropNulls<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== null && v !== undefined),
  ) as T;
}
