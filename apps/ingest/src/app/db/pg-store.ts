import {
  isGameId,
  type LapSample,
  type SessionDetail,
  type SessionSummary,
  type TelemetryEvent,
} from '@simracing/telemetry-core';
import { Pool } from 'pg';
import type { Logger } from '../logger';
import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import type { ListSessionsQuery, SampleRow, TelemetryStore } from './store';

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

export class PgStore implements TelemetryStore {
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

/** JSON responses omit missing values instead of sending nulls. */
function dropNulls<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== null && v !== undefined),
  ) as T;
}
