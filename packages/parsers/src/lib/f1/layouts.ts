import { defineLayout } from '../binary';

/*
 * EA SPORTS F1 25 UDP format "2025" (m_packetFormat = 2025), packed and
 * little-endian. Transcribed from the official "F1 25 UDP Specification"
 * (forums.ea.com, F1 Games Info Hub) as reproduced field by field in two
 * independent parsers that agree on every field and packet size:
 * - f1-game-library-models-25 0.5.0 (Rust, crates.io), with size asserts
 * - rehan-br/f1-25-telemetry-decoder (Python), with size tests
 *
 * Only the packets this project uses are described. Per-wheel arrays are in
 * the game's order: RL, RR, FL, FR.
 */

export const F1_PACKET_FORMAT = 2025;
export const F1_MAX_CARS = 22;

export const F1_HEADER = defineLayout([
  ['packetFormat', 'u16'],
  ['gameYear', 'u8'],
  ['gameMajorVersion', 'u8'],
  ['gameMinorVersion', 'u8'],
  ['packetVersion', 'u8'],
  ['packetId', 'u8'],
  ['sessionUID', 'u64'],
  ['sessionTime', 'f32'],
  ['frameIdentifier', 'u32'],
  ['overallFrameIdentifier', 'u32'],
  ['playerCarIndex', 'u8'],
  ['secondaryPlayerCarIndex', 'u8'],
]);

export const F1_PACKET_ID = {
  motion: 0,
  session: 1,
  lapData: 2,
  carTelemetry: 6,
  carStatus: 7,
  carDamage: 10,
} as const;

/** Full packet sizes from the spec, used to reject truncated or other-format packets. */
export const F1_PACKET_SIZES: Record<number, number> = {
  [F1_PACKET_ID.motion]: 1349,
  [F1_PACKET_ID.session]: 753,
  [F1_PACKET_ID.lapData]: 1285,
  [F1_PACKET_ID.carTelemetry]: 1352,
  [F1_PACKET_ID.carStatus]: 1239,
  [F1_PACKET_ID.carDamage]: 1041,
};

/** CarMotionData, 60 bytes per car. */
export const F1_CAR_MOTION = defineLayout([
  ['worldPositionX', 'f32'],
  ['worldPositionY', 'f32'],
  ['worldPositionZ', 'f32'],
  ['worldVelocityX', 'f32'],
  ['worldVelocityY', 'f32'],
  ['worldVelocityZ', 'f32'],
  // Normalised direction vectors, scaled to int16 (divide by 32767).
  ['worldForwardDirX', 's16'],
  ['worldForwardDirY', 's16'],
  ['worldForwardDirZ', 's16'],
  ['worldRightDirX', 's16'],
  ['worldRightDirY', 's16'],
  ['worldRightDirZ', 's16'],
  ['gForceLateral', 'f32'],
  ['gForceLongitudinal', 'f32'],
  ['gForceVertical', 'f32'],
  ['yaw', 'f32'],
  ['pitch', 'f32'],
  ['roll', 'f32'],
]);

/** Start of PacketSessionData (the rest is marshal zones, weather, etc.). */
export const F1_SESSION_HEAD = defineLayout([
  ['weather', 'u8'],
  ['trackTemperature', 's8'],
  ['airTemperature', 's8'],
  ['totalLaps', 'u8'],
  ['trackLength', 'u16'],
  ['sessionType', 'u8'],
  ['trackId', 's8'],
  ['formula', 'u8'],
  ['sessionTimeLeft', 'u16'],
  ['sessionDuration', 'u16'],
  ['pitSpeedLimit', 'u8'],
  ['gamePaused', 'u8'],
  ['isSpectating', 'u8'],
  ['spectatorCarIndex', 'u8'],
  ['sliProNativeSupport', 'u8'],
  ['numMarshalZones', 'u8'],
]);

/** LapData, 57 bytes per car. */
export const F1_LAP_DATA = defineLayout([
  ['lastLapTimeInMS', 'u32'],
  ['currentLapTimeInMS', 'u32'],
  ['sector1TimeMSPart', 'u16'],
  ['sector1TimeMinutesPart', 'u8'],
  ['sector2TimeMSPart', 'u16'],
  ['sector2TimeMinutesPart', 'u8'],
  ['deltaToCarInFrontMSPart', 'u16'],
  ['deltaToCarInFrontMinutesPart', 'u8'],
  ['deltaToRaceLeaderMSPart', 'u16'],
  ['deltaToRaceLeaderMinutesPart', 'u8'],
  ['lapDistance', 'f32'],
  ['totalDistance', 'f32'],
  ['safetyCarDelta', 'f32'],
  ['carPosition', 'u8'],
  ['currentLapNum', 'u8'],
  ['pitStatus', 'u8'],
  ['numPitStops', 'u8'],
  ['sector', 'u8'],
  ['currentLapInvalid', 'u8'],
  ['penalties', 'u8'],
  ['totalWarnings', 'u8'],
  ['cornerCuttingWarnings', 'u8'],
  ['numUnservedDriveThroughPens', 'u8'],
  ['numUnservedStopGoPens', 'u8'],
  ['gridPosition', 'u8'],
  // 0 = in garage, 1 = flying lap, 2 = in lap, 3 = out lap, 4 = on track
  ['driverStatus', 'u8'],
  ['resultStatus', 'u8'],
  ['pitLaneTimerActive', 'u8'],
  ['pitLaneTimeInLaneInMS', 'u16'],
  ['pitStopTimerInMS', 'u16'],
  ['pitStopShouldServePen', 'u8'],
  ['speedTrapFastestSpeed', 'f32'],
  ['speedTrapFastestLap', 'u8'],
]);

/** CarTelemetryData, 60 bytes per car. */
export const F1_CAR_TELEMETRY = defineLayout([
  ['speed', 'u16'], // km/h
  ['throttle', 'f32'], // 0..1
  ['steer', 'f32'], // -1 (left) .. 1 (right)
  ['brake', 'f32'], // 0..1
  ['clutch', 'u8'], // 0..100
  ['gear', 's8'], // 1-8, N = 0, R = -1
  ['engineRPM', 'u16'],
  ['drs', 'u8'],
  ['revLightsPercent', 'u8'],
  ['revLightsBitValue', 'u16'],
  ['brakesTemperatureRL', 'u16'], // °C
  ['brakesTemperatureRR', 'u16'],
  ['brakesTemperatureFL', 'u16'],
  ['brakesTemperatureFR', 'u16'],
  ['tyresSurfaceTemperatureRL', 'u8'], // °C
  ['tyresSurfaceTemperatureRR', 'u8'],
  ['tyresSurfaceTemperatureFL', 'u8'],
  ['tyresSurfaceTemperatureFR', 'u8'],
  ['tyresInnerTemperatureRL', 'u8'], // °C
  ['tyresInnerTemperatureRR', 'u8'],
  ['tyresInnerTemperatureFL', 'u8'],
  ['tyresInnerTemperatureFR', 'u8'],
  ['engineTemperature', 'u16'],
  ['tyresPressureRL', 'f32'], // PSI
  ['tyresPressureRR', 'f32'],
  ['tyresPressureFL', 'f32'],
  ['tyresPressureFR', 'f32'],
  ['surfaceTypeRL', 'u8'],
  ['surfaceTypeRR', 'u8'],
  ['surfaceTypeFL', 'u8'],
  ['surfaceTypeFR', 'u8'],
]);

/** CarStatusData, 55 bytes per car. */
export const F1_CAR_STATUS = defineLayout([
  ['tractionControl', 'u8'],
  ['antiLockBrakes', 'u8'],
  ['fuelMix', 'u8'],
  ['frontBrakeBias', 'u8'],
  ['pitLimiterStatus', 'u8'],
  ['fuelInTank', 'f32'],
  ['fuelCapacity', 'f32'],
  ['fuelRemainingLaps', 'f32'],
  ['maxRPM', 'u16'],
  ['idleRPM', 'u16'],
  ['maxGears', 'u8'],
  ['drsAllowed', 'u8'],
  ['drsActivationDistance', 'u16'],
  ['actualTyreCompound', 'u8'],
  ['visualTyreCompound', 'u8'],
  ['tyresAgeLaps', 'u8'],
  ['vehicleFiaFlags', 's8'],
  ['enginePowerICE', 'f32'],
  ['enginePowerMGUK', 'f32'],
  ['ersStoreEnergy', 'f32'],
  ['ersDeployMode', 'u8'],
  ['ersHarvestedThisLapMGUK', 'f32'],
  ['ersHarvestedThisLapMGUH', 'f32'],
  ['ersDeployedThisLap', 'f32'],
  ['networkPaused', 'u8'],
]);

/** Start of CarDamageData; the full entry is 46 bytes per car. */
export const F1_CAR_DAMAGE_HEAD = defineLayout([
  ['tyresWearRL', 'f32'], // percent
  ['tyresWearRR', 'f32'],
  ['tyresWearFL', 'f32'],
  ['tyresWearFR', 'f32'],
]);
export const F1_CAR_DAMAGE_STRIDE = 46;
