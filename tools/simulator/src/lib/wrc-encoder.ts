import {
  WRC_SESSION_END,
  WRC_SESSION_START,
  WRC_SESSION_UPDATE,
  encodePacket,
} from '@simracing/parsers';
import type { CarSpec, CarState } from './car-sim';

/*
 * EA SPORTS WRC packets in this project's "simracinghub" structure. The
 * simulator works in model axes (X right); WRC uses X positive left, so every
 * X component is negated. Velocity and acceleration are sent in world space,
 * as the game does, with the car's direction vectors.
 */

export interface WrcStage {
  vehicleId: number;
  routeId: number;
  lengthM: number;
}

export function encodeWrcStart(uid: number, stage: WrcStage): Uint8Array {
  return encodePacket(WRC_SESSION_START, {
    packet_uid: uid,
    vehicle_id: stage.vehicleId,
    route_id: stage.routeId,
    location_id: 1,
    stage_length: stage.lengthM,
  });
}

export function encodeWrcEnd(
  uid: number,
  stage: WrcStage,
  timeS: number,
  distanceM: number,
): Uint8Array {
  return encodePacket(WRC_SESSION_END, {
    packet_uid: uid,
    stage_current_time: timeS,
    stage_current_distance: distanceM,
    stage_length: stage.lengthM,
  });
}

export function encodeWrcUpdate(
  uid: number,
  stage: WrcStage,
  state: CarState,
  car: CarSpec,
): Uint8Array {
  const h = state.heading;
  // Model axes: forward (sin h, 0, cos h), right (cos h, 0, -sin h).
  const forward = { x: Math.sin(h), z: Math.cos(h) };
  const right = { x: Math.cos(h), z: -Math.sin(h) };
  const world = (lat: number, long: number) => ({
    x: lat * right.x + long * forward.x,
    z: lat * right.z + long * forward.z,
  });
  const velocity = world(0, state.speedMps);
  const accel = world(state.accel.x, state.accel.z);
  const stageDistance = state.distanceM - (state.lapNumber - 1) * stage.lengthM;

  return encodePacket(WRC_SESSION_UPDATE, {
    packet_uid: uid,
    stage_current_time: state.currentLapS,
    stage_current_distance: stageDistance,
    stage_length: stage.lengthM,
    vehicle_speed: state.speedMps,
    vehicle_transmission_speed: state.speedMps,
    vehicle_engine_rpm_current: state.rpm,
    vehicle_engine_rpm_max: car.rpmMax,
    vehicle_engine_rpm_idle: car.rpmIdle,
    vehicle_gear_index: state.gear,
    vehicle_gear_index_neutral: 0,
    vehicle_gear_index_reverse: car.gearRatios.length + 1,
    vehicle_gear_maximum: car.gearRatios.length,
    vehicle_throttle: state.throttle,
    vehicle_brake: state.brake,
    vehicle_clutch: 0,
    vehicle_steering: state.steer,
    vehicle_handbrake: 0,
    vehicle_position_x: -state.position.x,
    vehicle_position_y: state.position.y,
    vehicle_position_z: state.position.z,
    vehicle_velocity_x: -velocity.x,
    vehicle_velocity_z: velocity.z,
    vehicle_acceleration_x: -accel.x,
    vehicle_acceleration_z: accel.z,
    // Left = -right, then X negated for WRC axes.
    vehicle_left_direction_x: right.x,
    vehicle_left_direction_z: -right.z,
    vehicle_forward_direction_x: -forward.x,
    vehicle_forward_direction_z: forward.z,
    vehicle_up_direction_y: 1,
    // v2: brakes heat up when braking, wheels roll with the car (a little
    // spin on hard throttle), suspension follows the simulated load.
    vehicle_brake_temperature_fl: 250 + state.brake * 450,
    vehicle_brake_temperature_fr: 250 + state.brake * 450,
    vehicle_brake_temperature_bl: 180 + state.brake * 300,
    vehicle_brake_temperature_br: 180 + state.brake * 300,
    vehicle_cp_forward_speed_fl: state.speedMps,
    vehicle_cp_forward_speed_fr: state.speedMps,
    vehicle_cp_forward_speed_bl: state.speedMps * (1 + state.throttle * 0.05),
    vehicle_cp_forward_speed_br: state.speedMps * (1 + state.throttle * 0.05),
    vehicle_hub_position_fl: (state.suspensionNorm.fl - 0.5) * 0.1,
    vehicle_hub_position_fr: (state.suspensionNorm.fr - 0.5) * 0.1,
    vehicle_hub_position_bl: (state.suspensionNorm.rl - 0.5) * 0.1,
    vehicle_hub_position_br: (state.suspensionNorm.rr - 0.5) * 0.1,
    shiftlights_rpm_start: car.upshiftRpm * 0.8,
    shiftlights_rpm_end: car.upshiftRpm,
    shiftlights_fraction: Math.max(
      0,
      (state.rpm - car.upshiftRpm * 0.8) / (car.upshiftRpm * 0.2),
    ),
    shiftlights_rpm_valid: 1,
  });
}
