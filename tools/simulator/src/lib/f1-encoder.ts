import {
  F1_CAR_DAMAGE_HEAD,
  F1_CAR_DAMAGE_STRIDE,
  F1_CAR_MOTION,
  F1_CAR_STATUS,
  F1_CAR_TELEMETRY,
  F1_LAP_DATA,
  F1_PACKET_ID,
  F1_SESSION_HEAD,
  encodeF1Packet,
  type F1HeaderValues,
} from '@simracing/parsers';
import { kpaToPsi, mpsToKmh } from '@simracing/telemetry-core';
import type { CarSpec, CarState } from './car-sim';

const G = 9.80665;
const PLAYER = 0;
const TYRE_PRESSURE_KPA = 160;

/*
 * F1 25 packets (UDP format 2025) for the player car at index 0. The car
 * model is a road car, so values are believable rather than F1-like.
 */
export function encodeF1Packets(
  state: CarState,
  car: CarSpec,
  trackLengthM: number,
  sessionUID: number,
  /** Send the slower-changing packets (session, damage) this step. */
  includeSlow: boolean,
): Uint8Array[] {
  const header: F1HeaderValues = {
    playerCarIndex: PLAYER,
    sessionUID,
    sessionTime: state.timeS,
    frameIdentifier: Math.round(state.timeS * 60),
  };
  const h = state.heading;
  const lapDistance = state.distanceM - (state.lapNumber - 1) * trackLengthM;
  const packets: Uint8Array[] = [];

  if (includeSlow) {
    packets.push(
      encodeF1Packet(
        F1_PACKET_ID.session,
        F1_SESSION_HEAD,
        0,
        { trackId: 7, trackLength: Math.round(trackLengthM) },
        header,
      ),
      encodeF1Packet(
        F1_PACKET_ID.carDamage,
        F1_CAR_DAMAGE_HEAD,
        F1_CAR_DAMAGE_STRIDE,
        {
          tyresWearRL: state.distanceM / 500,
          tyresWearRR: state.distanceM / 600,
          tyresWearFL: state.distanceM / 450,
          tyresWearFR: state.distanceM / 550,
        },
        header,
      ),
    );
  }

  packets.push(
    encodeF1Packet(
      F1_PACKET_ID.motion,
      F1_CAR_MOTION,
      F1_CAR_MOTION.packetSize,
      {
        worldPositionX: state.position.x,
        worldPositionY: state.position.y,
        worldPositionZ: state.position.z,
        worldVelocityX: Math.sin(h) * state.speedMps,
        worldVelocityZ: Math.cos(h) * state.speedMps,
        worldForwardDirX: Math.round(Math.sin(h) * 32767),
        worldForwardDirZ: Math.round(Math.cos(h) * 32767),
        worldRightDirX: Math.round(Math.cos(h) * 32767),
        worldRightDirZ: Math.round(-Math.sin(h) * 32767),
        gForceLateral: state.accel.x / G,
        gForceLongitudinal: state.accel.z / G,
        gForceVertical: 1,
        yaw: h,
      },
      header,
    ),
    encodeF1Packet(
      F1_PACKET_ID.lapData,
      F1_LAP_DATA,
      F1_LAP_DATA.packetSize,
      {
        lastLapTimeInMS: Math.round((state.lastLapS ?? 0) * 1000),
        currentLapTimeInMS: Math.round(state.currentLapS * 1000),
        lapDistance,
        totalDistance: state.distanceM,
        carPosition: 1,
        currentLapNum: state.lapNumber,
        driverStatus: 4,
        resultStatus: 2,
      },
      header,
    ),
    encodeF1Packet(
      F1_PACKET_ID.carStatus,
      F1_CAR_STATUS,
      F1_CAR_STATUS.packetSize,
      {
        fuelInTank: state.fuelNorm * 100,
        fuelCapacity: 100,
        maxRPM: car.rpmMax,
        idleRPM: car.rpmIdle,
        maxGears: car.gearRatios.length,
      },
      header,
    ),
    encodeF1Packet(
      F1_PACKET_ID.carTelemetry,
      F1_CAR_TELEMETRY,
      F1_CAR_TELEMETRY.packetSize,
      {
        speed: Math.round(mpsToKmh(state.speedMps)),
        throttle: state.throttle,
        brake: state.brake,
        steer: state.steer,
        gear: state.gear,
        engineRPM: Math.round(state.rpm),
        tyresSurfaceTemperatureRL: Math.round(state.tireTempC.rl),
        tyresSurfaceTemperatureRR: Math.round(state.tireTempC.rr),
        tyresSurfaceTemperatureFL: Math.round(state.tireTempC.fl),
        tyresSurfaceTemperatureFR: Math.round(state.tireTempC.fr),
        tyresPressureRL: kpaToPsi(TYRE_PRESSURE_KPA),
        tyresPressureRR: kpaToPsi(TYRE_PRESSURE_KPA),
        tyresPressureFL: kpaToPsi(TYRE_PRESSURE_KPA),
        tyresPressureFR: kpaToPsi(TYRE_PRESSURE_KPA),
      },
      header,
    ),
  );
  return packets;
}
