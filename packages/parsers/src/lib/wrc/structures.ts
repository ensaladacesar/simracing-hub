import { defineLayout, type Layout } from '../binary';
import { WRC_CHANNEL_TYPES, type WrcChannel } from './channels';

/** Builds a packed layout from an ordered channel list, as the game serialises it. */
function channelLayout<const C extends readonly WrcChannel[]>(
  channels: C,
): Layout<C[number]> {
  return defineLayout(
    channels.map((c) => [c, WRC_CHANNEL_TYPES[c]] as const),
  ) as Layout<C[number]>;
}

/** session_update channels of structure v1 (144 bytes), still accepted. */
const UPDATE_V1 = [
  'stage_current_time',
  'stage_current_distance',
  'stage_length',
  'vehicle_speed',
  'vehicle_transmission_speed',
  'vehicle_engine_rpm_current',
  'vehicle_engine_rpm_max',
  'vehicle_engine_rpm_idle',
  'vehicle_gear_index',
  'vehicle_gear_index_neutral',
  'vehicle_gear_index_reverse',
  'vehicle_gear_maximum',
  'vehicle_throttle',
  'vehicle_brake',
  'vehicle_clutch',
  'vehicle_steering',
  'vehicle_handbrake',
  'vehicle_position_x',
  'vehicle_position_y',
  'vehicle_position_z',
  'vehicle_velocity_x',
  'vehicle_velocity_y',
  'vehicle_velocity_z',
  'vehicle_acceleration_x',
  'vehicle_acceleration_y',
  'vehicle_acceleration_z',
  'vehicle_left_direction_x',
  'vehicle_left_direction_y',
  'vehicle_left_direction_z',
  'vehicle_forward_direction_x',
  'vehicle_forward_direction_y',
  'vehicle_forward_direction_z',
  'vehicle_up_direction_x',
  'vehicle_up_direction_y',
  'vehicle_up_direction_z',
] as const;

/** Added in v2: wheel data and the game's own shift lights (all since v1.3). */
const UPDATE_V2_EXTRA = [
  'vehicle_brake_temperature_bl',
  'vehicle_brake_temperature_br',
  'vehicle_brake_temperature_fl',
  'vehicle_brake_temperature_fr',
  'vehicle_hub_position_bl',
  'vehicle_hub_position_br',
  'vehicle_hub_position_fl',
  'vehicle_hub_position_fr',
  'vehicle_hub_velocity_bl',
  'vehicle_hub_velocity_br',
  'vehicle_hub_velocity_fl',
  'vehicle_hub_velocity_fr',
  'vehicle_cp_forward_speed_bl',
  'vehicle_cp_forward_speed_br',
  'vehicle_cp_forward_speed_fl',
  'vehicle_cp_forward_speed_fr',
  'shiftlights_fraction',
  'shiftlights_rpm_start',
  'shiftlights_rpm_end',
  'shiftlights_rpm_valid',
] as const;

/** Newer channels, some of which stopped UDP output in game v1.8.0. */
const EXPERIMENTAL_EXTRA = [
  'stage_previous_split_time',
  'stage_progress',
  'vehicle_cluster_abs',
  'vehicle_tyre_state_bl',
  'vehicle_tyre_state_br',
  'vehicle_tyre_state_fl',
  'vehicle_tyre_state_fr',
] as const;

const START_CHANNELS = [
  'vehicle_id',
  'vehicle_class_id',
  'vehicle_manufacturer_id',
  'location_id',
  'route_id',
  'stage_length',
  'stage_shakedown',
] as const;
const END_CHANNELS = [
  'stage_current_time',
  'stage_current_distance',
  'stage_length',
] as const;
/** Pause and resume differ in channels only so their sizes differ. */
const PAUSE_CHANNELS = [
  'stage_current_time',
  'stage_current_distance',
] as const;
const RESUME_CHANNELS = ['stage_current_time'] as const;

const HEADER = ['packet_uid'] as const;

function structure<const U extends readonly WrcChannel[]>(
  id: string,
  update: U,
) {
  return {
    versions: { schema: 1, data: 3 },
    id,
    header: { channels: HEADER },
    packets: [
      { id: 'session_start', channels: START_CHANNELS },
      { id: 'session_update', channels: update },
      { id: 'session_end', channels: END_CHANNELS },
      { id: 'session_pause', channels: PAUSE_CHANNELS },
      { id: 'session_resume', channels: RESUME_CHANNELS },
    ],
  } as const;
}

/**
 * This project's packet structure (v2). Serialised as JSON it is the file users
 * copy to Documents/My Games/WRC/telemetry/udp/simracinghub.json (see
 * docs/wrc/simracinghub.json and docs/wrc-setup.md). Versions match the game's
 * own structure files. Packets are told apart by length (asserted unique in
 * the tests), so the header only carries packet_uid.
 */
export const SIMRACINGHUB_STRUCTURE = structure('simracinghub', [
  ...UPDATE_V1,
  ...UPDATE_V2_EXTRA,
]);

/**
 * Same packets plus the newer channels, to try one game version at a time:
 * docs/wrc/simracinghub_experimental.json. Enable it instead of the main one.
 */
export const SIMRACINGHUB_EXPERIMENTAL_STRUCTURE = structure(
  'simracinghub_experimental',
  [...UPDATE_V1, ...UPDATE_V2_EXTRA, ...EXPERIMENTAL_EXTRA],
);

export const WRC_SESSION_START = channelLayout([...HEADER, ...START_CHANNELS]);
export const WRC_SESSION_END = channelLayout([...HEADER, ...END_CHANNELS]);
export const WRC_SESSION_PAUSE = channelLayout([...HEADER, ...PAUSE_CHANNELS]);
export const WRC_SESSION_RESUME = channelLayout([
  ...HEADER,
  ...RESUME_CHANNELS,
]);
/** Current session_update (v2). */
export const WRC_SESSION_UPDATE = channelLayout([
  ...HEADER,
  ...UPDATE_V1,
  ...UPDATE_V2_EXTRA,
]);
/** session_update from structure v1, for users who haven't updated the file. */
export const WRC_SESSION_UPDATE_V1 = channelLayout([...HEADER, ...UPDATE_V1]);
export const WRC_SESSION_UPDATE_EXPERIMENTAL = channelLayout([
  ...HEADER,
  ...UPDATE_V1,
  ...UPDATE_V2_EXTRA,
  ...EXPERIMENTAL_EXTRA,
]);

/**
 * The game's built-in "wrc" structure, session_update packet, from
 * telemetry/readme/udp/wrc.json (versions: schema 1, data 3). Supported so
 * telemetry works even with the stock structure enabled.
 */
export const WRC_DEFAULT_UPDATE = channelLayout([
  'packet_uid',
  'game_total_time',
  'game_delta_time',
  'game_frame_count',
  'shiftlights_fraction',
  'shiftlights_rpm_start',
  'shiftlights_rpm_end',
  'shiftlights_rpm_valid',
  'vehicle_gear_index',
  'vehicle_gear_index_neutral',
  'vehicle_gear_index_reverse',
  'vehicle_gear_maximum',
  'vehicle_speed',
  'vehicle_transmission_speed',
  'vehicle_position_x',
  'vehicle_position_y',
  'vehicle_position_z',
  'vehicle_velocity_x',
  'vehicle_velocity_y',
  'vehicle_velocity_z',
  'vehicle_acceleration_x',
  'vehicle_acceleration_y',
  'vehicle_acceleration_z',
  'vehicle_left_direction_x',
  'vehicle_left_direction_y',
  'vehicle_left_direction_z',
  'vehicle_forward_direction_x',
  'vehicle_forward_direction_y',
  'vehicle_forward_direction_z',
  'vehicle_up_direction_x',
  'vehicle_up_direction_y',
  'vehicle_up_direction_z',
  'vehicle_hub_position_bl',
  'vehicle_hub_position_br',
  'vehicle_hub_position_fl',
  'vehicle_hub_position_fr',
  'vehicle_hub_velocity_bl',
  'vehicle_hub_velocity_br',
  'vehicle_hub_velocity_fl',
  'vehicle_hub_velocity_fr',
  'vehicle_cp_forward_speed_bl',
  'vehicle_cp_forward_speed_br',
  'vehicle_cp_forward_speed_fl',
  'vehicle_cp_forward_speed_fr',
  'vehicle_brake_temperature_bl',
  'vehicle_brake_temperature_br',
  'vehicle_brake_temperature_fl',
  'vehicle_brake_temperature_fr',
  'vehicle_engine_rpm_max',
  'vehicle_engine_rpm_idle',
  'vehicle_engine_rpm_current',
  'vehicle_throttle',
  'vehicle_brake',
  'vehicle_clutch',
  'vehicle_steering',
  'vehicle_handbrake',
  'stage_current_time',
  'stage_current_distance',
  'stage_length',
]);
