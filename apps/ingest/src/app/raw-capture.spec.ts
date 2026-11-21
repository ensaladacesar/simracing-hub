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
    // The first 20 packets of a size are always kept (rare packets survive);
    // after that, one frame in `every`.
    for (let i = 0; i < 27; i++) capture(new Uint8Array([i]), 'frame');
    capture(new Uint8Array(27), 'control');
    // 20 rare-size frames, then frames 21 and 24 (one in 3), then the control.
    await vi.waitFor(async () => expect(await files()).toHaveLength(23));

    const names = await files();
    expect(names[0]).toBe('20261117T201530-0000001-frame-1.bin');
    expect(names.slice(20)).toEqual([
      '20261117T201530-0000022-frame-1.bin',
      '20261117T201530-0000025-frame-1.bin',
      '20261117T201530-0000028-control-27.bin',
    ]);
    const content = await readFile(
      join(dir, 'forza-horizon', '20261117T201530-0000004-frame-1.bin'),
    );
    expect([...content]).toEqual([3]);
  });

  it('always keeps the first packets of a rare size (e.g. WRC session_end)', async () => {
    const capture = createRawCapture(
      'ea-wrc',
      { dir, every: 1000, maxPerGame: 100 },
      silentLogger,
      now,
    );
    for (let i = 0; i < 50; i++) capture(new Uint8Array(144), 'frame');
    capture(new Uint8Array(28), 'frame'); // stage end
    await vi.waitFor(async () =>
      expect(await files('ea-wrc')).toHaveLength(21),
    );
    expect(
      (await files('ea-wrc')).filter((n) => n.endsWith('-28.bin')),
    ).toHaveLength(1);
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
