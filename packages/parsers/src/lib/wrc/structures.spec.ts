import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WRC_CHANNEL_TYPES } from './channels';
import {
  SIMRACINGHUB_EXPERIMENTAL_STRUCTURE,
  SIMRACINGHUB_STRUCTURE,
  WRC_DEFAULT_UPDATE,
  WRC_SESSION_END,
  WRC_SESSION_PAUSE,
  WRC_SESSION_RESUME,
  WRC_SESSION_START,
  WRC_SESSION_UPDATE,
  WRC_SESSION_UPDATE_EXPERIMENTAL,
  WRC_SESSION_UPDATE_V1,
} from './structures';

const ALL_LAYOUTS = [
  WRC_SESSION_START,
  WRC_SESSION_UPDATE,
  WRC_SESSION_UPDATE_V1,
  WRC_SESSION_UPDATE_EXPERIMENTAL,
  WRC_SESSION_END,
  WRC_SESSION_PAUSE,
  WRC_SESSION_RESUME,
  WRC_DEFAULT_UPDATE,
];

// Sizes and offsets counted by hand from the channel types in channels.json.
describe('WRC structures', () => {
  it('has the expected packet sizes', () => {
    expect(WRC_SESSION_START.packetSize).toBe(27);
    expect(WRC_SESSION_UPDATE_V1.packetSize).toBe(144);
    // v1 + 16 wheel floats + 3 shift-light floats + 1 bool.
    expect(WRC_SESSION_UPDATE.packetSize).toBe(144 + 19 * 4 + 1);
    // v2 + split and progress floats + ABS bool + 4 tyre-state bytes.
    expect(WRC_SESSION_UPDATE_EXPERIMENTAL.packetSize).toBe(221 + 8 + 1 + 4);
    expect(WRC_SESSION_END.packetSize).toBe(28);
    expect(WRC_SESSION_PAUSE.packetSize).toBe(20);
    expect(WRC_SESSION_RESUME.packetSize).toBe(12);
    expect(WRC_DEFAULT_UPDATE.packetSize).toBe(237);
  });

  it('gives every packet a distinct length (packets are told apart by it)', () => {
    const sizes = ALL_LAYOUTS.map((l) => l.packetSize);
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it('keeps v1 offsets in v2, adding the new channels after them', () => {
    const v2 = WRC_SESSION_UPDATE.fields;
    expect(v2.vehicle_up_direction_z.offset).toBe(140);
    expect(v2.vehicle_brake_temperature_bl.offset).toBe(144);
    expect(v2.vehicle_cp_forward_speed_fr.offset).toBe(144 + 15 * 4);
    expect(v2.shiftlights_rpm_valid.offset).toBe(220);
  });

  it('places session_update channels where expected', () => {
    const f = WRC_SESSION_UPDATE_V1.fields;
    expect(f.packet_uid.offset).toBe(0);
    expect(f.stage_current_time.offset).toBe(8);
    expect(f.stage_current_distance.offset).toBe(12);
    expect(f.stage_length.offset).toBe(20);
    expect(f.vehicle_gear_index.offset).toBe(48);
    expect(f.vehicle_throttle.offset).toBe(52);
    expect(f.vehicle_position_x.offset).toBe(72);
    expect(f.vehicle_up_direction_z.offset).toBe(140);
  });

  it('matches the default "wrc" structure offsets', () => {
    const f = WRC_DEFAULT_UPDATE.fields;
    expect(f.shiftlights_rpm_valid.offset).toBe(36);
    expect(f.vehicle_gear_index.offset).toBe(37);
    expect(f.vehicle_speed.offset).toBe(41);
    expect(f.vehicle_engine_rpm_current.offset).toBe(193);
    expect(f.stage_current_time.offset).toBe(217);
    expect(f.stage_current_distance.offset).toBe(221);
    expect(f.stage_length.offset).toBe(229);
  });

  it('keeps newer channels out of the main structure', () => {
    const risky =
      /^(stage_progress|stage_result_|vehicle_tyre_state_|game_mode|stage_previous_split_time|vehicle_cluster_abs)/;
    const used = [
      ...SIMRACINGHUB_STRUCTURE.header.channels,
      ...SIMRACINGHUB_STRUCTURE.packets.flatMap((p) => [...p.channels]),
    ];
    for (const channel of used) {
      expect(channel).not.toMatch(risky);
      expect(WRC_CHANNEL_TYPES).toHaveProperty(channel);
    }
  });

  it('never uses the channels that are known to break or are unneeded', () => {
    const banned = /^(stage_result_|game_mode)/;
    for (const p of SIMRACINGHUB_EXPERIMENTAL_STRUCTURE.packets) {
      for (const channel of p.channels) expect(channel).not.toMatch(banned);
    }
  });

  it.each([
    ['simracinghub.json', SIMRACINGHUB_STRUCTURE],
    ['simracinghub_experimental.json', SIMRACINGHUB_EXPERIMENTAL_STRUCTURE],
  ])('docs/wrc/%s matches the code users install', (name, structure) => {
    const file = join(__dirname, '../../../../../docs/wrc', name);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(structure);
  });
});
