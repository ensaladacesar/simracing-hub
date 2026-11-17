import { createSocket } from 'node:dgram';
import type { TelemetryFrame } from '@simracing/telemetry-core';
import type { SourceConfig } from './config';
import type { Logger } from './logger';
import type { PacketKind } from './raw-capture';

export interface SourceStats {
  received: number;
  parsed: number;
  /** Valid packets without a frame, e.g. WRC session_start. */
  control: number;
  dropped: Record<string, number>;
  lastPacketAt?: number;
}

export interface UdpListener {
  game: SourceConfig['game'];
  /** Actual bound port. */
  port: number;
  stats: SourceStats;
  close(): Promise<void>;
}

/** Repeated drop logs for the same reason are summarized at most this often. */
const DROP_LOG_INTERVAL_MS = 10_000;

export function startUdpListener(
  source: SourceConfig,
  host: string,
  onFrame: (frame: TelemetryFrame) => void,
  logger: Logger,
  /** Optional raw packet recorder (see raw-capture.ts). */
  capture?: (data: Uint8Array, kind: PacketKind, reason?: string) => void,
): Promise<UdpListener> {
  const socket = createSocket('udp4');
  const stats: SourceStats = {
    received: 0,
    parsed: 0,
    control: 0,
    dropped: {},
  };
  const dropLog = new Map<string, { loggedAt: number; suppressed: number }>();

  const logDrop = (reason: string, detail: string, from: string) => {
    const now = Date.now();
    const entry = dropLog.get(reason);
    if (entry && now - entry.loggedAt < DROP_LOG_INTERVAL_MS) {
      entry.suppressed++;
      return;
    }
    logger.warn('Dropped packet', {
      game: source.game,
      reason,
      detail,
      from,
      ...(entry?.suppressed ? { similarSinceLastLog: entry.suppressed } : {}),
    });
    dropLog.set(reason, { loggedAt: now, suppressed: 0 });
  };

  socket.on('message', (msg, rinfo) => {
    const receivedAt = Date.now();
    stats.received++;
    stats.lastPacketAt = receivedAt;
    const result = source.parser(msg, { receivedAt });
    if (result.ok) {
      stats.parsed++;
      capture?.(msg, 'frame');
      onFrame(result.frame);
    } else if (result.reason === 'control-packet') {
      stats.control++;
      capture?.(msg, 'control');
    } else {
      stats.dropped[result.reason] = (stats.dropped[result.reason] ?? 0) + 1;
      capture?.(msg, 'dropped', result.reason);
      logDrop(result.reason, result.detail, `${rinfo.address}:${rinfo.port}`);
    }
  });

  return new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.bind(source.port, host, () => {
      socket.off('error', reject);
      socket.on('error', (err) =>
        logger.error('UDP socket error', {
          game: source.game,
          error: err.message,
        }),
      );
      resolve({
        game: source.game,
        port: socket.address().port,
        stats,
        close: () => new Promise((done) => socket.close(() => done())),
      });
    });
  });
}
