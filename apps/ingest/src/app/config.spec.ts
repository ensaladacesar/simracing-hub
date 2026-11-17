import { loadConfig } from './config';

describe('loadConfig', () => {
  it('uses defaults', () => {
    const config = loadConfig({});
    expect(config.host).toBe('0.0.0.0');
    expect(config.httpPort).toBe(3000);
    expect(config.wsMaxHz).toBe(60);
    expect(config.databaseUrl).toBeUndefined();
    expect(config.sampleHz).toBe(20);
    expect(config.sessionTimeoutMs).toBe(30_000);
    expect(config.rawCapture).toBeUndefined();
    expect(config.sources.map(({ game, port }) => ({ game, port }))).toEqual([
      { game: 'forza-motorsport', port: 5601 },
      { game: 'forza-horizon', port: 5602 },
      { game: 'ea-wrc', port: 20778 },
      { game: 'f1', port: 20777 },
    ]);
  });

  it('reads overrides and disables sources', () => {
    const config = loadConfig({
      PORT: '8080',
      HOST: '127.0.0.1',
      WS_MAX_HZ: '30',
      FORZA_MOTORSPORT_UDP_PORT: 'off',
      FORZA_HORIZON_UDP_PORT: '9999',
      EA_WRC_UDP_PORT: 'off',
      F1_UDP_PORT: 'off',
      DATABASE_URL: 'postgres://u:p@db/simracing',
      SAMPLE_HZ: '10',
      SESSION_TIMEOUT_S: '5',
    });
    expect(config.databaseUrl).toBe('postgres://u:p@db/simracing');
    expect(config.sampleHz).toBe(10);
    expect(config.sessionTimeoutMs).toBe(5000);
    expect(config.httpPort).toBe(8080);
    expect(config.host).toBe('127.0.0.1');
    expect(config.wsMaxHz).toBe(30);
    expect(config.sources.map((s) => [s.game, s.port])).toEqual([
      ['forza-horizon', 9999],
    ]);
  });

  it('enables raw capture with RECORD_DIR', () => {
    expect(loadConfig({ RECORD_DIR: '/captures' }).rawCapture).toEqual({
      dir: '/captures',
      every: 30,
      maxPerGame: 3000,
    });
    expect(
      loadConfig({
        RECORD_DIR: '/c',
        RECORD_EVERY: '5',
        RECORD_MAX_PER_GAME: '100',
      }).rawCapture,
    ).toEqual({ dir: '/c', every: 5, maxPerGame: 100 });
  });

  it.each([
    [{ PORT: 'abc' }, /PORT=abc/],
    [{ FORZA_HORIZON_UDP_PORT: '70000' }, /not a valid port/],
    [{ FORZA_HORIZON_UDP_PORT: '5250' }, /5200-5300/],
    [{ FORZA_HORIZON_UDP_PORT: '5601' }, /more than one game/],
    [{ WS_MAX_HZ: '0' }, /WS_MAX_HZ/],
    [{ SAMPLE_HZ: '100' }, /SAMPLE_HZ/],
  ])('rejects %o', (env, error) => {
    expect(() => loadConfig(env)).toThrow(error);
  });
});
