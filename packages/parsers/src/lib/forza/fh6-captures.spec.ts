import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseForza } from './forza-parser';

// Named captures from a real Forza Horizon 6 session (2026-11-17), pinning the
// behaviour that is not in the official docs.
const fixture = (name: string) => {
  const data = readFileSync(join(__dirname, '../../../fixtures/forza', name));
  const result = parseForza(new Uint8Array(data), { receivedAt: 0 });
  if (!result.ok) throw new Error(`${name}: ${result.reason}`);
  return result.frame;
};

describe('Forza Horizon 6 real captures', () => {
  it('reports reverse as -1, with the car moving backwards', () => {
    const f = fixture('fh6-reverse.bin');
    expect(f.game).toBe('forza-horizon');
    expect(f.gear).toBe(-1);
    expect(f.velocity?.z).toBeLessThan(-1);
    expect(f.throttle).toBe(1);
  });

  it('reports neutral as 0, at rest and during a shift', () => {
    const stopped = fixture('fh6-neutral-stopped.bin');
    expect(stopped.gear).toBe(0);
    expect(stopped.speedMps).toBeLessThan(0.5);
    expect(fixture('fh6-neutral-shifting.bin').gear).toBe(0);
  });

  it('keeps forward gears as they are', () => {
    expect(fixture('fh6-launch-1st.bin').gear).toBe(1);
    const fast = fixture('fh6-5th-180kmh.bin');
    expect(fast.gear).toBe(5);
    expect((fast.speedMps ?? 0) * 3.6).toBeGreaterThan(170);
  });

  it('gives positive lateral g in a right turn and negative in a left turn', () => {
    expect(fixture('fh6-turning-right.bin').accel?.x).toBeGreaterThan(3);
    expect(fixture('fh6-turning-left.bin').accel?.x).toBeLessThan(-3);
  });

  it('reads tyre temperatures as Fahrenheit (plausible °C after conversion)', () => {
    for (const name of ['fh6-launch-1st.bin', 'fh6-5th-180kmh.bin']) {
      const tires = Object.values(fixture(name).tires ?? {});
      for (const tire of tires) {
        expect(tire.tempC).toBeGreaterThan(15);
        expect(tire.tempC).toBeLessThan(120);
      }
    }
  });

  it('flags the packets sent outside of driving as race off', () => {
    expect(fixture('fh6-race-off.bin').isRaceOn).toBe(false);
  });
});
