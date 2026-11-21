import type { TelemetryEvent } from '@simracing/telemetry-core';
import type { SampleRow, TelemetryStore } from './db/store';
import type { Logger } from './logger';
import type { TrackedFrame } from './session-tracker';

export interface RecorderOptions {
  /** Samples stored per second, per session. */
  sampleHz: number;
  flushIntervalMs: number;
  /** Flush early once this many samples are buffered. */
  maxBatch: number;
  /** While the database is down, keep at most this many samples. */
  maxBuffered: number;
}

export const DEFAULT_RECORDER_OPTIONS: Omit<RecorderOptions, 'sampleHz'> = {
  flushIntervalMs: 1000,
  maxBatch: 500,
  maxBuffered: 20_000,
};

export interface RecorderStats {
  samplesWritten: number;
  /** Lost to a full buffer or a failed write. */
  samplesDropped: number;
  eventsWritten: number;
  writeErrors: number;
  buffered: number;
}

/**
 * Persists events and down-sampled frames. All writes go through a single
 * queue so they reach the database in order (a session row before its laps).
 * Write failures are logged and counted, never thrown.
 */
export class Recorder {
  private readonly buffer: SampleRow[] = [];
  private readonly lastSampleAt = new Map<string, number>();
  private readonly intervalMs: number;
  private readonly timer: ReturnType<typeof setInterval>;
  private queue: Promise<void> = Promise.resolve();
  private readonly _stats: RecorderStats = {
    samplesWritten: 0,
    samplesDropped: 0,
    eventsWritten: 0,
    writeErrors: 0,
    buffered: 0,
  };

  constructor(
    private readonly store: TelemetryStore,
    private readonly options: RecorderOptions,
    private readonly logger: Logger,
  ) {
    this.intervalMs = 1000 / options.sampleHz;
    this.timer = setInterval(() => this.flush(), options.flushIntervalMs);
  }

  get stats(): RecorderStats {
    return { ...this._stats, buffered: this.buffer.length };
  }

  recordEvent(event: TelemetryEvent): void {
    if (event.type === 'SessionEnded') {
      this.lastSampleAt.delete(event.sessionId);
    }
    this.enqueue(`write ${event.type}`, async () => {
      await this.store.recordEvent(event);
      this._stats.eventsWritten++;
    });
  }

  recordFrame({ frame, lapDistanceM }: TrackedFrame): void {
    const sessionId = frame.sessionId;
    if (!sessionId || frame.paused) return;
    const last = this.lastSampleAt.get(sessionId);
    // Small tolerance so a 60 Hz source sampled at 20 Hz keeps every 3rd frame.
    if (last !== undefined && frame.receivedAt - last < this.intervalMs - 2) {
      return;
    }
    this.lastSampleAt.set(sessionId, frame.receivedAt);

    if (this.buffer.length >= this.options.maxBuffered) {
      this.buffer.shift();
      this._stats.samplesDropped++;
    }
    this.buffer.push({
      time: frame.receivedAt,
      sessionId,
      lapNumber: frame.lapNumber,
      lapTimeS: frame.currentLapS,
      lapDistanceM,
      distanceM: frame.distanceM,
      speedMps: frame.speedMps,
      rpm: frame.rpm,
      gear: frame.gear,
      throttle: frame.throttle,
      brake: frame.brake,
      clutch: frame.clutch,
      steer: frame.steer,
      accelLat: frame.accel?.x,
      accelLong: frame.accel?.z,
      posX: frame.position?.x,
      posY: frame.position?.y,
      posZ: frame.position?.z,
      fuelNorm: frame.fuelNorm,
      tireTempFl: frame.tires?.fl.tempC,
      tireTempFr: frame.tires?.fr.tempC,
      tireTempRl: frame.tires?.rl.tempC,
      tireTempRr: frame.tires?.rr.tempC,
    });
    if (this.buffer.length >= this.options.maxBatch) this.flush();
  }

  /** Writes buffered samples; resolves when everything queued so far is done. */
  flush(): Promise<void> {
    if (this.buffer.length > 0) {
      const batch = this.buffer.splice(0, this.buffer.length);
      this.enqueue(`write ${batch.length} samples`, async () => {
        try {
          await this.store.insertSamples(batch);
          this._stats.samplesWritten += batch.length;
        } catch (err) {
          this._stats.samplesDropped += batch.length;
          throw err;
        }
      });
    }
    return this.queue;
  }

  async close(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  private enqueue(what: string, op: () => Promise<void>): void {
    this.queue = this.queue.then(op).catch((err: unknown) => {
      this._stats.writeErrors++;
      this.logger.error(`Database: failed to ${what}`, {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }
}
