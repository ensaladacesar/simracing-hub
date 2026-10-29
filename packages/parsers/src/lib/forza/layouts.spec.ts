import {
  FORZA_HORIZON,
  FORZA_MOTORSPORT_DASH,
  FORZA_MOTORSPORT_SLED,
} from './layouts';

// Expected offsets counted by hand from the official docs, independently of
// defineLayout, so a mistyped field type in layouts.ts shows up here.
describe('forza layouts', () => {
  it('Sled is 232 bytes', () => {
    expect(FORZA_MOTORSPORT_SLED.dataSize).toBe(232);
    expect(FORZA_MOTORSPORT_SLED.fields.NumCylinders.offset).toBe(228);
  });

  it('Motorsport Dash is 331 bytes with no padding', () => {
    const f = FORZA_MOTORSPORT_DASH.fields;
    expect(FORZA_MOTORSPORT_DASH.dataSize).toBe(331);
    expect(FORZA_MOTORSPORT_DASH.packetSize).toBe(331);
    expect(f.CurrentEngineRpm.offset).toBe(16);
    expect(f.WheelOnRumbleStripFrontLeft.offset).toBe(116);
    expect(f.CarOrdinal.offset).toBe(212);
    expect(f.PositionX.offset).toBe(232);
    expect(f.Speed.offset).toBe(244);
    expect(f.TireTempFrontLeft.offset).toBe(256);
    expect(f.Fuel.offset).toBe(276);
    expect(f.BestLap.offset).toBe(284);
    expect(f.CurrentRaceTime.offset).toBe(296);
    expect(f.LapNumber.offset).toBe(300);
    expect(f.RacePosition.offset).toBe(302);
    expect(f.Accel.offset).toBe(303);
    expect(f.Gear.offset).toBe(307);
    expect(f.Steer.offset).toBe(308);
    expect(f.TireWearFrontLeft.offset).toBe(311);
    expect(f.TrackOrdinal.offset).toBe(327);
  });

  it('Horizon is 324 bytes: 323 of fields plus 1 of padding', () => {
    const f = FORZA_HORIZON.fields;
    expect(FORZA_HORIZON.dataSize).toBe(323);
    expect(FORZA_HORIZON.packetSize).toBe(324);
    expect(f.WheelInPuddleFrontLeft.type).toBe('s32');
    expect(f.CarGroup.offset).toBe(232);
    expect(f.SmashableMass.offset).toBe(240);
    expect(f.PositionX.offset).toBe(244);
    expect(f.Speed.offset).toBe(256);
    expect(f.LapNumber.offset).toBe(312);
    expect(f.Accel.offset).toBe(315);
    expect(f.Gear.offset).toBe(319);
    expect(f.Steer.offset).toBe(320);
    expect(f.NormalizedAIBrakeDifference.offset).toBe(322);
  });
});
