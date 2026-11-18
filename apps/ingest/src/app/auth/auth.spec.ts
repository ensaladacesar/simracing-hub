import { WS_PATH } from '@simracing/telemetry-core';
import WebSocket from 'ws';
import { startIngest, type IngestApp } from '../app';
import type { IngestConfig } from '../config';
import { silentLogger } from '../logger';
import { MemoryStore } from '../testing/memory-store';

const config: IngestConfig = {
  host: '127.0.0.1',
  httpPort: 0,
  wsMaxHz: 60,
  sampleHz: 20,
  sessionTimeoutMs: 30_000,
  sources: [],
};

const ADMIN = {
  email: 'Admin@Example.com',
  password: 'correct horse battery',
  displayName: 'Admin',
};

/** Authentication over HTTP and the WebSocket, end to end. */
describe('authentication', () => {
  let app: IngestApp;
  let store: MemoryStore;

  const url = (path: string) => `http://127.0.0.1:${app.httpPort}${path}`;
  const post = (
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
  ) =>
    fetch(url(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const cookieOf = (res: Response) =>
    (res.headers.get('set-cookie') ?? '').split(';')[0];
  const me = (cookie: string) =>
    fetch(url('/api/auth/me'), { headers: { cookie } });

  beforeEach(async () => {
    store = new MemoryStore();
    app = await startIngest(config, silentLogger, { store });
  });
  afterEach(() => app.close());

  it('creates the first account as admin, only once', async () => {
    expect(await (await fetch(url('/api/auth/state'))).json()).toEqual({
      authEnabled: true,
      needsSetup: true,
    });

    const res = await post('/api/auth/setup', ADMIN);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      email: 'admin@example.com',
      displayName: 'Admin',
      role: 'admin',
    });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/^srh_session=/);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).not.toMatch(/Secure/i); // plain HTTP on the LAN
    expect(store.users[0].passwordHash).toMatch(/^\$argon2id\$/);

    expect((await post('/api/auth/setup', ADMIN)).status).toBe(409);
    expect(await (await fetch(url('/api/auth/state'))).json()).toMatchObject({
      needsSetup: false,
    });
  });

  it('rejects weak or malformed setup input', async () => {
    expect(
      (await post('/api/auth/setup', { ...ADMIN, password: 'short' })).status,
    ).toBe(400);
    expect(
      (await post('/api/auth/setup', { ...ADMIN, email: 'not-an-email' }))
        .status,
    ).toBe(400);
  });

  it('logs in and out, without revealing which emails exist', async () => {
    await post('/api/auth/setup', ADMIN);

    const wrongPassword = await post('/api/auth/login', {
      email: ADMIN.email,
      password: 'wrong password!',
    });
    const unknownEmail = await post('/api/auth/login', {
      email: 'nobody@example.com',
      password: 'wrong password!',
    });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownEmail.json());

    const ok = await post('/api/auth/login', {
      email: '  ADMIN@example.com ',
      password: ADMIN.password,
    });
    expect(ok.status).toBe(200);
    const cookie = cookieOf(ok);
    expect(await (await me(cookie)).json()).toMatchObject({ role: 'admin' });

    expect((await post('/api/auth/logout', {}, { cookie })).status).toBe(204);
    expect((await me(cookie)).status).toBe(401);
  });

  it('changes the password and logs out the other sessions', async () => {
    const first = cookieOf(await post('/api/auth/setup', ADMIN));
    const second = cookieOf(await post('/api/auth/login', ADMIN));

    expect(
      (
        await post(
          '/api/auth/password',
          { currentPassword: 'nope', newPassword: 'another long password' },
          { cookie: first },
        )
      ).status,
    ).toBe(400);

    const changed = await post(
      '/api/auth/password',
      { currentPassword: ADMIN.password, newPassword: 'another long password' },
      { cookie: first },
    );
    expect(changed.status).toBe(204);
    expect((await me(first)).status).toBe(200);
    expect((await me(second)).status).toBe(401);
    expect((await post('/api/auth/login', ADMIN)).status).toBe(401);
    expect(
      (
        await post('/api/auth/login', {
          email: ADMIN.email,
          password: 'another long password',
        })
      ).status,
    ).toBe(200);
  });

  it('limits repeated failures per email', async () => {
    await post('/api/auth/setup', ADMIN);
    for (let i = 0; i < 8; i++) {
      await post('/api/auth/login', {
        email: ADMIN.email,
        password: 'wrong!!',
      });
    }
    // Even the right password is refused until the window passes.
    expect((await post('/api/auth/login', ADMIN)).status).toBe(429);
  });

  it('blocks cross-site and non-JSON writes', async () => {
    expect(
      (
        await post('/api/auth/login', ADMIN, {
          origin: 'https://evil.example',
        })
      ).status,
    ).toBe(403);
    const textPlain = await fetch(url('/api/auth/login'), {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify(ADMIN),
    });
    expect(textPlain.status).toBe(415);
  });

  it('accepts same-site writes behind a proxy that rewrites Host', async () => {
    // nginx forwards Host without the port unless told otherwise; the
    // browser's Origin always has it. X-Forwarded-Host settles it.
    const res = await post(
      '/api/auth/login',
      { email: 'nobody@example.com', password: 'whatever' },
      {
        origin: 'http://192.168.1.50:8080',
        'x-forwarded-host': '192.168.1.50:8080',
      },
    );
    expect(res.status).toBe(401); // past the CSRF check; no such user
  });

  it('marks the cookie Secure when the request came over HTTPS', async () => {
    const res = await post('/api/auth/setup', ADMIN, {
      'x-forwarded-proto': 'https',
    });
    expect(res.headers.get('set-cookie')).toMatch(/Secure/i);
  });

  it('protects the API but keeps /health public', async () => {
    expect((await fetch(url('/api/sessions'))).status).toBe(401);
    expect((await fetch(url('/health'))).status).toBe(200);
  });

  it('only accepts WebSocket connections with a valid session', async () => {
    const connect = (cookie?: string) =>
      new Promise<'open' | number>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${app.httpPort}${WS_PATH}`, {
          headers: cookie ? { cookie } : {},
        });
        ws.once('open', () => {
          ws.close();
          resolve('open');
        });
        ws.once('unexpected-response', (_req, res) =>
          resolve(res.statusCode ?? 0),
        );
        ws.once('error', () => resolve(0));
      });

    expect(await connect()).toBe(401);
    expect(await connect('srh_session=forged')).toBe(401);
    const cookie = cookieOf(await post('/api/auth/setup', ADMIN));
    expect(await connect(cookie)).toBe('open');
  });
});

describe('authentication disabled (no database)', () => {
  it('leaves the API and WebSocket open and says so', async () => {
    const app = await startIngest(config, silentLogger, { store: null });
    const res = await fetch(`http://127.0.0.1:${app.httpPort}/api/auth/state`);
    expect(await res.json()).toEqual({ authEnabled: false, needsSetup: false });
    await app.close();
  });
});
