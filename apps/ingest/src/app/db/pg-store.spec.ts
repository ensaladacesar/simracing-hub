import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { silentLogger } from '../logger';
import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import { PgStore } from './pg-store';

/**
 * Runs against a real TimescaleDB when TEST_DATABASE_URL is set, e.g.
 *   docker compose -f docker-compose.dev.yml up -d
 *   TEST_DATABASE_URL=postgres://simracing:simracing@localhost:55432/simracing_test npx nx test ingest
 * The database is wiped, so its name must end in "_test".
 */
const url = process.env['TEST_DATABASE_URL'];

describe.skipIf(!url)('PgStore (TimescaleDB)', () => {
  let store: PgStore;

  beforeAll(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL must point to a *_test database');
    }
    const pool = new Pool({ connectionString: url });
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await pool.end();
    store = await PgStore.connect(url, silentLogger);
  });

  afterAll(() => store?.close());

  it('applies migrations once', async () => {
    const pool = new Pool({ connectionString: url });
    expect(await migrate(pool, MIGRATIONS, silentLogger)).toBe(0);
    const { rows } = await pool.query(
      "SELECT hypertable_name FROM timescaledb_information.hypertables WHERE hypertable_name = 'samples'",
    );
    expect(rows).toHaveLength(1);
    await pool.end();
  });

  it('stores a session, its laps and samples', async () => {
    const id = randomUUID();
    const t0 = Date.parse('2026-10-29T12:00:00Z');
    await store.recordEvent({
      type: 'SessionStarted',
      game: 'forza-horizon',
      sessionId: id,
      at: t0,
      carId: '42',
    });
    await store.insertSamples(
      Array.from({ length: 40 }, (_, i) => ({
        time: t0 + i * 50,
        sessionId: id,
        lapNumber: i < 20 ? 1 : 2,
        lapTimeS: (i % 20) * 0.05,
        lapDistanceM: (i % 20) * 2,
        speedMps: 40 + i,
        gear: 3,
        posX: i,
        posZ: -i,
      })),
    );
    for (const [lapNumber, lapTimeS] of [
      [1, 61.5],
      [2, 60.25],
    ]) {
      await store.recordEvent({
        type: 'LapCompleted',
        game: 'forza-horizon',
        sessionId: id,
        at: t0 + lapNumber * 61_000,
        lapNumber,
        lapTimeS,
      });
    }
    await store.recordEvent({
      type: 'SessionEnded',
      game: 'forza-horizon',
      sessionId: id,
      at: t0 + 130_000,
      reason: 'race-off',
    });

    const detail = await store.getSession(id);
    expect(detail).toEqual({
      id,
      game: 'forza-horizon',
      carId: '42',
      startedAt: '2026-10-29T12:00:00.000Z',
      endedAt: '2026-10-29T12:02:10.000Z',
      endReason: 'race-off',
      lapCount: 2,
      bestLapS: 60.25,
      laps: [
        {
          lapNumber: 1,
          lapTimeS: 61.5,
          completedAt: '2026-10-29T12:01:01.000Z',
        },
        {
          lapNumber: 2,
          lapTimeS: 60.25,
          completedAt: '2026-10-29T12:02:02.000Z',
        },
      ],
    });

    const lap2 = await store.getLapSamples(id, 2);
    expect(lap2).toHaveLength(20);
    expect(lap2[0]).toEqual({
      time: '2026-10-29T12:00:01.000Z',
      lapTimeS: 0,
      lapDistanceM: 0,
      speedMps: 60,
      gear: 3,
      x: 20,
      z: -20,
    });

    const listed = await store.listSessions({ limit: 10 });
    expect(listed.map((s) => s.id)).toContain(id);
    expect(
      await store.listSessions({ limit: 10, before: new Date(t0) }),
    ).toEqual([]);
  });

  it('ignores duplicate events', async () => {
    const id = randomUUID();
    const started = {
      type: 'SessionStarted' as const,
      game: 'forza-horizon' as const,
      sessionId: id,
      at: Date.now(),
    };
    const lap = {
      type: 'LapCompleted' as const,
      game: 'forza-horizon' as const,
      sessionId: id,
      at: Date.now(),
      lapNumber: 1,
      lapTimeS: 70,
    };
    await store.recordEvent(started);
    await store.recordEvent(started);
    await store.recordEvent(lap);
    await store.recordEvent(lap);
    expect((await store.getSession(id))?.lapCount).toBe(1);
  });

  it('closes sessions left open by a crash at their last sample', async () => {
    const id = randomUUID();
    const t0 = Date.parse('2026-10-29T13:00:00Z');
    await store.recordEvent({
      type: 'SessionStarted',
      game: 'forza-motorsport',
      sessionId: id,
      at: t0,
    });
    await store.insertSamples([{ time: t0 + 5000, sessionId: id }]);
    // A session opened by the current instance is left alone.
    const current = randomUUID();
    await store.recordEvent({
      type: 'SessionStarted',
      game: 'forza-motorsport',
      sessionId: current,
      at: t0 + 60_000,
    });
    expect(
      await store.closeDanglingSessions(new Date(t0 + 30_000)),
    ).toBeGreaterThanOrEqual(1);
    expect((await store.getSession(current))?.endedAt).toBeUndefined();
    expect(await store.getSession(id)).toMatchObject({
      endReason: 'interrupted',
      endedAt: '2026-10-29T13:00:05.000Z',
    });
  });

  it('creates the first admin exactly once, even concurrently', async () => {
    const user = (n: number) => ({
      email: `admin${n}@example.com`,
      displayName: `Admin ${n}`,
      passwordHash: 'hash',
    });
    const results = await Promise.all(
      [1, 2, 3].map((n) => store.createFirstAdmin(user(n))),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await store.countUsers()).toBe(1);
    expect(await store.createFirstAdmin(user(4))).toBeNull();
  });

  it('manages login sessions by token hash', async () => {
    const admin =
      (await store.findUserByEmail('admin1@example.com')) ??
      (await store.findUserByEmail('admin2@example.com')) ??
      (await store.findUserByEmail('admin3@example.com'));
    expect(admin?.role).toBe('admin');
    if (!admin) return;

    const hashA = Buffer.alloc(32, 1);
    const hashB = Buffer.alloc(32, 2);
    const future = new Date(Date.now() + 60_000);
    const a = await store.createAuthSession({
      userId: admin.id,
      tokenHash: hashA,
      expiresAt: future,
      ip: '1.2.3.4',
    });
    await store.createAuthSession({
      userId: admin.id,
      tokenHash: hashB,
      expiresAt: future,
    });

    expect((await store.findAuthSession(hashA))?.user).toEqual({
      id: admin.id,
      email: admin.email,
      displayName: admin.displayName,
      role: 'admin',
    });

    await store.extendAuthSession(a.id, new Date(Date.now() - 1000));
    expect(await store.findAuthSession(hashA)).toBeNull(); // expired

    await store.extendAuthSession(a.id, future);
    expect(await store.deleteUserAuthSessions(admin.id, a.id)).toBe(1);
    expect(await store.findAuthSession(hashB)).toBeNull();
    expect(await store.findAuthSession(hashA)).not.toBeNull();

    await store.deleteAuthSession(hashA);
    expect(await store.findAuthSession(hashA)).toBeNull();

    await store.setPasswordHash(admin.id, 'new-hash');
    expect((await store.findUserById(admin.id))?.passwordHash).toBe('new-hash');
  });
});
