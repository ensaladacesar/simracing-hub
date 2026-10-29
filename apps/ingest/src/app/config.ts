import { parseForza, type PacketParser } from '@simracing/parsers';
import type { GameId } from '@simracing/telemetry-core';

export interface SourceConfig {
  game: GameId;
  /** UDP port; 0 picks a free port (tests only). */
  port: number;
  parser: PacketParser;
}

export interface IngestConfig {
  /** Interface for both HTTP/WebSocket and UDP. */
  host: string;
  httpPort: number;
  sources: SourceConfig[];
  /** Max frames per second sent to each WebSocket client, per game. */
  wsMaxHz: number;
}

/** Games with a parser. Each can be disabled with `<ENV>=off`. */
const SOURCES: {
  game: GameId;
  env: string;
  defaultPort: number;
  parser: PacketParser;
}[] = [
  {
    game: 'forza-motorsport',
    env: 'FORZA_MOTORSPORT_UDP_PORT',
    defaultPort: 5601,
    parser: parseForza,
  },
  {
    game: 'forza-horizon',
    env: 'FORZA_HORIZON_UDP_PORT',
    defaultPort: 5602,
    parser: parseForza,
  },
];

/** Forza binds its own outgoing socket to a port in this range. */
const FORZA_RESERVED_PORTS = { min: 5200, max: 5300 };

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): IngestConfig {
  const sources: SourceConfig[] = [];
  for (const { game, env: name, defaultPort, parser } of SOURCES) {
    const raw = env[name];
    if (raw?.trim().toLowerCase() === 'off') continue;
    const port = raw ? parsePort(name, raw) : defaultPort;
    if (port >= FORZA_RESERVED_PORTS.min && port <= FORZA_RESERVED_PORTS.max) {
      throw new Error(
        `${name}=${port} is in 5200-5300, which Forza uses for its own socket`,
      );
    }
    sources.push({ game, port, parser });
  }

  const ports = sources.map((s) => s.port);
  const duplicate = ports.find((p, i) => ports.indexOf(p) !== i);
  if (duplicate !== undefined) {
    throw new Error(`UDP port ${duplicate} is assigned to more than one game`);
  }

  return {
    host: env['HOST'] || '0.0.0.0',
    httpPort: env['PORT'] ? parsePort('PORT', env['PORT']) : 3000,
    sources,
    wsMaxHz: env['WS_MAX_HZ'] ? parseHz(env['WS_MAX_HZ']) : 60,
  };
}

function parsePort(name: string, raw: string): number {
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name}=${raw} is not a valid port`);
  }
  return port;
}

function parseHz(raw: string): number {
  const hz = Number(raw);
  if (!Number.isFinite(hz) || hz <= 0 || hz > 1000) {
    throw new Error(`WS_MAX_HZ=${raw} must be between 0 and 1000`);
  }
  return hz;
}
