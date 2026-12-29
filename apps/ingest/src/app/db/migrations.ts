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
  {
    version: 2,
    name: 'users and login sessions',
    sql: /* sql */ `
      CREATE TABLE users (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        -- Stored normalised (trimmed, lower case) by the application.
        email          text NOT NULL UNIQUE,
        password_hash  text NOT NULL,
        display_name   text NOT NULL,
        role           text NOT NULL CHECK (role IN ('admin', 'user')),
        created_at     timestamptz NOT NULL DEFAULT now(),
        updated_at     timestamptz NOT NULL DEFAULT now(),
        last_login_at  timestamptz
      );

      CREATE TABLE auth_sessions (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        -- SHA-256 of the cookie token; the token itself is never stored.
        token_hash    bytea NOT NULL UNIQUE,
        created_at    timestamptz NOT NULL DEFAULT now(),
        expires_at    timestamptz NOT NULL,
        ip            text,
        user_agent    text
      );
      CREATE INDEX auth_sessions_user_idx ON auth_sessions (user_id);
      CREATE INDEX auth_sessions_expires_idx ON auth_sessions (expires_at);
    `,
  },
  {
    version: 3,
    name: 'reference laps',
    sql: /* sql */ `
      -- One reference lap per track, used to compare future laps against it
      -- by default. Replacing it is just setting a new row (no history kept).
      CREATE TABLE reference_laps (
        track_id    text PRIMARY KEY,
        session_id  uuid NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
        lap_number  integer NOT NULL,
        set_at      timestamptz NOT NULL DEFAULT now()
      );
    `,
  },
  {
    version: 4,
    name: 'debrief usage',
    sql: /* sql */ `
      -- Per-user, per-month debrief call count and estimated $ cost. The
      -- instance-wide cap is the SUM of this table for a given month, not a
      -- separate row, so there is nothing else to keep in sync.
      CREATE TABLE debrief_usage (
        user_id             uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        year_month          text NOT NULL,
        count               integer NOT NULL DEFAULT 0,
        estimated_cost_usd  double precision NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, year_month)
      );
    `,
  },
  {
    version: 5,
    name: 'coach: driver memory and practice plans',
    sql: /* sql */ `
      -- One row per (driver, track): a running JSONB log of past issues,
      -- advice given, and whether it worked. Read and appended to by the
      -- coach agent, never queried by SQL predicates on its contents, so a
      -- JSONB array is simpler here than a child table.
      CREATE TABLE driver_memory (
        user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        track_id    text NOT NULL,
        entries     jsonb NOT NULL DEFAULT '[]',
        updated_at  timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, track_id)
      );

      -- A practice plan the coach proposed, pending the driver's accept,
      -- edit, or reject. Unlike reference_laps, every proposal is kept (not
      -- just the latest), so the coach's memory can later judge whether the
      -- advice worked.
      CREATE TABLE practice_plans (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        track_id     text NOT NULL,
        session_id   uuid NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
        status       text NOT NULL DEFAULT 'proposed'
                       CHECK (status IN ('proposed', 'accepted', 'rejected')),
        summary      text NOT NULL,
        focus        jsonb NOT NULL,
        proposed_at  timestamptz NOT NULL DEFAULT now(),
        decided_at   timestamptz,
        edited       boolean NOT NULL DEFAULT false
      );
      CREATE INDEX practice_plans_user_track_idx
        ON practice_plans (user_id, track_id, proposed_at DESC);
    `,
  },
];
