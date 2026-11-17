import { runCli } from '../cli';
import { MemoryStore } from '../testing/memory-store';
import { AuthService, SESSION_TTL_MS } from './auth-service';
import { createRateLimiter } from './rate-limit';

const DAY = 24 * 60 * 60 * 1000;
const meta = {};

describe('AuthService', () => {
  let store: MemoryStore;
  let now: number;
  let auth: AuthService;

  beforeEach(async () => {
    store = new MemoryStore();
    now = Date.parse('2026-11-17T12:00:00Z');
    store.now = () => now;
    auth = new AuthService(store, () => now);
    await auth.setup(
      { email: 'a@example.com', displayName: 'A', password: 'long password 1' },
      meta,
    );
  });

  it('stores only a hash of the session token', async () => {
    const login = await auth.login('a@example.com', 'long password 1', meta);
    expect(login?.token).toBeTruthy();
    const stored = store.authSessions.map((s) =>
      s.tokenHash.toString('base64url'),
    );
    expect(stored).not.toContain(login?.token);
  });

  it('slides the expiry forward, at most once a day', async () => {
    const login = await auth.login('a@example.com', 'long password 1', meta);
    const session = () => store.authSessions[store.authSessions.length - 1];
    const firstExpiry = session().expiresAt.getTime();

    now += DAY / 2;
    await auth.authenticate(login?.token);
    expect(session().expiresAt.getTime()).toBe(firstExpiry);

    now += DAY;
    await auth.authenticate(login?.token);
    expect(session().expiresAt.getTime()).toBe(now + SESSION_TTL_MS);
  });

  it('rejects expired sessions', async () => {
    const login = await auth.login('a@example.com', 'long password 1', meta);
    now += SESSION_TTL_MS + 1;
    expect(await auth.authenticate(login?.token)).toBeNull();
  });

  it('resets a password from the command line and logs the user out', async () => {
    const login = await auth.login('a@example.com', 'long password 1', meta);
    const lines: string[] = [];
    expect(
      await runCli(['user:reset-password', 'A@example.com'], store, (l) =>
        lines.push(l),
      ),
    ).toBe(0);
    const password = lines[0].split(': ')[1];
    expect(password.length).toBeGreaterThanOrEqual(16);
    expect(await auth.authenticate(login?.token)).toBeNull();
    expect(await auth.login('a@example.com', password, meta)).not.toBeNull();

    expect(
      await runCli(
        ['user:reset-password', 'x@example.com'],
        store,
        () => undefined,
      ),
    ).toBe(1);
    expect(await runCli(['user:reset-password'], store, () => undefined)).toBe(
      2,
    );
  });
});

describe('createRateLimiter', () => {
  it('allows up to the limit per window, per key', () => {
    let t = 0;
    const limiter = createRateLimiter(2, 1000, () => t);
    expect(limiter.hit('a')).toBe(true);
    expect(limiter.hit('a')).toBe(true);
    expect(limiter.hit('a')).toBe(false);
    expect(limiter.hit('b')).toBe(true);
    t = 1000;
    expect(limiter.hit('a')).toBe(true);
  });
});
