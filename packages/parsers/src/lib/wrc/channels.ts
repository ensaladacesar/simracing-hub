import type { FieldType } from '../binary';

/*
 * EA SPORTS WRC writes its channel list to
 * Documents/My Games/WRC/telemetry/readme/channels.json every time it starts.
 * Types below are transcribed from that file (versions: schema 1, data 2),
 * for the channels this project uses. Units, from the same file:
 * - speeds m/s, positions m, accelerations m/s², times s, rpm, temperatures °C
 * - pedals 0..1, steering -1 (left) .. 1 (right)
 * - axes: X positive LEFT, Y positive up, Z positive forward
 *
 * Channels that existed since game v1.3 go in the main structure. Newer ones
 * (some stopped UDP output in v1.8.0) only go in the experimental structure:
 * stage_previous_split_time, stage_progress, vehicle_cluster_abs,
 * vehicle_tyre_state_*. stage_result_* and game_mode are not used at all.
 */
export const WRC_CHANNEL_TYPES = {
  packet_uid: 'u64',
  game_total_time: 'f32',
  game_delta_time: 'f32',
  game_frame_count: 'u64',

  shiftlights_fraction: 'f32',
  shiftlights_rpm_start: 'f32',
  shiftlights_rpm_end: 'f32',
  shiftlights_rpm_valid: 'bool',

  vehicle_gear_index: 'u8',
  vehicle_gear_index_neutral: 'u8',
  vehicle_gear_index_reverse: 'u8',
  vehicle_gear_maximum: 'u8',
  vehicle_speed: 'f32',
  vehicle_transmission_speed: 'f32',

  vehicle_position_x: 'f32',
  vehicle_position_y: 'f32',
  vehicle_position_z: 'f32',
  vehicle_velocity_x: 'f32',
  vehicle_velocity_y: 'f32',
  vehicle_velocity_z: 'f32',
  vehicle_acceleration_x: 'f32',
  vehicle_acceleration_y: 'f32',
  vehicle_acceleration_z: 'f32',
  vehicle_left_direction_x: 'f32',
  vehicle_left_direction_y: 'f32',
  vehicle_left_direction_z: 'f32',
  vehicle_forward_direction_x: 'f32',
  vehicle_forward_direction_y: 'f32',
  vehicle_forward_direction_z: 'f32',
  vehicle_up_direction_x: 'f32',
  vehicle_up_direction_y: 'f32',
  vehicle_up_direction_z: 'f32',

  vehicle_hub_position_bl: 'f32',
  vehicle_hub_position_br: 'f32',
  vehicle_hub_position_fl: 'f32',
  vehicle_hub_position_fr: 'f32',
  vehicle_hub_velocity_bl: 'f32',
  vehicle_hub_velocity_br: 'f32',
  vehicle_hub_velocity_fl: 'f32',
  vehicle_hub_velocity_fr: 'f32',
  vehicle_cp_forward_speed_bl: 'f32',
  vehicle_cp_forward_speed_br: 'f32',
  vehicle_cp_forward_speed_fl: 'f32',
  vehicle_cp_forward_speed_fr: 'f32',
  vehicle_brake_temperature_bl: 'f32',
  vehicle_brake_temperature_br: 'f32',
  vehicle_brake_temperature_fl: 'f32',
  vehicle_brake_temperature_fr: 'f32',

  vehicle_engine_rpm_max: 'f32',
  vehicle_engine_rpm_idle: 'f32',
  vehicle_engine_rpm_current: 'f32',
  vehicle_throttle: 'f32',
  vehicle_brake: 'f32',
  vehicle_clutch: 'f32',
  vehicle_steering: 'f32',
  vehicle_handbrake: 'f32',

  stage_current_time: 'f32',
  stage_current_distance: 'f64',
  stage_length: 'f64',
  stage_shakedown: 'bool',

  // Newer channels: experimental structure only (see above).
  stage_previous_split_time: 'f32',
  stage_progress: 'f32',
  vehicle_cluster_abs: 'bool',
  vehicle_tyre_state_bl: 'u8',
  vehicle_tyre_state_br: 'u8',
  vehicle_tyre_state_fl: 'u8',
  vehicle_tyre_state_fr: 'u8',

  vehicle_id: 'u16',
  vehicle_class_id: 'u16',
  vehicle_manufacturer_id: 'u16',
  location_id: 'u16',
  route_id: 'u16',
} as const satisfies Record<string, FieldType>;

export type WrcChannel = keyof typeof WRC_CHANNEL_TYPES;
