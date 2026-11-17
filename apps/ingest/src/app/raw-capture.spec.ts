import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { silentLogger } from './logger';
import { createRawCapture } from './raw-capture';

describe('createRawCapture', () => {
  let dir: string;
  const now = () => new Date('2026-11-17T20:15:30.123Z');

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'raw-capture-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const files = async (game = 'forza-horizon') =>
    (await readdir(join(dir, game))).sort();

  it('keeps every Nth frame, all control packets and names them in arrival order', async () => {
    const capture = createRawCapture(
      'forza-horizon',
      { dir, every: 3, maxPerGame: 100 },
      silentLogger,
      now,
    );
    for (let i = 0; i < 7; i++) capture(new Uint8Array([i]), 'frame');
    capture(new Uint8Array(27), 'control');
    await vi.waitFor(async () => expect(await files()).toHaveLength(4));

    expect(await files()).toEqual([
      '20261117T201530-0000001-frame-1.bin',
      '20261117T201530-0000004-frame-1.bin',
      '20261117T201530-0000007-frame-1.bin',
      '20261117T201530-0000008-control-27.bin',
    ]);
    const content = await readFile(
      join(dir, 'forza-horizon', '20261117T201530-0000004-frame-1.bin'),
    );
    expect([...content]).toEqual([3]);
  });

  it('copies the payload so buffer reuse does not corrupt it', async () => {
    const capture = createRawCapture(
      'f1',
      { dir, every: 1, maxPerGame: 10 },
      silentLogger,
      now,
    );
    const buffer = new Uint8Array([1, 2, 3]);
    capture(buffer, 'frame');
    buffer.fill(9);
    await vi.waitFor(async () => expect(await files('f1')).toHaveLength(1));
    const [name] = await files('f1');
    expect([...(await readFile(join(dir, 'f1', name)))]).toEqual([1, 2, 3]);
  });

  it('caps dropped packets per reason and files per game', async () => {
    const capture = createRawCapture(
      'ea-wrc',
      { dir, every: 1, maxPerGame: 60 },
      silentLogger,
      now,
    );
    for (let i = 0; i < 80; i++) {
      capture(new Uint8Array(10), 'dropped', 'unexpected-length');
    }
    for (let i = 0; i < 30; i++) capture(new Uint8Array(144), 'frame');
    await vi.waitFor(async () =>
      expect(await files('ea-wrc')).toHaveLength(60),
    );
    const names = await files('ea-wrc');
    expect(names.filter((n) => n.includes('-dropped-'))).toHaveLength(50);
    expect(names.filter((n) => n.includes('-frame-'))).toHaveLength(10);
  });
});
