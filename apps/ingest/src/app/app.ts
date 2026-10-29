import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { IngestConfig } from './config';
import type { Logger } from './logger';
import { startUdpListener, type UdpListener } from './udp-listener';
import { createWsGateway } from './ws-gateway';

export interface IngestApp {
  httpPort: number;
  listeners: UdpListener[];
  close(): Promise<void>;
}

export async function startIngest(
  config: IngestConfig,
  logger: Logger,
): Promise<IngestApp> {
  const startedAt = Date.now();
  const listeners: UdpListener[] = [];

  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/health') {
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
      });
    }
    json(res, 404, { error: 'not found' });
  });

  const gateway = createWsGateway(server, {
    maxHz: config.wsMaxHz,
    sources: () => listeners.map(({ game, port }) => ({ game, port })),
    logger,
  });

  try {
    for (const source of config.sources) {
      const listener = await startUdpListener(
        source,
        config.host,
        gateway.publish,
        logger,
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
    await Promise.all(listeners.map((l) => l.close()));
    await gateway.close();
    throw err;
  }

  const httpPort = (server.address() as AddressInfo).port;
  logger.info('HTTP and WebSocket server listening', {
    port: httpPort,
    maxHz: config.wsMaxHz,
  });

  return {
    httpPort,
    listeners,
    async close() {
      await Promise.all(listeners.map((l) => l.close()));
      await gateway.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}
