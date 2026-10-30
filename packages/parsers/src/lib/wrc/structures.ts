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

/**
 * This project's packet structure. Serialised as JSON it is the file users
 * copy to Documents/My Games/WRC/telemetry/udp/simracinghub.json (see
 * docs/wrc/simracinghub.json and docs/wrc-setup.md). Versions match the
 * game's own structure files.
 *
 * Packets are told apart by length (asserted unique in the tests), so the
 * header only carries packet_uid.
 */
export const SIMRACINGHUB_STRUCTURE = {
  versions: { schema: 1, data: 3 },
  id: 'simracinghub',
  header: { channels: ['packet_uid'] },
  packets: [
    {
      id: 'session_start',
      channels: [
        'vehicle_id',
        'vehicle_class_id',
        'vehicle_manufacturer_id',
        'location_id',
        'route_id',
        'stage_length',
        'stage_shakedown',
      ],
    },
    {
      id: 'session_update',
      channels: [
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
      ],
    },
    {
      id: 'session_end',
      channels: [
        'stage_current_time',
        'stage_current_distance',
        'stage_length',
      ],
    },
  ],
} as const;

const HEADER = SIMRACINGHUB_STRUCTURE.header.channels;
const [START, UPDATE, END] = SIMRACINGHUB_STRUCTURE.packets;

export const WRC_SESSION_START = channelLayout([...HEADER, ...START.channels]);
export const WRC_SESSION_UPDATE = channelLayout([
  ...HEADER,
  ...UPDATE.channels,
]);
export const WRC_SESSION_END = channelLayout([...HEADER, ...END.channels]);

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
