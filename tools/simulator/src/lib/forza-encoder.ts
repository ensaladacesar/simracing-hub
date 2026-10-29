import {
  FORZA_HORIZON,
  FORZA_MOTORSPORT_DASH,
  encodePacket,
} from '@simracing/parsers';
import { celsiusToFahrenheit } from '@simracing/telemetry-core';
import type { CarSpec, CarState } from './car-sim';

export type ForzaGame = 'forza-motorsport' | 'forza-horizon';

const CAR_ORDINAL = 1234;
const TRACK_ORDINAL = 100;

/** Encodes the car state as a Forza "Data Out" packet, in Forza's units. */
export function encodeForza(
  game: ForzaGame,
  state: CarState,
  car: CarSpec,
  raceOn = true,
): Uint8Array {
  const tireTempF = (c: number) => celsiusToFahrenheit(c);
  const common = {
    IsRaceOn: raceOn ? 1 : 0,
    TimestampMS: Math.round(state.timeS * 1000) >>> 0,
    EngineMaxRpm: car.rpmMax,
    EngineIdleRpm: car.rpmIdle,
    CurrentEngineRpm: state.rpm,
    AccelerationX: state.accel.x,
    AccelerationY: state.accel.y,
    AccelerationZ: state.accel.z,
    VelocityZ: state.speedMps,
    AngularVelocityY: state.yawRate,
    Yaw: state.heading,
    NormalizedSuspensionTravelFrontLeft: state.suspensionNorm.fl,
    NormalizedSuspensionTravelFrontRight: state.suspensionNorm.fr,
    NormalizedSuspensionTravelRearLeft: state.suspensionNorm.rl,
    NormalizedSuspensionTravelRearRight: state.suspensionNorm.rr,
    CarOrdinal: CAR_ORDINAL,
    PositionX: state.position.x,
    PositionY: state.position.y,
    PositionZ: state.position.z,
    Speed: state.speedMps,
    TireTempFrontLeft: tireTempF(state.tireTempC.fl),
    TireTempFrontRight: tireTempF(state.tireTempC.fr),
    TireTempRearLeft: tireTempF(state.tireTempC.rl),
    TireTempRearRight: tireTempF(state.tireTempC.rr),
    Fuel: state.fuelNorm,
    DistanceTraveled: state.distanceM,
    BestLap: state.bestLapS ?? 0,
    LastLap: state.lastLapS ?? 0,
    CurrentLap: state.currentLapS,
    CurrentRaceTime: state.timeS,
    // Forza reports laps completed.
    LapNumber: state.lapNumber - 1,
    RacePosition: 1,
    Accel: Math.round(state.throttle * 255),
    Brake: Math.round(state.brake * 255),
    Clutch: 0,
    HandBrake: 0,
    Gear: state.gear,
    Steer: Math.round(state.steer * 127),
  };

  return game === 'forza-motorsport'
    ? encodePacket(FORZA_MOTORSPORT_DASH, {
        ...common,
        TrackOrdinal: TRACK_ORDINAL,
      })
    : encodePacket(FORZA_HORIZON, common);
}
