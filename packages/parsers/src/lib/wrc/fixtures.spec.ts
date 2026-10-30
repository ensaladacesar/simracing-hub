import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createWrcParser } from './wrc-parser';

// Real captures, one raw UDP payload per .bin file, parsed in file-name order
// with a single parser (it keeps the car and stage from session_start).
const dir = join(__dirname, '../../../fixtures/wrc');
const files = existsSync(dir)
  ? readdirSync(dir)
      .filter((name) => name.endsWith('.bin'))
      .sort()
  : [];

describe('wrc real captures', () => {
  it.skipIf(files.length > 0)('no captures yet', () => undefined);

  it.skipIf(files.length === 0)('parse to sane frames', () => {
    const parse = createWrcParser();
    for (const name of files) {
      const result = parse(new Uint8Array(readFileSync(join(dir, name))), {
        receivedAt: 0,
      });
      if (!result.ok) {
        expect(result.reason, name).toBe('control-packet');
        continue;
      }
      const f = result.frame;
      if (f.rpmMax === undefined) continue; // session_end
      expect(f.rpmMax, name).toBeGreaterThan(0);
      expect(f.rpm, name).toBeGreaterThanOrEqual(0);
      expect(f.rpm, name).toBeLessThanOrEqual(f.rpmMax * 1.2);
      expect(f.speedMps, name).toBeGreaterThanOrEqual(0);
      expect(f.speedMps, name).toBeLessThan(100);
      expect(f.gear, name).toBeGreaterThanOrEqual(-1);
      expect(f.gear, name).toBeLessThanOrEqual(8);
      expect(f.distanceM, name).toBeLessThanOrEqual((f.trackLengthM ?? 0) + 50);
      // Car basis vectors are unit length, so g-forces stay plausible.
      expect(Math.abs(f.accel?.x ?? 0), name).toBeLessThan(50);
    }
  });
});
