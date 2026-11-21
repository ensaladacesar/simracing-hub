import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { GameId } from '@simracing/telemetry-core';
import type { Logger } from './logger';

export interface RawCaptureOptions {
  /** Root folder; each game gets a subfolder. */
  dir: string;
  /** Keep one frame packet out of this many. */
  every: number;
  /** Stop recording a game after this many files in one run. */
  maxPerGame: number;
}

/** What the parser made of the packet, which decides whether it is kept. */
export type PacketKind = 'frame' | 'control' | 'dropped';

/** Dropped packets of one reason kept per run: enough to diagnose, not to flood. */
const MAX_DROPPED_PER_REASON = 50;
/**
 * The first packets of each size are always kept, so rare frame packets
 * (e.g. WRC session_end or pause, one per stage) aren't lost to sampling.
 */
const ALWAYS_KEEP_PER_SIZE = 20;

/**
 * Saves raw UDP payloads while ingest keeps processing them, so one driving
 * session both feeds the dashboard and produces parser fixtures. Keeps every
 * Nth frame packet, every control packet (e.g. WRC stage start/end) and the
 * first dropped packets of each reason.
 *
 * Files are named `<run>-<seq>-<kind>-<bytes>.bin`, where seq counts every
 * received packet, so sorting by name gives arrival order (what the fixture
 * tests expect). Writes are fire-and-forget; failures are logged once.
 */
export function createRawCapture(
  game: GameId,
  options: RawCaptureOptions,
  logger: Logger,
  now: () => Date = () => new Date(),
): (data: Uint8Array, kind: PacketKind, reason?: string) => void {
  const dir = join(options.dir, game);
  const run = now().toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
  const droppedByReason = new Map<string, number>();
  const seenBySize = new Map<number, number>();
  let ready: Promise<unknown> | undefined;
  let seq = 0;
  let frames = 0;
  let saved = 0;
  let failed = false;
  let announcedLimit = false;

  return (data, kind, reason) => {
    seq++;
    if (saved >= options.maxPerGame) {
      if (!announcedLimit) {
        announcedLimit = true;
        logger.info('Raw capture limit reached', { game, files: saved });
      }
      return;
    }
    const sizeCount = seenBySize.get(data.byteLength) ?? 0;
    seenBySize.set(data.byteLength, sizeCount + 1);
    const rareSize = sizeCount < ALWAYS_KEEP_PER_SIZE;
    if (kind === 'frame' && frames++ % options.every !== 0 && !rareSize) return;
    if (kind === 'dropped') {
      const count = droppedByReason.get(reason ?? '') ?? 0;
      if (count >= MAX_DROPPED_PER_REASON) return;
      droppedByReason.set(reason ?? '', count + 1);
    }

    saved++;
    // Copy: the socket may reuse the buffer before the write runs.
    const payload = Uint8Array.prototype.slice.call(data);
    const name = `${run}-${String(seq).padStart(7, '0')}-${kind}-${data.byteLength}.bin`;
    ready ??= mkdir(dir, { recursive: true });
    void ready
      .then(() => writeFile(join(dir, name), payload))
      .catch((err: unknown) => {
        if (failed) return;
        failed = true;
        logger.error('Raw capture write failed', {
          game,
          dir,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  };
}
