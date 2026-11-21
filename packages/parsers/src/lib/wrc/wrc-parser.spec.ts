import { encodePacket } from '../binary';
import {
  WRC_DEFAULT_UPDATE,
  WRC_SESSION_END,
  WRC_SESSION_PAUSE,
  WRC_SESSION_RESUME,
  WRC_SESSION_START,
  WRC_SESSION_UPDATE,
  WRC_SESSION_UPDATE_EXPERIMENTAL,
  WRC_SESSION_UPDATE_V1,
} from './structures';
import { createWrcParser } from './wrc-parser';

const ctx = { receivedAt: 1_700_000_000_000 };

/** Car heading 90° to the right of world +Z, in WRC axes (X positive left). */
const headingRight = {
  vehicle_forward_direction_x: -1,
  vehicle_forward_direction_z: 0,
  vehicle_left_direction_x: 0,
  vehicle_left_direction_z: 1,
  vehicle_up_direction_y: 1,
};

const update = {
  packet_uid: 42,
  stage_current_time: 95.5,
  stage_current_distance: 3210.25,
  stage_length: 10_000,
  vehicle_speed: 30,
  vehicle_transmission_speed: 31,
  vehicle_engine_rpm_current: 6500,
  vehicle_engine_rpm_max: 8000,
  vehicle_engine_rpm_idle: 1000,
  vehicle_gear_index: 3,
  vehicle_gear_index_neutral: 0,
  vehicle_gear_index_reverse: 7,
  vehicle_gear_maximum: 6,
  vehicle_throttle: 0.75,
  vehicle_brake: 0,
  vehicle_clutch: 0,
  vehicle_steering: -0.5,
  vehicle_handbrake: 1,
  vehicle_position_x: 100,
  vehicle_position_y: 5,
  vehicle_position_z: -40,
  // World velocity along the car's forward vector, i.e. world -X.
  vehicle_velocity_x: -30,
  // Braking 4 m/s² (against forward) and 6 m/s² towards the car's left (+Z).
  vehicle_acceleration_x: 4,
  vehicle_acceleration_z: 6,
  ...headingRight,
};

describe('createWrcParser', () => {
  it("parses this project's session_update packet", () => {
    const result = createWrcParser()(
      encodePacket(WRC_SESSION_UPDATE, update),
      ctx,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const f = result.frame;
    expect(f).toMatchObject({
      game: 'ea-wrc',
      receivedAt: ctx.receivedAt,
      isRaceOn: true,
      rpm: 6500,
      rpmMax: 8000,
      rpmIdle: 1000,
      gear: 3,
      speedMps: 30,
      throttle: 0.75,
      handbrake: 1,
      steer: -0.5,
      distanceM: 3210.25,
      trackLengthM: 10_000,
      lapNumber: 1,
      currentLapS: 95.5,
      currentRaceS: 95.5,
    });
    // X flipped so it points right.
    expect(f.position).toEqual({ x: -100, y: 5, z: -40 });
    // World vectors projected onto the car: forward speed, braking, turning left.
    expect(f.velocity?.z).toBeCloseTo(30);
    expect(f.accel?.z).toBeCloseTo(-4);
    expect(f.accel?.x).toBeCloseTo(-6);
    // Facing world -X (game axes) = +X (model axes) = 90° right.
    expect(f.yaw).toBeCloseTo(Math.PI / 2);
    expect(f.pitch).toBeCloseTo(0);
  });

  it.each([
    [0, 0],
    [7, -1],
    [1, 1],
    [6, 6],
  ])('maps gear index %i to %i', (index, expected) => {
    const result = createWrcParser()(
      encodePacket(WRC_SESSION_UPDATE, {
        ...update,
        vehicle_gear_index: index,
      }),
      ctx,
    );
    expect(result.ok && result.frame.gear).toBe(expected);
  });

  it('labels updates with the car and stage from session_start', () => {
    const parse = createWrcParser();
    const start = parse(
      encodePacket(WRC_SESSION_START, {
        vehicle_id: 123,
        route_id: 45,
        location_id: 6,
        stage_length: 10_000,
      }),
      ctx,
    );
    expect(start).toMatchObject({ ok: false, reason: 'control-packet' });
    const result = parse(encodePacket(WRC_SESSION_UPDATE, update), ctx);
    expect(result.ok && result.frame).toMatchObject({
      carId: '123',
      trackId: '45',
    });
  });

  it('reports a finished stage as a completed lap, then stops racing', () => {
    const parse = createWrcParser();
    parse(encodePacket(WRC_SESSION_START, { vehicle_id: 1, route_id: 2 }), ctx);
    const end = parse(
      encodePacket(WRC_SESSION_END, {
        stage_current_time: 312.75,
        stage_current_distance: 9_990,
        stage_length: 10_000,
      }),
      ctx,
    );
    expect(end.ok && end.frame).toMatchObject({
      isRaceOn: true,
      lapNumber: 2,
      lastLapS: 312.75,
      trackId: '2',
    });

    const after = parse(encodePacket(WRC_SESSION_UPDATE, update), ctx);
    expect(after.ok && after.frame).toMatchObject({
      isRaceOn: false,
      lapNumber: 2,
    });

    // A new stage starts racing again.
    parse(encodePacket(WRC_SESSION_START, { vehicle_id: 1, route_id: 3 }), ctx);
    const next = parse(encodePacket(WRC_SESSION_UPDATE, update), ctx);
    expect(next.ok && next.frame).toMatchObject({
      isRaceOn: true,
      lapNumber: 1,
      trackId: '3',
    });
  });

  it('ends without a stage time on retirement or restart', () => {
    const end = createWrcParser()(
      encodePacket(WRC_SESSION_END, {
        stage_current_time: 120,
        stage_current_distance: 4_000,
        stage_length: 10_000,
      }),
      ctx,
    );
    expect(end.ok && end.frame).toMatchObject({ isRaceOn: false });
    expect(end.ok && end.frame.lastLapS).toBeUndefined();
  });

  it('parses the game default "wrc" structure', () => {
    const result = createWrcParser()(
      encodePacket(WRC_DEFAULT_UPDATE, {
        ...update,
        game_total_time: 1234.5,
      }),
      ctx,
    );
    expect(result.ok && result.frame).toMatchObject({
      game: 'ea-wrc',
      gameTimestampMs: 1_234_500,
      rpm: 6500,
      gear: 3,
      speedMps: 30,
      distanceM: 3210.25,
      trackLengthM: 10_000,
    });
  });

  it('reads brakes, suspension, wheel speed and slip from structure v2', () => {
    const result = createWrcParser()(
      encodePacket(WRC_SESSION_UPDATE, {
        ...update,
        vehicle_speed: 20,
        vehicle_brake_temperature_fl: 450,
        vehicle_brake_temperature_br: 120,
        vehicle_hub_position_fl: 0.03,
        vehicle_hub_velocity_fl: -0.5,
        // Front-left locked, rear-right spinning, the others rolling.
        vehicle_cp_forward_speed_fl: 0,
        vehicle_cp_forward_speed_fr: 20,
        vehicle_cp_forward_speed_bl: 20,
        vehicle_cp_forward_speed_br: 30,
        shiftlights_fraction: 0.6,
        shiftlights_rpm_start: 5500,
        shiftlights_rpm_end: 7200,
        shiftlights_rpm_valid: 1,
      }),
      ctx,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const f = result.frame;
    expect(f.wheels?.fl).toMatchObject({ brakeTempC: 450, wheelSpeedMps: 0 });
    expect(f.wheels?.rr?.brakeTempC).toBe(120);
    expect(f.wheels?.fl?.slip).toBeCloseTo(-1); // locked
    expect(f.wheels?.fr?.slip).toBeCloseTo(0); // rolling
    expect(f.wheels?.rr?.slip).toBeCloseTo(0.5); // wheelspin
    expect(f.suspension?.fl).toEqual({
      travelM: expect.closeTo(0.03),
      velocityMps: -0.5,
    });
    expect(f.shiftLights).toEqual({
      fraction: expect.closeTo(0.6),
      rpmStart: 5500,
      rpmEnd: 7200,
    });
    expect(f.absActive).toBeUndefined();
  });

  it('omits shift lights when the game says they are not valid', () => {
    const result = createWrcParser()(
      encodePacket(WRC_SESSION_UPDATE, { ...update, shiftlights_rpm_valid: 0 }),
      ctx,
    );
    expect(result.ok && result.frame.shiftLights).toBeUndefined();
  });

  it('still accepts structure v1, without wheel data', () => {
    const result = createWrcParser()(
      encodePacket(WRC_SESSION_UPDATE_V1, update),
      ctx,
    );
    expect(result.ok && result.frame).toMatchObject({ rpm: 6500, gear: 3 });
    expect(result.ok && result.frame.wheels).toBeUndefined();
  });

  it('reads the experimental channels when that structure is installed', () => {
    const result = createWrcParser()(
      encodePacket(WRC_SESSION_UPDATE_EXPERIMENTAL, {
        ...update,
        stage_previous_split_time: 95.25,
        stage_progress: 0.4,
        vehicle_cluster_abs: 1,
        vehicle_tyre_state_fl: 2,
      }),
      ctx,
    );
    expect(result.ok && result.frame).toMatchObject({
      splitTimeS: 95.25,
      stageProgress: expect.closeTo(0.4),
      absActive: true,
    });
    expect(result.ok && result.frame.tires?.fl?.stateId).toBe(2);
  });

  it('keeps the session through a pause and ignores resume', () => {
    const parse = createWrcParser();
    parse(
      encodePacket(WRC_SESSION_START, { vehicle_id: 132, route_id: 397 }),
      ctx,
    );
    const paused = parse(
      encodePacket(WRC_SESSION_PAUSE, {
        stage_current_time: 80.5,
        stage_current_distance: 2100,
      }),
      ctx,
    );
    expect(paused.ok && paused.frame).toMatchObject({
      paused: true,
      isRaceOn: true,
      carId: '132',
      trackId: '397',
      currentLapS: 80.5,
      distanceM: 2100,
    });
    expect(
      parse(
        encodePacket(WRC_SESSION_RESUME, { stage_current_time: 80.5 }),
        ctx,
      ),
    ).toMatchObject({ ok: false, reason: 'control-packet' });
  });

  it.each([0, 26, 29, 143, 145, 236, 238, 1500])(
    'rejects a %i-byte packet without throwing',
    (length) => {
      expect(createWrcParser()(new Uint8Array(length), ctx)).toMatchObject({
        ok: false,
        reason: 'unexpected-length',
      });
    },
  );
});
