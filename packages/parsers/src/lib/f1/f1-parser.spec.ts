import { createF1Parser } from './f1-parser';
import { encodeF1Packet, type F1HeaderValues } from './encode';
import {
  F1_CAR_DAMAGE_HEAD,
  F1_CAR_DAMAGE_STRIDE,
  F1_CAR_MOTION,
  F1_CAR_STATUS,
  F1_CAR_TELEMETRY,
  F1_HEADER,
  F1_LAP_DATA,
  F1_PACKET_ID,
  F1_PACKET_SIZES,
  F1_SESSION_HEAD,
} from './layouts';

const ctx = { receivedAt: 1_700_000_000_000 };
const PLAYER = 3;
const hdr: F1HeaderValues = {
  playerCarIndex: PLAYER,
  sessionUID: 987654321,
  sessionTime: 42.5,
};

const motion = (h = hdr) =>
  encodeF1Packet(
    F1_PACKET_ID.motion,
    F1_CAR_MOTION,
    60,
    {
      worldPositionX: 100,
      worldPositionY: 2,
      worldPositionZ: -300,
      // Facing world +X, moving 50 m/s that way.
      worldVelocityX: 50,
      worldForwardDirX: 32767,
      worldRightDirZ: 32767,
      gForceLateral: 1.5,
      gForceLongitudinal: -2,
      gForceVertical: 1,
      yaw: 0.5,
    },
    h,
  );
const session = (h = hdr) =>
  encodeF1Packet(
    F1_PACKET_ID.session,
    F1_SESSION_HEAD,
    0,
    { trackId: 7, trackLength: 5891 },
    h,
  );
const lap = (
  values: Partial<Record<keyof typeof F1_LAP_DATA.fields, number>>,
  h = hdr,
) =>
  encodeF1Packet(
    F1_PACKET_ID.lapData,
    F1_LAP_DATA,
    57,
    {
      currentLapNum: 1,
      currentLapTimeInMS: 30_500,
      lapDistance: 1200,
      totalDistance: 1200,
      carPosition: 5,
      driverStatus: 4,
      ...values,
    },
    h,
  );
const status = (h = hdr) =>
  encodeF1Packet(
    F1_PACKET_ID.carStatus,
    F1_CAR_STATUS,
    55,
    { fuelInTank: 50, fuelCapacity: 110, maxRPM: 13000, idleRPM: 4000 },
    h,
  );
const damage = (h = hdr) =>
  encodeF1Packet(
    F1_PACKET_ID.carDamage,
    F1_CAR_DAMAGE_HEAD,
    F1_CAR_DAMAGE_STRIDE,
    { tyresWearFL: 12.5, tyresWearRR: 40 },
    h,
  );
const telemetry = (h = hdr) =>
  encodeF1Packet(
    F1_PACKET_ID.carTelemetry,
    F1_CAR_TELEMETRY,
    60,
    {
      speed: 288,
      throttle: 1,
      brake: 0,
      steer: -0.25,
      clutch: 50,
      gear: 7,
      engineRPM: 11500,
      tyresSurfaceTemperatureFL: 95,
      tyresSurfaceTemperatureRR: 101,
      tyresPressureFL: 23,
    },
    h,
  );

describe('F1 25 layouts', () => {
  it('match the spec sizes', () => {
    expect(F1_HEADER.packetSize).toBe(29);
    expect(F1_CAR_MOTION.packetSize).toBe(60);
    expect(F1_LAP_DATA.packetSize).toBe(57);
    expect(F1_CAR_TELEMETRY.packetSize).toBe(60);
    expect(F1_CAR_STATUS.packetSize).toBe(55);
    // Header + 22 cars (+ trailing fields) = documented packet size.
    expect(29 + 22 * 60).toBe(F1_PACKET_SIZES[F1_PACKET_ID.motion]);
    expect(29 + 22 * 57 + 2).toBe(F1_PACKET_SIZES[F1_PACKET_ID.lapData]);
    expect(29 + 22 * 60 + 3).toBe(F1_PACKET_SIZES[F1_PACKET_ID.carTelemetry]);
    expect(29 + 22 * 55).toBe(F1_PACKET_SIZES[F1_PACKET_ID.carStatus]);
    expect(29 + 22 * F1_CAR_DAMAGE_STRIDE).toBe(
      F1_PACKET_SIZES[F1_PACKET_ID.carDamage],
    );
  });

  it('place fields at hand-counted offsets', () => {
    expect(F1_HEADER.fields.packetId.offset).toBe(6);
    expect(F1_HEADER.fields.sessionUID.offset).toBe(7);
    expect(F1_HEADER.fields.playerCarIndex.offset).toBe(27);
    expect(F1_LAP_DATA.fields.lapDistance.offset).toBe(20);
    expect(F1_LAP_DATA.fields.currentLapNum.offset).toBe(33);
    expect(F1_LAP_DATA.fields.currentLapInvalid.offset).toBe(37);
    expect(F1_LAP_DATA.fields.driverStatus.offset).toBe(44);
    expect(F1_CAR_TELEMETRY.fields.gear.offset).toBe(15);
    expect(F1_CAR_TELEMETRY.fields.engineRPM.offset).toBe(16);
    expect(F1_CAR_TELEMETRY.fields.tyresSurfaceTemperatureRL.offset).toBe(30);
    expect(F1_CAR_TELEMETRY.fields.tyresPressureRL.offset).toBe(40);
    expect(F1_CAR_STATUS.fields.fuelInTank.offset).toBe(5);
    expect(F1_CAR_STATUS.fields.maxRPM.offset).toBe(17);
    expect(F1_SESSION_HEAD.fields.trackLength.offset).toBe(4);
    expect(F1_SESSION_HEAD.fields.trackId.offset).toBe(7);
  });
});

describe('createF1Parser', () => {
  it('merges state packets into the frame emitted with car telemetry', () => {
    const parse = createF1Parser();
    for (const packet of [session(), motion(), lap({}), status(), damage()]) {
      expect(parse(packet, ctx)).toMatchObject({
        ok: false,
        reason: 'control-packet',
      });
    }
    const result = parse(telemetry(), ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const f = result.frame;
    expect(f).toMatchObject({
      game: 'f1',
      receivedAt: ctx.receivedAt,
      gameTimestampMs: 42_500,
      gameSessionId: '987654321',
      isRaceOn: true,
      trackId: '7',
      trackLengthM: 5891,
      rpm: 11500,
      rpmMax: 13000,
      rpmIdle: 4000,
      gear: 7,
      throttle: 1,
      steer: -0.25,
      clutch: 0.5,
      lapNumber: 1,
      currentLapS: 30.5,
      lapDistanceM: 1200,
      distanceM: 1200,
      racePosition: 5,
      position: { x: 100, y: 2, z: -300 },
      yaw: 0.5,
    });
    expect(f.speedMps).toBeCloseTo(80);
    expect(f.fuelNorm).toBeCloseTo(50 / 110);
    expect(f.accel?.x).toBeCloseTo(1.5 * 9.80665);
    expect(f.accel?.z).toBeCloseTo(-2 * 9.80665);
    expect(f.velocity?.z).toBeCloseTo(50);
    expect(f.velocity?.x).toBeCloseTo(0);
    expect(f.tires?.fl).toMatchObject({ tempC: 95, wearNorm: 0.125 });
    expect(f.tires?.fl.pressureKpa).toBeCloseTo(158.58, 1);
    expect(f.tires?.rr).toMatchObject({ tempC: 101, wearNorm: 0.4 });
  });

  it.each([0, 3, 21])(
    'reads the player car at index %i (and only that slot)',
    (player) => {
      const packet = encodeF1Packet(
        F1_PACKET_ID.carTelemetry,
        F1_CAR_TELEMETRY,
        60,
        { engineRPM: 9000 + player },
        { playerCarIndex: player },
      );
      // Another car's slot holds different data.
      const neighbour = (player + 1) % 22;
      packet[29 + neighbour * 60 + 16] = 0xff;
      const result = createF1Parser()(packet, ctx);
      expect(result.ok && result.frame.rpm).toBe(9000 + player);
    },
  );

  it('tracks lap validity and the best valid lap', () => {
    const parse = createF1Parser();
    parse(lap({ currentLapNum: 1 }), ctx);
    parse(lap({ currentLapNum: 1, currentLapInvalid: 1 }), ctx);
    parse(lap({ currentLapNum: 2, lastLapTimeInMS: 88_000 }), ctx);
    let f = parse(telemetry(), ctx);
    expect(f.ok && f.frame).toMatchObject({
      lapNumber: 2,
      lastLapS: 88,
      lastLapValid: false,
    });
    expect(f.ok && f.frame.bestLapS).toBeUndefined();

    parse(lap({ currentLapNum: 3, lastLapTimeInMS: 90_250 }), ctx);
    f = parse(telemetry(), ctx);
    expect(f.ok && f.frame).toMatchObject({
      lastLapS: 90.25,
      lastLapValid: true,
      bestLapS: 90.25,
    });
  });

  it('is not racing while in the garage', () => {
    const parse = createF1Parser();
    parse(lap({ driverStatus: 0 }), ctx);
    const f = parse(telemetry(), ctx);
    expect(f.ok && f.frame.isRaceOn).toBe(false);
  });

  it('forgets state when the game session changes', () => {
    const parse = createF1Parser();
    parse(session(), ctx);
    const next = { ...hdr, sessionUID: 5 };
    const f = parse(telemetry(next), ctx);
    expect(f.ok && f.frame).toMatchObject({ gameSessionId: '5' });
    expect(f.ok && f.frame.trackId).toBeUndefined();
  });

  it('rejects other UDP formats with a hint', () => {
    const result = createF1Parser()(
      telemetry({ ...hdr, packetFormat: 2024 }),
      ctx,
    );
    expect(result).toMatchObject({ ok: false, reason: 'unsupported-format' });
    expect(!result.ok && result.detail).toContain('2025');
  });

  it('treats unused packets and spectating as control packets', () => {
    const parse = createF1Parser();
    const event = new Uint8Array(45);
    event.set(telemetry().subarray(0, 29));
    event[6] = 3; // packetId: event
    expect(parse(event, ctx)).toMatchObject({
      ok: false,
      reason: 'control-packet',
    });
    const spectating = telemetry();
    spectating[27] = 255;
    expect(parse(spectating, ctx)).toMatchObject({
      ok: false,
      reason: 'control-packet',
    });
  });

  it.each([0, 10, 28])('rejects a %i-byte packet without throwing', (n) => {
    expect(createF1Parser()(new Uint8Array(n), ctx)).toMatchObject({
      ok: false,
      reason: 'unexpected-length',
    });
  });

  it('rejects a truncated packet of a known type', () => {
    expect(createF1Parser()(telemetry().subarray(0, 1000), ctx)).toMatchObject({
      ok: false,
      reason: 'unexpected-length',
    });
  });
});
