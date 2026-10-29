import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseForza } from './forza-parser';

// Real captures (one raw UDP payload per .bin file). See fixtures/README.md.
const dir = join(__dirname, '../../../fixtures/forza');
const files = existsSync(dir)
  ? readdirSync(dir).filter((name) => name.endsWith('.bin'))
  : [];

describe('forza real captures', () => {
  it.skipIf(files.length > 0)('no captures yet', () => undefined);

  it.each(files)('%s parses to a sane frame', (name) => {
    const result = parseForza(new Uint8Array(readFileSync(join(dir, name))), {
      receivedAt: 0,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const f = result.frame;
    if (!f.isRaceOn) return;
    expect(f.rpmMax).toBeGreaterThan(0);
    expect(f.rpm).toBeGreaterThanOrEqual(0);
    expect(f.rpm).toBeLessThanOrEqual((f.rpmMax ?? 0) * 1.2);
    expect(f.speedMps).toBeGreaterThanOrEqual(0);
    expect(f.speedMps).toBeLessThan(200);
    expect(f.fuelNorm).toBeGreaterThanOrEqual(0);
    expect(f.fuelNorm).toBeLessThanOrEqual(1);
    for (const tire of Object.values(f.tires ?? {})) {
      expect(tire.tempC).toBeGreaterThan(-40);
      expect(tire.tempC).toBeLessThan(250);
    }
  });
});
