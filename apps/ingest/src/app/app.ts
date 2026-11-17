import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TelemetryEvent, TelemetryFrame } from '@simracing/telemetry-core';
import { handleApi, json } from './api';
import type { IngestConfig } from './config';
import { PgStore } from './db/pg-store';
import type { TelemetryStore } from './db/store';
import type { Logger } from './logger';
import { createRawCapture } from './raw-capture';
import { DEFAULT_RECORDER_OPTIONS, Recorder } from './recorder';
import { SessionTracker } from './session-tracker';
import { startUdpListener, type UdpListener } from './udp-listener';
import { createWsGateway } from './ws-gateway';

export interface IngestApp {
  httpPort: number;
  listeners: UdpListener[];
  close(): Promise<void>;
}

export interface IngestDeps {
  /** Overrides the store built from `config.databaseUrl` (tests). */
  store?: TelemetryStore | null;
}

export async function startIngest(
  config: IngestConfig,
  logger: Logger,
  deps: IngestDeps = {},
): Promise<IngestApp> {
  const startedAt = Date.now();
  const listeners: UdpListener[] = [];

  const store =
    deps.store !== undefined ? deps.store : await openStore(config, logger);
  const recorder = store
    ? new Recorder(
        store,
        { ...DEFAULT_RECORDER_OPTIONS, sampleHz: config.sampleHz },
        logger,
      )
    : null;
  const tracker = new SessionTracker({ timeoutMs: config.sessionTimeoutMs });

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/health') {
      return json(res, 200, {
        status: 'ok',
        uptimeS: Math.round((Date.now() - startedAt) / 1000),
        sources: listeners.map(({ game, port, stats }) => ({
          game,
          port,
          ...stats,
        })),
        ws: {
          clients: gateway.clientCount(),
          slowClientDrops: gateway.slowClientDrops(),
        },
        db: recorder
          ? { enabled: true, ...recorder.stats }
          : { enabled: false },
      });
    }
    void handleApi(req, res, url, store, logger).then((handled) => {
      if (!handled) json(res, 404, { error: 'not found' });
    });
  });

  const gateway = createWsGateway(server, {
    maxHz: config.wsMaxHz,
    sources: () => listeners.map(({ game, port }) => ({ game, port })),
    logger,
  });

  const emit = (events: TelemetryEvent[]) => {
    for (const event of events) {
      logger.info(event.type, { ...event });
      recorder?.recordEvent(event);
      gateway.publishEvent(event);
    }
  };

  const onFrame = (frame: TelemetryFrame) => {
    const { tracked, events } = tracker.process(frame);
    emit(events);
    recorder?.recordFrame(tracked);
    gateway.publish(tracked.frame);
  };

  const sessionTimer = setInterval(() => emit(tracker.tick(Date.now())), 1000);

  const closeAll = async () => {
    clearInterval(sessionTimer);
    await Promise.all(listeners.map((l) => l.close()));
    emit(tracker.endAll('shutdown', Date.now()));
    await recorder?.close();
    await store?.close();
    await gateway.close();
  };

  try {
    for (const source of config.sources) {
      const listener = await startUdpListener(
        source,
        config.host,
        onFrame,
        logger,
        config.rawCapture &&
          createRawCapture(source.game, config.rawCapture, logger),
      );
      listeners.push(listener);
      logger.info('Listening for UDP telemetry', {
        game: listener.game,
        port: listener.port,
      });
    }
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.httpPort, config.host, resolve);
    });
  } catch (err) {
    await closeAll();
    throw err;
  }

  const httpPort = (server.address() as AddressInfo).port;
  logger.info('HTTP and WebSocket server listening', {
    port: httpPort,
    maxHz: config.wsMaxHz,
  });
  if (config.rawCapture) {
    logger.info('Recording raw packets', { ...config.rawCapture });
  }

  // Only once every port is ours: an instance that fails to start (ports
  // taken by a running one) must not touch that instance's open sessions.
  if (store) {
    const closed = await store
      .closeDanglingSessions(new Date(startedAt))
      .catch((err: unknown) => {
        logger.error('Could not close interrupted sessions', {
          error: err instanceof Error ? err.message : String(err),
        });
        return 0;
      });
    if (closed) logger.info('Closed interrupted sessions', { count: closed });
  }

  return {
    httpPort,
    listeners,
    async close() {
      await closeAll();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

async function openStore(
  config: IngestConfig,
  logger: Logger,
): Promise<TelemetryStore | null> {
  if (!config.databaseUrl) {
    logger.warn('DATABASE_URL not set: sessions will not be stored');
    return null;
  }
  const store = await PgStore.connect(config.databaseUrl, logger);
  logger.info('Database ready', { sampleHz: config.sampleHz });
  return store;
}
