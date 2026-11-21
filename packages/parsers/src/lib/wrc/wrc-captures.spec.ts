import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TelemetryFrame } from '@simracing/telemetry-core';
import { createWrcParser } from './wrc-parser';

// A real EA SPORTS WRC stage (structure v1, 2026-11-18): session_start and
// updates through the stage, parsed in order with one parser.
const dir = join(__dirname, '../../../fixtures/wrc');
const names = readdirSync(dir)
  .filter((n) => n.startsWith('wrc-v1-'))
  .sort();

function parseAll(): TelemetryFrame[] {
  const parse = createWrcParser();
  const frames: TelemetryFrame[] = [];
  for (const name of names) {
    const result = parse(new Uint8Array(readFileSync(join(dir, name))), {
      receivedAt: 0,
    });
    if (result.ok) frames.push(result.frame);
    else expect(result.reason, name).toBe('control-packet');
  }
  return frames;
}

describe('EA SPORTS WRC real captures (structure v1)', () => {
  const frames = parseAll();

  it('labels the stage with the car and route from session_start', () => {
    expect(frames.length).toBe(names.length - 1);
    for (const f of frames) {
      expect(f).toMatchObject({ game: 'ea-wrc', carId: '132', trackId: '397' });
      expect(f.trackLengthM).toBeCloseTo(8461, 0);
    }
  });

  it('reports forward gears 1-6 (the game: N = 0, R = 10)', () => {
    const gears = new Set(frames.map((f) => f.gear));
    expect([...gears].every((g) => g !== undefined && g >= 1 && g <= 6)).toBe(
      true,
    );
    expect(gears.size).toBeGreaterThanOrEqual(4);
  });

  it('projects world-space velocity onto the car: forward speed = body speed', () => {
    for (const f of frames.filter((f) => (f.speedMps ?? 0) > 5)) {
      expect(f.velocity?.z).toBeCloseTo(f.speedMps ?? 0, 0);
      expect(Math.abs(f.velocity?.x ?? 0)).toBeLessThan(
        (f.speedMps ?? 0) * 0.3,
      );
    }
  });

  it('keeps stage distance increasing and within the stage', () => {
    const distances = frames.map((f) => f.distanceM ?? 0);
    for (let i = 1; i < distances.length; i++) {
      expect(distances[i]).toBeGreaterThanOrEqual(distances[i - 1]);
    }
    expect(Math.max(...distances)).toBeLessThan(8461);
  });

  it('has no wheel data in structure v1', () => {
    expect(frames.every((f) => f.wheels === undefined)).toBe(true);
  });
});
