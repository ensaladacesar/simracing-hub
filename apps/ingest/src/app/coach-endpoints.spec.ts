import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from './auth/auth-service';
import type { CoachAgent, CoachRequest, CoachResponse } from './coach/coach-agent';
import { CoachService } from './coach/coach-service';
import { createHttpServer } from './http-server';
import { QuotaExceededError } from './llm-usage';
import { silentLogger } from './logger';
import { MemoryStore } from './testing/memory-store';

/**
 * Exercises the coach HTTP routes with a real `CoachService` over a fake
 * `CoachAgent`, so the HTTP-layer logic (auth, param parsing, status-code
 * mapping) is covered even though no test here ever reaches the real
 * Anthropic API. `createHttpServer` is called directly instead of going
 * through `startIngest`, since that always builds a real `ClaudeCoachAgent`
 * when an API key is configured.
 */
describe('coach HTTP endpoints', () => {
  let store: MemoryStore;
  let agent: FakeAgent;
  let app: ReturnType<typeof createHttpServer>;
  let base: string;
  let cookie = '';

  class FakeAgent implements CoachAgent {
    readonly model = 'claude-sonnet-5-5';
    calls: CoachRequest[] = [];
    shouldThrow: Error | null = null;

    async proposePlan(request: CoachRequest): Promise<CoachResponse> {
      this.calls.push(request);
      if (this.shouldThrow) throw this.shouldThrow;
      return {
        plan: {
          summary: 'Enfócate en la curva 3.',
          focus: [{ cornerIndex: 3, action: 'Frena 10 metros antes.' }],
        },
        usage: { inputTokens: 1000, outputTokens: 200 },
      };
    }
  }

  const get = async (path: string) => {
    const res = await fetch(`${base}${path}`, { headers: { cookie } });
    return { status: res.status, body: await res.json() };
  };
  const post = async (path: string, body: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const put = async (path: string, body: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };

  beforeEach(async () => {
    store = new MemoryStore();
    agent = new FakeAgent();
    const coachService = new CoachService({
      agent,
      store,
      config: { monthlyQuotaPerUser: 50, monthlyInstanceCapUsd: 20 },
    });
    app = createHttpServer({
      auth: new AuthService(store),
      store,
      debriefService: null,
      coachService,
      logger: silentLogger,
      health: () => ({ status: 'ok' }),
    });
    await app.listen({ port: 0, host: '127.0.0.1' });
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api`;

    const setupRes = await fetch(`${base}/auth/setup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@example.com',
        password: 'correct horse battery',
        displayName: 'Admin',
      }),
    });
    cookie = (setupRes.headers.get('set-cookie') ?? '').split(';')[0];
  });

  afterEach(() => app.close());

  async function seedSession(trackId?: string): Promise<string> {
    const sessionId = randomUUID();
    await store.recordEvent({
      type: 'SessionStarted',
      sessionId,
      game: 'forza-horizon',
      at: Date.now(),
      trackId,
    });
    return sessionId;
  }

  it('proposes a plan and returns it as created', async () => {
    const sessionId = await seedSession('monza');
    const result = await post(`/sessions/${sessionId}/coach`, {});
    expect(result.status).toBe(201);
    expect(result.body).toMatchObject({
      status: 'proposed',
      trackId: 'monza',
      sessionId,
      summary: 'Enfócate en la curva 3.',
    });
    expect(agent.calls).toHaveLength(1);
  });

  it('404s for a session that does not exist', async () => {
    const result = await post(
      `/sessions/00000000-0000-4000-8000-000000000000/coach`,
      {},
    );
    expect(result.status).toBe(404);
  });

  it('422s for a session with no track', async () => {
    const sessionId = await seedSession(undefined);
    const result = await post(`/sessions/${sessionId}/coach`, {});
    expect(result.status).toBe(422);
  });

  it('maps a quota error to 429', async () => {
    const sessionId = await seedSession('monza');
    agent.shouldThrow = new QuotaExceededError('monthly AI quota exceeded');
    const result = await post(`/sessions/${sessionId}/coach`, {});
    expect(result.status).toBe(429);
  });

  it('fetches a proposed plan and lets the driver accept it', async () => {
    const sessionId = await seedSession('monza');
    const created = await post(`/sessions/${sessionId}/coach`, {});
    const id = created.body.id;

    const fetched = await get(`/coach/plans/${id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.status).toBe('proposed');

    const decided = await put(`/coach/plans/${id}`, { status: 'accepted' });
    expect(decided.status).toBe(200);
    expect(decided.body.status).toBe('accepted');
    expect(decided.body.edited).toBe(false);
  });

  it('lets the driver edit the plan before accepting it', async () => {
    const sessionId = await seedSession('monza');
    const created = await post(`/sessions/${sessionId}/coach`, {});
    const id = created.body.id;

    const decided = await put(`/coach/plans/${id}`, {
      status: 'accepted',
      summary: 'Versión editada.',
      focus: [{ cornerIndex: 7, action: 'Suelta el freno antes.' }],
    });
    expect(decided.status).toBe(200);
    expect(decided.body.summary).toBe('Versión editada.');
    expect(decided.body.edited).toBe(true);
  });

  it('409s deciding a plan twice', async () => {
    const sessionId = await seedSession('monza');
    const created = await post(`/sessions/${sessionId}/coach`, {});
    const id = created.body.id;

    expect((await put(`/coach/plans/${id}`, { status: 'accepted' })).status).toBe(
      200,
    );
    expect(
      (await put(`/coach/plans/${id}`, { status: 'rejected' })).status,
    ).toBe(409);
  });

  it('404s fetching or deciding a plan that does not exist', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    expect((await get(`/coach/plans/${missing}`)).status).toBe(404);
    expect(
      (await put(`/coach/plans/${missing}`, { status: 'accepted' })).status,
    ).toBe(404);
  });
});
