export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/**
 * Versioned schema changes, applied in order and never edited once released:
 * add a new entry instead. Kept as code (not .sql files) so they ship inside
 * the bundled build.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'sessions, laps and samples',
    sql: /* sql */ `
      CREATE EXTENSION IF NOT EXISTS timescaledb;

      CREATE TABLE sessions (
        id          uuid PRIMARY KEY,
        game        text NOT NULL,
        car_id      text,
        track_id    text,
        started_at  timestamptz NOT NULL,
        ended_at    timestamptz,
        end_reason  text,
        lap_count   integer NOT NULL DEFAULT 0,
        best_lap_s  double precision
      );
      CREATE INDEX sessions_started_at_idx ON sessions (started_at DESC);

      CREATE TABLE laps (
        session_id    uuid NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
        lap_number    integer NOT NULL,
        lap_time_s    double precision NOT NULL,
        completed_at  timestamptz NOT NULL,
        valid         boolean,
        PRIMARY KEY (session_id, lap_number)
      );

      -- No foreign key: samples are written in batches, independently of
      -- session rows, and a hypertable FK would slow down inserts.
      CREATE TABLE samples (
        time            timestamptz NOT NULL,
        session_id      uuid NOT NULL,
        lap_number      integer,
        lap_time_s      real,
        lap_distance_m  real,
        distance_m      real,
        speed_mps       real,
        rpm             real,
        gear            smallint,
        throttle        real,
        brake           real,
        clutch          real,
        steer           real,
        accel_lat       real,
        accel_long      real,
        pos_x           real,
        pos_y           real,
        pos_z           real,
        fuel_norm       real,
        tire_temp_fl    real,
        tire_temp_fr    real,
        tire_temp_rl    real,
        tire_temp_rr    real
      );
      SELECT create_hypertable('samples', by_range('time', INTERVAL '1 day'));
      CREATE INDEX samples_session_lap_idx ON samples (session_id, lap_number, time);
    `,
  },
];
