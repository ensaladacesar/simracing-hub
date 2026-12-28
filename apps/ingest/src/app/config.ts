import {
  createF1Parser,
  createWrcParser,
  parseForza,
  type PacketParser,
} from '@simracing/parsers';
import { DEFAULT_CLAUDE_MODEL } from '@simracing/llm';
import type { GameId } from '@simracing/telemetry-core';
import type { RawCaptureOptions } from './raw-capture';

export interface LlmConfig {
  apiKey: string;
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
  /** Per-call estimated-cost safety net; the actual cap is the token limits above. */
  costCapUsd: number;
  monthlyQuotaPerUser: number;
  monthlyInstanceCapUsd: number;
}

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
  /** Postgres/TimescaleDB URL; persistence is off when missing. */
  databaseUrl?: string;
  /** Samples stored per second, per session. */
  sampleHz: number;
  /** A session ends after this long without frames. */
  sessionTimeoutMs: number;
  /** Save raw packets for parser fixtures; off when RECORD_DIR is unset. */
  rawCapture?: RawCaptureOptions;
  /** AI debrief feature; off when ANTHROPIC_API_KEY is unset. */
  llm?: LlmConfig;
}

/**
 * Games with a parser. Each can be disabled with `<ENV>=off`. Parsers may keep
 * state (WRC does), so each socket gets its own from `createParser`.
 */
const SOURCES: {
  game: GameId;
  env: string;
  defaultPort: number;
  createParser: () => PacketParser;
}[] = [
  {
    game: 'forza-motorsport',
    env: 'FORZA_MOTORSPORT_UDP_PORT',
    defaultPort: 5601,
    createParser: () => parseForza,
  },
  {
    game: 'forza-horizon',
    env: 'FORZA_HORIZON_UDP_PORT',
    defaultPort: 5602,
    createParser: () => parseForza,
  },
  {
    game: 'ea-wrc',
    env: 'EA_WRC_UDP_PORT',
    defaultPort: 20778,
    createParser: createWrcParser,
  },
  {
    game: 'f1',
    env: 'F1_UDP_PORT',
    defaultPort: 20777,
    createParser: createF1Parser,
  },
];

/** Forza binds its own outgoing socket to a port in this range. */
const FORZA_RESERVED_PORTS = { min: 5200, max: 5300 };

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): IngestConfig {
  const sources: SourceConfig[] = [];
  for (const { game, env: name, defaultPort, createParser } of SOURCES) {
    const raw = env[name];
    if (raw?.trim().toLowerCase() === 'off') continue;
    const port = raw ? parsePort(name, raw) : defaultPort;
    if (port >= FORZA_RESERVED_PORTS.min && port <= FORZA_RESERVED_PORTS.max) {
      throw new Error(
        `${name}=${port} is in 5200-5300, which Forza uses for its own socket`,
      );
    }
    sources.push({ game, port, parser: createParser() });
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
    wsMaxHz: env['WS_MAX_HZ']
      ? parseNumber('WS_MAX_HZ', env['WS_MAX_HZ'], 1, 1000)
      : 60,
    databaseUrl: env['DATABASE_URL'] || undefined,
    sampleHz: env['SAMPLE_HZ']
      ? parseNumber('SAMPLE_HZ', env['SAMPLE_HZ'], 1, 60)
      : 20,
    sessionTimeoutMs:
      (env['SESSION_TIMEOUT_S']
        ? parseNumber('SESSION_TIMEOUT_S', env['SESSION_TIMEOUT_S'], 1, 3600)
        : 30) * 1000,
    rawCapture: env['RECORD_DIR']
      ? {
          dir: env['RECORD_DIR'],
          every: env['RECORD_EVERY']
            ? parseNumber('RECORD_EVERY', env['RECORD_EVERY'], 1, 100_000)
            : 30,
          maxPerGame: env['RECORD_MAX_PER_GAME']
            ? parseNumber(
                'RECORD_MAX_PER_GAME',
                env['RECORD_MAX_PER_GAME'],
                1,
                1_000_000,
              )
            : 3000,
        }
      : undefined,
    llm: env['ANTHROPIC_API_KEY']
      ? {
          apiKey: env['ANTHROPIC_API_KEY'],
          model: env['LLM_MODEL'] || DEFAULT_CLAUDE_MODEL,
          maxOutputTokens: env['LLM_MAX_OUTPUT_TOKENS']
            ? parseNumber(
                'LLM_MAX_OUTPUT_TOKENS',
                env['LLM_MAX_OUTPUT_TOKENS'],
                1,
                8000,
              )
            : 800,
          timeoutMs:
            (env['LLM_TIMEOUT_S']
              ? parseNumber('LLM_TIMEOUT_S', env['LLM_TIMEOUT_S'], 1, 120)
              : 20) * 1000,
          costCapUsd: env['LLM_COST_CAP_USD']
            ? parseNumber('LLM_COST_CAP_USD', env['LLM_COST_CAP_USD'], 0, 10)
            : 0.03,
          monthlyQuotaPerUser: env['LLM_MONTHLY_QUOTA_PER_USER']
            ? parseNumber(
                'LLM_MONTHLY_QUOTA_PER_USER',
                env['LLM_MONTHLY_QUOTA_PER_USER'],
                0,
                100_000,
              )
            : 50,
          monthlyInstanceCapUsd: env['LLM_MONTHLY_INSTANCE_CAP_USD']
            ? parseNumber(
                'LLM_MONTHLY_INSTANCE_CAP_USD',
                env['LLM_MONTHLY_INSTANCE_CAP_USD'],
                0,
                10_000,
              )
            : 20,
        }
      : undefined,
  };
}

function parsePort(name: string, raw: string): number {
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name}=${raw} is not a valid port`);
  }
  return port;
}

function parseNumber(
  name: string,
  raw: string,
  min: number,
  max: number,
): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${name}=${raw} must be between ${min} and ${max}`);
  }
  return value;
}
