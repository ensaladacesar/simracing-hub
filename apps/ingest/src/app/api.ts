import type { IncomingMessage, ServerResponse } from 'node:http';
import { API_PREFIX } from '@simracing/telemetry-core';
import type { TelemetryStore } from './db/store';
import type { Logger } from './logger';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * REST endpoints for stored sessions:
 *   GET /api/sessions?limit=50&before=<ISO date>
 *   GET /api/sessions/:id
 *   GET /api/sessions/:id/laps/:lap/samples
 * Returns false when the path is not an API route.
 */
export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  store: TelemetryStore | null,
  logger: Logger,
): Promise<boolean> {
  if (!url.pathname.startsWith(`${API_PREFIX}/`)) return false;
  try {
    if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
    if (!store)
      throw new HttpError(503, 'persistence is disabled (no DATABASE_URL)');
    json(res, 200, await route(url, store));
  } catch (err) {
    if (err instanceof HttpError) {
      json(res, err.status, { error: err.message });
    } else {
      logger.error('API request failed', {
        path: url.pathname,
        error: err instanceof Error ? err.message : String(err),
      });
      json(res, 500, { error: 'internal error' });
    }
  }
  return true;
}

async function route(url: URL, store: TelemetryStore): Promise<unknown> {
  const parts = url.pathname.slice(API_PREFIX.length + 1).split('/');

  if (parts.length === 1 && parts[0] === 'sessions') {
    return store.listSessions({
      limit: parseLimit(url.searchParams.get('limit')),
      before: parseDate(url.searchParams.get('before')),
    });
  }

  if (parts[0] === 'sessions' && parts.length >= 2) {
    const id = parts[1];
    if (!UUID.test(id)) throw new HttpError(400, 'invalid session id');

    if (parts.length === 2) {
      const session = await store.getSession(id);
      if (!session) throw new HttpError(404, 'session not found');
      return session;
    }

    if (parts.length === 5 && parts[2] === 'laps' && parts[4] === 'samples') {
      const lap = Number(parts[3]);
      if (!Number.isInteger(lap) || lap < 0) {
        throw new HttpError(400, 'invalid lap number');
      }
      return store.getLapSamples(id, lap);
    }
  }

  throw new HttpError(404, 'not found');
}

function parseLimit(raw: string | null): number {
  if (raw === null) return DEFAULT_LIMIT;
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1) {
    throw new HttpError(400, 'invalid limit');
  }
  return Math.min(limit, MAX_LIMIT);
}

function parseDate(raw: string | null): Date | undefined {
  if (raw === null) return undefined;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, 'invalid before');
  return date;
}

export function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}
