import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  WS_PATH,
  type GameId,
  type GameSource,
  type ServerMessage,
  type TelemetryEvent,
  type TelemetryFrame,
} from '@simracing/telemetry-core';
import { WebSocket, WebSocketServer } from 'ws';
import type { Logger } from './logger';
import { createThrottle, type Throttle } from './throttle';

/** Skip a client while it has this much unsent data (slow network). */
const MAX_BUFFERED_BYTES = 1024 * 1024;

export interface WsGateway {
  publish(frame: TelemetryFrame): void;
  /** Events are not throttled. */
  publishEvent(event: TelemetryEvent): void;
  clientCount(): number;
  /** Frames not sent to a client because it was falling behind. */
  slowClientDrops(): number;
  close(): Promise<void>;
}

export interface WsGatewayOptions {
  maxHz: number;
  sources: () => GameSource[];
  logger: Logger;
  /** Decides whether an upgrade request may connect (session cookie). */
  authorize?: (req: IncomingMessage) => Promise<boolean>;
}

export function createWsGateway(
  server: Server,
  options: WsGatewayOptions,
): WsGateway {
  // noServer: upgrades are handled below so they can be authorised first.
  const wss = new WebSocketServer({ noServer: true });

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path !== WS_PATH) {
      socket.destroy();
      return;
    }
    const authorize = options.authorize ?? (async () => true);
    authorize(req).then(
      (allowed) => {
        if (!allowed) {
          socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
          return;
        }
        wss.handleUpgrade(req, socket, head, (client) =>
          wss.emit('connection', client, req),
        );
      },
      () => socket.destroy(),
    );
  };
  server.on('upgrade', onUpgrade);
  const throttles = new Map<GameId, Throttle<TelemetryFrame>>();
  const intervalMs = 1000 / options.maxHz;
  let slowDrops = 0;

  const send = (client: WebSocket, data: string) => {
    if (client.readyState !== WebSocket.OPEN) return;
    if (client.bufferedAmount > MAX_BUFFERED_BYTES) {
      slowDrops++;
      return;
    }
    client.send(data);
  };

  const broadcast = (message: ServerMessage) => {
    if (wss.clients.size === 0) return;
    const data = JSON.stringify(message);
    for (const client of wss.clients) send(client, data);
  };

  wss.on('connection', (client, req) => {
    options.logger.info('WebSocket client connected', {
      from: req.socket.remoteAddress,
      clients: wss.clients.size,
    });
    const hello: ServerMessage = {
      type: 'hello',
      sources: options.sources(),
      maxHz: options.maxHz,
    };
    send(client, JSON.stringify(hello));
    client.on('close', () =>
      options.logger.info('WebSocket client disconnected', {
        clients: wss.clients.size,
      }),
    );
  });

  return {
    publish(frame) {
      let throttle = throttles.get(frame.game);
      if (!throttle) {
        throttle = createThrottle(intervalMs, (f) =>
          broadcast({ type: 'frame', frame: f }),
        );
        throttles.set(frame.game, throttle);
      }
      throttle.push(frame);
    },
    publishEvent(event) {
      broadcast({ type: 'event', event });
    },
    clientCount: () => wss.clients.size,
    slowClientDrops: () => slowDrops,
    close() {
      server.off('upgrade', onUpgrade);
      for (const throttle of throttles.values()) throttle.dispose();
      for (const client of wss.clients) client.terminate();
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
