import { defineLayout } from '../binary';

/*
 * Transcribed field by field from the official Turn 10 / Playground docs:
 * - Forza Motorsport "Data Out" Documentation (support.forza.net, article
 *   21742934024211, updated 2023-10-18): "Sled" and "Dash" formats.
 * - Forza Horizon 6 "Data Out" Documentation (support.forza.net, article
 *   51744149102611, updated 2026-05-15): single 324-byte format.
 *
 * There is no official Forza Horizon 5 document. FH6 states it "carries
 * forward" the previous format, so FH5 is parsed with the FH6 layout until a
 * real FH5 capture confirms or refutes it.
 */

/** Fields shared by every format, up to and including NumCylinders. */
const sledFields = (puddleType: 'f32' | 's32') =>
  [
    ['IsRaceOn', 's32'],
    ['TimestampMS', 'u32'],
    ['EngineMaxRpm', 'f32'],
    ['EngineIdleRpm', 'f32'],
    ['CurrentEngineRpm', 'f32'],
    ['AccelerationX', 'f32'],
    ['AccelerationY', 'f32'],
    ['AccelerationZ', 'f32'],
    ['VelocityX', 'f32'],
    ['VelocityY', 'f32'],
    ['VelocityZ', 'f32'],
    ['AngularVelocityX', 'f32'],
    ['AngularVelocityY', 'f32'],
    ['AngularVelocityZ', 'f32'],
    ['Yaw', 'f32'],
    ['Pitch', 'f32'],
    ['Roll', 'f32'],
    ['NormalizedSuspensionTravelFrontLeft', 'f32'],
    ['NormalizedSuspensionTravelFrontRight', 'f32'],
    ['NormalizedSuspensionTravelRearLeft', 'f32'],
    ['NormalizedSuspensionTravelRearRight', 'f32'],
    ['TireSlipRatioFrontLeft', 'f32'],
    ['TireSlipRatioFrontRight', 'f32'],
    ['TireSlipRatioRearLeft', 'f32'],
    ['TireSlipRatioRearRight', 'f32'],
    ['WheelRotationSpeedFrontLeft', 'f32'],
    ['WheelRotationSpeedFrontRight', 'f32'],
    ['WheelRotationSpeedRearLeft', 'f32'],
    ['WheelRotationSpeedRearRight', 'f32'],
    ['WheelOnRumbleStripFrontLeft', 's32'],
    ['WheelOnRumbleStripFrontRight', 's32'],
    ['WheelOnRumbleStripRearLeft', 's32'],
    // Spelled "heelOnRumbleStripRearRight" in the FM doc (typo).
    ['WheelOnRumbleStripRearRight', 's32'],
    // FM: F32 puddle depth 0..1. FH6: S32 flag 0/1.
    ['WheelInPuddleFrontLeft', puddleType],
    ['WheelInPuddleFrontRight', puddleType],
    ['WheelInPuddleRearLeft', puddleType],
    ['WheelInPuddleRearRight', puddleType],
    ['SurfaceRumbleFrontLeft', 'f32'],
    ['SurfaceRumbleFrontRight', 'f32'],
    ['SurfaceRumbleRearLeft', 'f32'],
    ['SurfaceRumbleRearRight', 'f32'],
    ['TireSlipAngleFrontLeft', 'f32'],
    ['TireSlipAngleFrontRight', 'f32'],
    ['TireSlipAngleRearLeft', 'f32'],
    ['TireSlipAngleRearRight', 'f32'],
    ['TireCombinedSlipFrontLeft', 'f32'],
    ['TireCombinedSlipFrontRight', 'f32'],
    ['TireCombinedSlipRearLeft', 'f32'],
    ['TireCombinedSlipRearRight', 'f32'],
    ['SuspensionTravelMetersFrontLeft', 'f32'],
    ['SuspensionTravelMetersFrontRight', 'f32'],
    ['SuspensionTravelMetersRearLeft', 'f32'],
    ['SuspensionTravelMetersRearRight', 'f32'],
    ['CarOrdinal', 's32'],
    ['CarClass', 's32'],
    ['CarPerformanceIndex', 's32'],
    ['DrivetrainType', 's32'],
    ['NumCylinders', 's32'],
  ] as const;

/** Fields shared by FM "Dash" and FH, from PositionX to NormalizedAIBrakeDifference. */
const dashFields = [
  ['PositionX', 'f32'],
  ['PositionY', 'f32'],
  ['PositionZ', 'f32'],
  ['Speed', 'f32'],
  ['Power', 'f32'],
  ['Torque', 'f32'],
  ['TireTempFrontLeft', 'f32'],
  ['TireTempFrontRight', 'f32'],
  ['TireTempRearLeft', 'f32'],
  ['TireTempRearRight', 'f32'],
  ['Boost', 'f32'],
  ['Fuel', 'f32'],
  ['DistanceTraveled', 'f32'],
  ['BestLap', 'f32'],
  ['LastLap', 'f32'],
  ['CurrentLap', 'f32'],
  ['CurrentRaceTime', 'f32'],
  ['LapNumber', 'u16'],
  ['RacePosition', 'u8'],
  ['Accel', 'u8'],
  ['Brake', 'u8'],
  ['Clutch', 'u8'],
  ['HandBrake', 'u8'],
  ['Gear', 'u8'],
  ['Steer', 's8'],
  ['NormalizedDrivingLine', 's8'],
  ['NormalizedAIBrakeDifference', 's8'],
] as const;

export const FORZA_SLED_SIZE = 232;
export const FORZA_MOTORSPORT_DASH_SIZE = 331;
export const FORZA_HORIZON_SIZE = 324;

export const FORZA_MOTORSPORT_SLED = defineLayout(
  sledFields('f32'),
  FORZA_SLED_SIZE,
);

export const FORZA_MOTORSPORT_DASH = defineLayout(
  [
    ...sledFields('f32'),
    ...dashFields,
    ['TireWearFrontLeft', 'f32'],
    ['TireWearFrontRight', 'f32'],
    ['TireWearRearLeft', 'f32'],
    ['TireWearRearRight', 'f32'],
    ['TrackOrdinal', 's32'],
  ],
  FORZA_MOTORSPORT_DASH_SIZE,
);

/** Declared fields cover 323 bytes; the packet carries 1 byte of padding. */
export const FORZA_HORIZON = defineLayout(
  [
    ...sledFields('s32'),
    ['CarGroup', 'u32'],
    ['SmashableVelDiff', 'f32'],
    ['SmashableMass', 'f32'],
    ...dashFields,
  ],
  FORZA_HORIZON_SIZE,
);
