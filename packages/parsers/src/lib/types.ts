import type { TelemetryFrame } from '@simracing/telemetry-core';

export interface ParseContext {
  /** Unix epoch ms when the packet was received. */
  receivedAt: number;
}

export type ParseFailureReason =
  | 'unexpected-length'
  | 'unsupported-format'
  /** A valid packet that carries no frame (e.g. session start). Not an error. */
  | 'control-packet';

export type ParseResult =
  | { ok: true; frame: TelemetryFrame }
  | { ok: false; reason: ParseFailureReason; detail: string };

/** Parsers never throw on bad input; they return a failure instead. */
export type PacketParser = (data: Uint8Array, ctx: ParseContext) => ParseResult;
