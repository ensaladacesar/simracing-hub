import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createF1Parser } from './f1-parser';

// Real captures, one raw UDP payload per .bin file, parsed in file-name order
// with a single parser (it merges motion, lap, status and telemetry packets).
const dir = join(__dirname, '../../../fixtures/f1');
const files = existsSync(dir)
  ? readdirSync(dir)
      .filter((name) => name.endsWith('.bin'))
      .sort()
  : [];

describe('f1 real captures', () => {
  it.skipIf(files.length > 0)('no captures yet', () => undefined);

  it.skipIf(files.length === 0)('parse to sane frames', () => {
    const parse = createF1Parser();
    for (const name of files) {
      const result = parse(new Uint8Array(readFileSync(join(dir, name))), {
        receivedAt: 0,
      });
      if (!result.ok) {
        expect(result.reason, name).toBe('control-packet');
        continue;
      }
      const f = result.frame;
      if (f.rpmMax === undefined) continue; // before the first status packet
      expect(f.rpmMax, name).toBeGreaterThan(0);
      expect(f.rpm, name).toBeGreaterThanOrEqual(0);
      expect(f.rpm, name).toBeLessThanOrEqual(f.rpmMax * 1.2);
      expect(f.speedMps, name).toBeGreaterThanOrEqual(0);
      expect(f.speedMps, name).toBeLessThan(110);
      expect(f.gear, name).toBeGreaterThanOrEqual(-1);
      expect(f.gear, name).toBeLessThanOrEqual(8);
      if (f.lapDistanceM !== undefined && f.trackLengthM !== undefined) {
        expect(f.lapDistanceM, name).toBeLessThanOrEqual(f.trackLengthM + 50);
      }
      expect(Math.abs(f.accel?.x ?? 0), name).toBeLessThan(80);
      for (const tire of Object.values(f.tires ?? {})) {
        expect(tire.tempC, name).toBeLessThan(200);
        expect(tire.pressureKpa, name).toBeLessThan(300);
      }
    }
  });
});
