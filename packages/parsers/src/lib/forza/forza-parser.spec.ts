import { encodePacket } from '../binary';
import { parseForza } from './forza-parser';
import { FORZA_HORIZON, FORZA_MOTORSPORT_DASH } from './layouts';

const ctx = { receivedAt: 1_700_000_000_000 };

const common = {
  IsRaceOn: 1,
  TimestampMS: 123_456,
  EngineMaxRpm: 8000,
  EngineIdleRpm: 900,
  CurrentEngineRpm: 6500,
  AccelerationX: 1.25,
  VelocityZ: 42.5,
  AngularVelocityY: 0.5,
  Yaw: 1.5,
  NormalizedSuspensionTravelRearLeft: 0.75,
  TireSlipRatioFrontRight: 0.25,
  TireSlipAngleRearRight: -0.5,
  WheelOnRumbleStripFrontLeft: 1,
  CarOrdinal: 2345,
  PositionX: 100.5,
  PositionZ: -50.25,
  Speed: 42.5,
  TireTempFrontLeft: 212,
  TireTempRearRight: 32,
  Fuel: 0.5,
  DistanceTraveled: 1234.5,
  BestLap: 0,
  LastLap: 92.5,
  CurrentLap: 30.25,
  CurrentRaceTime: 122.75,
  LapNumber: 1,
  RacePosition: 3,
  Accel: 255,
  Brake: 51,
  Clutch: 0,
  HandBrake: 255,
  Gear: 4,
  Steer: -127,
};

describe('parseForza', () => {
  it('parses a Forza Motorsport Dash packet (331 bytes)', () => {
    const packet = encodePacket(FORZA_MOTORSPORT_DASH, {
      ...common,
      TireWearRearLeft: 0.25,
      TrackOrdinal: 860,
    });
    const result = parseForza(packet, ctx);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const f = result.frame;
    expect(f.game).toBe('forza-motorsport');
    expect(f.receivedAt).toBe(ctx.receivedAt);
    expect(f.gameTimestampMs).toBe(123_456);
    expect(f.isRaceOn).toBe(true);
    expect(f.carId).toBe('2345');
    expect(f.trackId).toBe('860');
    expect(f.rpm).toBe(6500);
    expect(f.rpmMax).toBe(8000);
    expect(f.rpmIdle).toBe(900);
    expect(f.gear).toBe(4);
    expect(f.speedMps).toBe(42.5);
    expect(f.throttle).toBe(1);
    expect(f.brake).toBeCloseTo(0.2);
    expect(f.clutch).toBe(0);
    expect(f.handbrake).toBe(1);
    expect(f.steer).toBe(-1);
    expect(f.accel).toEqual({ x: 1.25, y: 0, z: 0 });
    expect(f.velocity).toEqual({ x: 0, y: 0, z: 42.5 });
    expect(f.angularVelocity).toEqual({ x: 0, y: 0.5, z: 0 });
    expect(f.yaw).toBe(1.5);
    expect(f.tires?.fl.tempC).toBeCloseTo(100);
    expect(f.tires?.rr.tempC).toBeCloseTo(0);
    expect(f.tires?.fl.onRumble).toBe(true);
    expect(f.tires?.fr.onRumble).toBe(false);
    expect(f.tires?.fr.slipRatio).toBe(0.25);
    expect(f.tires?.rr.slipAngle).toBe(-0.5);
    expect(f.tires?.rl.wearNorm).toBe(0.25);
    expect(f.suspension?.rl.travelNorm).toBe(0.75);
    expect(f.position).toEqual({ x: 100.5, y: 0, z: -50.25 });
    expect(f.distanceM).toBe(1234.5);
    expect(f.lapNumber).toBe(2);
    expect(f.racePosition).toBe(3);
    expect(f.currentLapS).toBe(30.25);
    expect(f.lastLapS).toBe(92.5);
    expect(f.bestLapS).toBeUndefined();
    expect(f.currentRaceS).toBe(122.75);
    expect(f.fuelNorm).toBe(0.5);
  });

  it('parses a Forza Horizon packet (324 bytes)', () => {
    const packet = encodePacket(FORZA_HORIZON, {
      ...common,
      CarGroup: 7,
      SmashableMass: 25,
    });
    const result = parseForza(packet, ctx);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const f = result.frame;
    expect(f.game).toBe('forza-horizon');
    // Fields after the FH-only block must line up too.
    expect(f.speedMps).toBe(42.5);
    expect(f.gear).toBe(4);
    expect(f.steer).toBe(-1);
    expect(f.lapNumber).toBe(2);
    expect(f.position).toEqual({ x: 100.5, y: 0, z: -50.25 });
    expect(f.trackId).toBeUndefined();
    expect(f.tires?.fl.wearNorm).toBeUndefined();
  });

  it.each([
    [0, -1],
    [11, 0],
    [1, 1],
    [10, 10],
  ])('maps raw gear %i to %i (0 = reverse, 11 = neutral)', (raw, expected) => {
    const result = parseForza(
      encodePacket(FORZA_HORIZON, { IsRaceOn: 1, Gear: raw }),
      ctx,
    );
    expect(result.ok && result.frame.gear).toBe(expected);
  });

  it('reports race off and missing race position', () => {
    const packet = encodePacket(FORZA_HORIZON, { IsRaceOn: 0 });
    const result = parseForza(packet, ctx);
    expect(result.ok && result.frame.isRaceOn).toBe(false);
    expect(result.ok && result.frame.racePosition).toBeUndefined();
  });

  it('rejects the Sled format with a hint', () => {
    const result = parseForza(new Uint8Array(232), ctx);
    expect(result).toMatchObject({ ok: false, reason: 'unsupported-format' });
  });

  it.each([0, 1, 100, 323, 325, 330, 332, 1500])(
    'rejects a %i-byte packet without throwing',
    (length) => {
      const result = parseForza(new Uint8Array(length), ctx);
      expect(result).toMatchObject({ ok: false, reason: 'unexpected-length' });
    },
  );
});
