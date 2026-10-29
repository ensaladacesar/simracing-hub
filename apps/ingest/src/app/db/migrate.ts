import type { Pool } from 'pg';
import type { Logger } from '../logger';
import type { Migration } from './migrations';

/** Arbitrary key so two ingest instances never migrate at the same time. */
const MIGRATION_LOCK_KEY = 4_815_162_342;

/** Applies pending migrations, each in its own transaction. Returns how many ran. */
export async function migrate(
  pool: Pool,
  migrations: Migration[],
  logger: Logger,
): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version     integer PRIMARY KEY,
        name        text NOT NULL,
        applied_at  timestamptz NOT NULL DEFAULT now()
      )
    `);
    const { rows } = await client.query<{ version: number }>(
      'SELECT version FROM schema_migrations',
    );
    const applied = new Set(rows.map((r) => r.version));
    const pending = [...migrations]
      .sort((a, b) => a.version - b.version)
      .filter((m) => !applied.has(m.version));

    for (const migration of pending) {
      try {
        await client.query('BEGIN');
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO schema_migrations (version, name) VALUES ($1, $2)',
          [migration.version, migration.name],
        );
        await client.query('COMMIT');
        logger.info('Applied migration', {
          version: migration.version,
          name: migration.name,
        });
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(
          `Migration ${migration.version} (${migration.name}) failed: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
    return pending.length;
  } finally {
    await client
      .query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY])
      .catch(() => undefined);
    client.release();
  }
}
