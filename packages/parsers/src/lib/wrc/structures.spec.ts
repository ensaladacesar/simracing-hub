import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WRC_CHANNEL_TYPES } from './channels';
import {
  SIMRACINGHUB_STRUCTURE,
  WRC_DEFAULT_UPDATE,
  WRC_SESSION_END,
  WRC_SESSION_START,
  WRC_SESSION_UPDATE,
} from './structures';

// Sizes and offsets counted by hand from the channel types in channels.json.
describe('WRC structures', () => {
  it('has the expected packet sizes', () => {
    expect(WRC_SESSION_START.packetSize).toBe(27);
    expect(WRC_SESSION_UPDATE.packetSize).toBe(144);
    expect(WRC_SESSION_END.packetSize).toBe(28);
    expect(WRC_DEFAULT_UPDATE.packetSize).toBe(237);
  });

  it('gives every packet a distinct length (packets are told apart by it)', () => {
    const sizes = [
      WRC_SESSION_START,
      WRC_SESSION_UPDATE,
      WRC_SESSION_END,
      WRC_DEFAULT_UPDATE,
    ].map((l) => l.packetSize);
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it('places session_update channels where expected', () => {
    const f = WRC_SESSION_UPDATE.fields;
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

  it('only uses channels that are known to be safe', () => {
    const risky =
      /^(stage_progress|stage_result_|vehicle_tyre_state_|game_mode)/;
    const used = [
      ...SIMRACINGHUB_STRUCTURE.header.channels,
      ...SIMRACINGHUB_STRUCTURE.packets.flatMap((p) => [...p.channels]),
    ];
    for (const channel of used) {
      expect(channel).not.toMatch(risky);
      expect(WRC_CHANNEL_TYPES).toHaveProperty(channel);
    }
  });

  it('is what docs/wrc/simracinghub.json tells users to install', () => {
    const file = join(__dirname, '../../../../../docs/wrc/simracinghub.json');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(
      SIMRACINGHUB_STRUCTURE,
    );
  });
});
