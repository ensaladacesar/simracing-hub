import fastifyCookie from '@fastify/cookie';
import { compareLaps, toCompareSamples } from '@simracing/analysis';
import {
  API_PREFIX,
  PASSWORD_MIN_LENGTH,
  type AuthState,
  type AuthUser,
} from '@simracing/telemetry-core';
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import { z } from 'zod';
import { SESSION_TTL_MS, type AuthService } from './auth/auth-service';
import { PASSWORD_MAX_LENGTH } from './auth/passwords';
import { createRateLimiter } from './auth/rate-limit';
import { practicePlanFocusSchema } from './coach/coach-agent';
import type { CoachService } from './coach/coach-service';
import type { TelemetryStore } from './db/store';
import type { DebriefService } from './debrief/debrief-service';
import { InstanceCapExceededError, QuotaExceededError } from './llm-usage';
import type { Logger } from './logger';

export const SESSION_COOKIE = 'srh_session';

/** Routes reachable without a session. */
const PUBLIC_ROUTES = new Set([
  '/health',
  `${API_PREFIX}/auth/state`,
  `${API_PREFIX}/auth/setup`,
  `${API_PREFIX}/auth/login`,
  `${API_PREFIX}/auth/logout`,
]);

declare module 'fastify' {
  interface FastifyRequest {
    auth: { user: AuthUser; sessionId: string } | null;
  }
}

export interface HttpServerOptions {
  /** Null when there is no database: auth off, telemetry API answers 503. */
  auth: AuthService | null;
  store: TelemetryStore | null;
  /** Null when there is no ANTHROPIC_API_KEY: debrief endpoint answers 503. */
  debriefService: DebriefService | null;
  /** Null when there is no ANTHROPIC_API_KEY: coach endpoints answer 503. */
  coachService: CoachService | null;
  health: () => unknown;
  logger: Logger;
}

/** Trimmed before validation: mobile keyboards often add a trailing space. */
const emailField = z.string().trim().pipe(z.email().max(254));
const credentials = z.object({
  email: emailField,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
const newPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .max(PASSWORD_MAX_LENGTH);
const setupBody = z.object({
  email: emailField,
  password: newPassword,
  displayName: z.string().trim().min(1).max(60),
});
const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword,
});
const uuid = z.uuid();
const sessionsQuery = z.object({
  limit: z.coerce.number().int().min(1).optional(),
  before: z.iso.datetime({ offset: true }).optional(),
});
// Either "<lapNumber>" (same session) or "<sessionId>:<lapNumber>"; omitted
// to use the track's marked reference lap instead.
const compareQuery = z.object({ ref: z.string().min(1).optional() });
const setReferenceLapBody = z.object({
  sessionId: uuid,
  lapNumber: z.coerce.number().int().min(0),
});
const debriefBody = z.object({
  lapNumber: z.coerce.number().int().min(0),
  ref: z.string().min(1).optional(),
});
const decidePracticePlanBody = z.object({
  status: z.enum(['accepted', 'rejected']),
  /** Present when the driver edited the plan before accepting it. */
  summary: z.string().min(1).max(600).optional(),
  focus: z.array(practicePlanFocusSchema).min(1).max(5).optional(),
});

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

/**
 * HTTP side of ingest: /health, authentication and the REST API. The
 * WebSocket attaches to `app.server` separately (ws-gateway.ts).
 */
export function createHttpServer(options: HttpServerOptions): FastifyInstance {
  const { auth, store, debriefService, coachService, logger } = options;
  // Behind nginx (and Cloudflare): trust X-Forwarded-* for protocol and IP.
  const app = Fastify({
    logger: false,
    trustProxy: true,
    bodyLimit: 64 * 1024,
  });

  app.register(fastifyCookie);
  // JSON only: a cross-site form or "simple" text/plain request can't post.
  app.removeContentTypeParser('text/plain');
  app.decorateRequest('auth', null);

  // CSRF: requests that change state must come from this same site.
  // request.host honours X-Forwarded-Host (trustProxy), so a proxy that
  // rewrites Host doesn't break the comparison.
  app.addHook('onRequest', async (request, reply) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
    const origin = request.headers.origin;
    if (origin && originHost(origin) !== request.host) {
      return reply.code(403).send({ error: 'cross-site request' });
    }
  });

  app.addHook('preHandler', async (request, reply) => {
    const path = request.url.split('?')[0];
    if (!auth || path === '/health') return;
    request.auth = await auth.authenticate(request.cookies[SESSION_COOKIE]);
    if (!request.auth && !PUBLIC_ROUTES.has(path)) {
      return reply.code(401).send({ error: 'not authenticated' });
    }
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof z.ZodError) {
      return reply.code(400).send({
        error: 'invalid request',
        issues: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    }
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) {
      logger.error('HTTP request failed', {
        method: request.method,
        path: request.url.split('?')[0],
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return reply.code(status).send({
      error: status >= 500 ? 'internal error' : (error as Error).message,
    });
  });
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ error: 'not found' }),
  );

  app.get('/health', async () => options.health());

  registerAuthRoutes(app, auth);

  // --- Telemetry history -----------------------------------------------------
  const requireStore = (reply: FastifyReply): TelemetryStore | null => {
    if (!store) {
      void reply
        .code(503)
        .send({ error: 'persistence is disabled (no DATABASE_URL)' });
      return null;
    }
    return store;
  };

  app.get(`${API_PREFIX}/sessions`, async (request, reply) => {
    const s = requireStore(reply);
    if (!s) return reply;
    const query = sessionsQuery.parse(request.query);
    return s.listSessions({
      limit: Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT),
      before: query.before ? new Date(query.before) : undefined,
    });
  });

  app.get<{ Params: { id: string } }>(
    `${API_PREFIX}/sessions/:id`,
    async (request, reply) => {
      const s = requireStore(reply);
      if (!s) return reply;
      const id = uuid.parse(request.params.id);
      const session = await s.getSession(id);
      if (!session) return reply.code(404).send({ error: 'session not found' });
      return session;
    },
  );

  app.get<{ Params: { id: string; lap: string } }>(
    `${API_PREFIX}/sessions/:id/laps/:lap/samples`,
    async (request, reply) => {
      const s = requireStore(reply);
      if (!s) return reply;
      const id = uuid.parse(request.params.id);
      const lap = z.coerce.number().int().min(0).parse(request.params.lap);
      return s.getLapSamples(id, lap);
    },
  );

  app.get<{
    Params: { id: string; lap: string };
    Querystring: { ref?: string };
  }>(`${API_PREFIX}/sessions/:id/laps/:lap/compare`, async (request, reply) => {
    const s = requireStore(reply);
    if (!s) return reply;
    const id = uuid.parse(request.params.id);
    const lap = z.coerce.number().int().min(0).parse(request.params.lap);
    const { ref } = compareQuery.parse(request.query);

    let refSessionId: string;
    let refLap: number;
    if (ref) {
      [refSessionId, refLap] = parseLapRef(ref, id);
    } else {
      const session = await s.getSession(id);
      const trackId = session?.trackId;
      const reference = trackId ? await s.getReferenceLap(trackId) : null;
      if (!reference) {
        return reply
          .code(404)
          .send({ error: 'no reference lap set for this track' });
      }
      refSessionId = reference.sessionId;
      refLap = reference.lapNumber;
    }

    const [lapRows, refRows] = await Promise.all([
      s.getLapSamples(id, lap),
      s.getLapSamples(refSessionId, refLap),
    ]);
    const lapSamples = toCompareSamples(lapRows);
    const refSamples = toCompareSamples(refRows);
    if (lapSamples.length === 0 || refSamples.length === 0) {
      return reply.code(404).send({ error: 'lap not found' });
    }
    return compareLaps(lapSamples, refSamples);
  });

  app.post<{ Params: { id: string } }>(
    `${API_PREFIX}/sessions/:id/debrief`,
    async (request, reply) => {
      const s = requireStore(reply);
      if (!s) return reply;
      if (!debriefService) {
        return reply
          .code(503)
          .send({ error: 'debrief is disabled (no ANTHROPIC_API_KEY)' });
      }
      if (!request.auth) return reply.code(401).send({ error: 'not authenticated' });

      const id = uuid.parse(request.params.id);
      const body = debriefBody.parse(request.body);
      const session = await s.getSession(id);
      if (!session) return reply.code(404).send({ error: 'session not found' });

      let refSessionId: string;
      let refLap: number;
      if (body.ref) {
        [refSessionId, refLap] = parseLapRef(body.ref, id);
      } else {
        const trackId = session.trackId;
        const reference = trackId ? await s.getReferenceLap(trackId) : null;
        if (!reference) {
          return reply
            .code(404)
            .send({ error: 'no reference lap set for this track' });
        }
        refSessionId = reference.sessionId;
        refLap = reference.lapNumber;
      }

      const [lapRows, refRows] = await Promise.all([
        s.getLapSamples(id, body.lapNumber),
        s.getLapSamples(refSessionId, refLap),
      ]);
      const lapSamples = toCompareSamples(lapRows);
      const refSamples = toCompareSamples(refRows);
      if (lapSamples.length === 0 || refSamples.length === 0) {
        return reply.code(404).send({ error: 'lap not found' });
      }
      const comparison = compareLaps(lapSamples, refSamples);

      try {
        return await debriefService.generateDebrief(
          request.auth.user.id,
          session.trackId,
          comparison,
        );
      } catch (err) {
        if (err instanceof QuotaExceededError) {
          return reply
            .code(429)
            .send({ error: 'monthly debrief quota exceeded' });
        }
        if (err instanceof InstanceCapExceededError) {
          return reply
            .code(503)
            .send({ error: 'instance debrief budget exceeded for this month' });
        }
        throw err;
      }
    },
  );

  app.post<{ Params: { id: string } }>(
    `${API_PREFIX}/sessions/:id/coach`,
    async (request, reply) => {
      const s = requireStore(reply);
      if (!s) return reply;
      if (!coachService) {
        return reply
          .code(503)
          .send({ error: 'coach is disabled (no ANTHROPIC_API_KEY)' });
      }
      if (!request.auth) return reply.code(401).send({ error: 'not authenticated' });

      const id = uuid.parse(request.params.id);
      const session = await s.getSession(id);
      if (!session) return reply.code(404).send({ error: 'session not found' });
      if (!session.trackId) {
        return reply
          .code(422)
          .send({ error: 'session has no track; cannot propose a practice plan' });
      }

      try {
        const plan = await coachService.proposePlan(
          request.auth.user.id,
          session.trackId,
          id,
        );
        return reply.code(201).send(plan);
      } catch (err) {
        if (err instanceof QuotaExceededError) {
          return reply.code(429).send({ error: 'monthly AI quota exceeded' });
        }
        if (err instanceof InstanceCapExceededError) {
          return reply
            .code(503)
            .send({ error: 'instance AI budget exceeded for this month' });
        }
        throw err;
      }
    },
  );

  app.get<{ Params: { id: string } }>(
    `${API_PREFIX}/coach/plans/:id`,
    async (request, reply) => {
      const s = requireStore(reply);
      if (!s) return reply;
      if (!request.auth) return reply.code(401).send({ error: 'not authenticated' });

      const id = uuid.parse(request.params.id);
      const plan = await s.getPracticePlan(id);
      if (!plan || plan.userId !== request.auth.user.id) {
        return reply.code(404).send({ error: 'practice plan not found' });
      }
      return plan;
    },
  );

  app.put<{ Params: { id: string } }>(
    `${API_PREFIX}/coach/plans/:id`,
    async (request, reply) => {
      const s = requireStore(reply);
      if (!s) return reply;
      if (!request.auth) return reply.code(401).send({ error: 'not authenticated' });

      const id = uuid.parse(request.params.id);
      const existing = await s.getPracticePlan(id);
      if (!existing || existing.userId !== request.auth.user.id) {
        return reply.code(404).send({ error: 'practice plan not found' });
      }

      const body = decidePracticePlanBody.parse(request.body);
      const plan = await s.decidePracticePlan(id, body);
      if (!plan) {
        return reply
          .code(409)
          .send({ error: 'practice plan already decided' });
      }
      return plan;
    },
  );

  app.get<{ Params: { trackId: string } }>(
    `${API_PREFIX}/tracks/:trackId/reference-lap`,
    async (request, reply) => {
      const s = requireStore(reply);
      if (!s) return reply;
      const reference = await s.getReferenceLap(request.params.trackId);
      if (!reference) {
        return reply.code(404).send({ error: 'no reference lap set' });
      }
      return reference;
    },
  );

  app.put<{ Params: { trackId: string } }>(
    `${API_PREFIX}/tracks/:trackId/reference-lap`,
    async (request, reply) => {
      const s = requireStore(reply);
      if (!s) return reply;
      const body = setReferenceLapBody.parse(request.body);
      await s.setReferenceLap(request.params.trackId, body);
      return reply.code(204).send();
    },
  );

  return app;
}

/** `"<lapNumber>"` compares within the same session; `"<sessionId>:<lapNumber>"` crosses sessions. */
function parseLapRef(ref: string, defaultSessionId: string): [string, number] {
  const sep = ref.indexOf(':');
  if (sep === -1) {
    return [defaultSessionId, z.coerce.number().int().min(0).parse(ref)];
  }
  return [
    uuid.parse(ref.slice(0, sep)),
    z.coerce.number().int().min(0).parse(ref.slice(sep + 1)),
  ];
}

function registerAuthRoutes(
  app: FastifyInstance,
  auth: AuthService | null,
): void {
  // 20 attempts per IP and 8 failures per email, every 15 minutes.
  const byIp = createRateLimiter(20, 15 * 60 * 1000);
  const failuresByEmail = createRateLimiter(8, 15 * 60 * 1000);

  const setCookie = (
    request: FastifyRequest,
    reply: FastifyReply,
    token: string,
  ) =>
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      // HTTPS through the Cloudflare tunnel; plain HTTP on the LAN.
      secure: request.protocol === 'https',
      path: '/',
      maxAge: SESSION_TTL_MS / 1000,
    });
  const meta = (request: FastifyRequest) => ({
    ip: request.ip,
    userAgent: request.headers['user-agent'],
  });
  const disabled = (reply: FastifyReply) =>
    reply.code(404).send({ error: 'authentication is disabled' });

  app.get(`${API_PREFIX}/auth/state`, async (): Promise<AuthState> => ({
    authEnabled: auth !== null,
    needsSetup: auth ? await auth.needsSetup() : false,
  }));

  app.post(`${API_PREFIX}/auth/setup`, async (request, reply) => {
    if (!auth) return disabled(reply);
    const body = setupBody.parse(request.body);
    const result = await auth.setup(body, meta(request));
    if (!result) return reply.code(409).send({ error: 'already set up' });
    setCookie(request, reply, result.token);
    return reply.code(201).send(result.user);
  });

  app.post(`${API_PREFIX}/auth/login`, async (request, reply) => {
    if (!auth) return disabled(reply);
    const body = credentials.parse(request.body);
    const emailKey = body.email.trim().toLowerCase();
    if (!byIp.hit(request.ip) || failuresByEmail.blocked(emailKey)) {
      return reply.code(429).send({ error: 'too many attempts, try later' });
    }
    const result = await auth.login(body.email, body.password, meta(request));
    if (!result) {
      failuresByEmail.hit(emailKey);
      return reply.code(401).send({ error: 'invalid email or password' });
    }
    failuresByEmail.reset(emailKey);
    setCookie(request, reply, result.token);
    return result.user;
  });

  app.post(`${API_PREFIX}/auth/logout`, async (request, reply) => {
    if (auth) await auth.logout(request.cookies[SESSION_COOKIE]);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.code(204).send();
  });

  app.get(`${API_PREFIX}/auth/me`, async (request, reply) => {
    if (!auth) return disabled(reply);
    return request.auth?.user;
  });

  app.post(`${API_PREFIX}/auth/password`, async (request, reply) => {
    if (!auth || !request.auth) return disabled(reply);
    const body = changePasswordBody.parse(request.body);
    const ok = await auth.changePassword(
      request.auth.user.id,
      request.auth.sessionId,
      body.currentPassword,
      body.newPassword,
    );
    if (!ok)
      return reply.code(400).send({ error: 'current password is wrong' });
    return reply.code(204).send();
  });
}

function originHost(origin: string): string | undefined {
  try {
    return new URL(origin).host;
  } catch {
    return undefined; // e.g. "null" from sandboxed frames
  }
}

/** Reads one cookie from a raw Cookie header (for the WebSocket upgrade). */
export function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return undefined;
}
