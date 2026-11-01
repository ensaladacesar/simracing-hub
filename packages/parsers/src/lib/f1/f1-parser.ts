import {
  kmhToMps,
  psiToKpa,
  type Corner,
  type PerCorner,
  type TelemetryFrame,
  type TireState,
  type Vec3,
} from '@simracing/telemetry-core';
import { createReader, type Layout } from '../binary';
import type { PacketParser, ParseResult } from '../types';
import {
  F1_CAR_DAMAGE_HEAD,
  F1_CAR_DAMAGE_STRIDE,
  F1_CAR_MOTION,
  F1_CAR_STATUS,
  F1_CAR_TELEMETRY,
  F1_HEADER,
  F1_LAP_DATA,
  F1_MAX_CARS,
  F1_PACKET_FORMAT,
  F1_PACKET_ID,
  F1_PACKET_SIZES,
  F1_SESSION_HEAD,
} from './layouts';

const G = 9.80665;
const DIR_SCALE = 32767;
const HEADER_SIZE = F1_HEADER.packetSize;
/** Game wheel suffix for each corner of the model. */
const WHEEL = { fl: 'FL', fr: 'FR', rl: 'RL', rr: 'RR' } as const;

interface F1State {
  sessionUid?: string;
  trackId?: string;
  trackLengthM?: number;
  motion?: Pick<
    TelemetryFrame,
    'position' | 'velocity' | 'accel' | 'yaw' | 'pitch' | 'roll'
  >;
  lap?: {
    lapNumber: number;
    currentLapS: number;
    lastLapS?: number;
    lapDistanceM?: number;
    distanceM: number;
    racePosition?: number;
    currentLapInvalid: boolean;
    inGarage: boolean;
  };
  lastLapValid?: boolean;
  bestLapS?: number;
  status?: { rpmMax: number; rpmIdle: number; fuelNorm?: number };
  wear?: PerCorner<number>;
}

/**
 * F1 25 parser (UDP format 2025). Stateful: motion, session, lap, status and
 * damage packets update the player's state, and each car telemetry packet
 * emits a frame with everything known so far. Create one per UDP socket.
 *
 * Other packet types are valid but unused and come back as control packets.
 */
export function createF1Parser(): PacketParser {
  let state: F1State = {};

  return (data, { receivedAt }): ParseResult => {
    if (data.byteLength < HEADER_SIZE) {
      return {
        ok: false,
        reason: 'unexpected-length',
        detail: `F1 packet of ${data.byteLength} bytes is shorter than its header`,
      };
    }
    const header = createReader(F1_HEADER, data);
    const format = header('packetFormat');
    if (format !== F1_PACKET_FORMAT) {
      return {
        ok: false,
        reason: 'unsupported-format',
        detail: `F1 UDP format ${format}; set Telemetry Settings > UDP Format to ${F1_PACKET_FORMAT}`,
      };
    }

    const packetId = header('packetId');
    const expected = F1_PACKET_SIZES[packetId];
    if (expected === undefined) {
      return {
        ok: false,
        reason: 'control-packet',
        detail: `F1 packet ${packetId} (unused)`,
      };
    }
    if (data.byteLength !== expected) {
      return {
        ok: false,
        reason: 'unexpected-length',
        detail: `F1 packet ${packetId} of ${data.byteLength} bytes; expected ${expected}`,
      };
    }

    const player = header('playerCarIndex');
    if (player >= F1_MAX_CARS) {
      return {
        ok: false,
        reason: 'control-packet',
        detail: 'F1 packet without a player car (spectating)',
      };
    }

    // sessionUID is a random 64-bit value; read it exactly, as text.
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const sessionUid = view
      .getBigUint64(F1_HEADER.fields.sessionUID.offset, true)
      .toString();
    if (sessionUid !== state.sessionUid) state = { sessionUid };

    const car = <N extends string>(layout: Layout<N>, stride: number) =>
      createReader(
        layout,
        data.subarray(
          HEADER_SIZE + player * stride,
          HEADER_SIZE + player * stride + layout.packetSize,
        ),
      );

    switch (packetId) {
      case F1_PACKET_ID.motion:
        readMotion(state, car(F1_CAR_MOTION, F1_CAR_MOTION.packetSize));
        break;
      case F1_PACKET_ID.session: {
        const session = createReader(
          F1_SESSION_HEAD,
          data.subarray(HEADER_SIZE),
        );
        const trackId = session('trackId');
        state.trackId = trackId >= 0 ? String(trackId) : undefined;
        state.trackLengthM = session('trackLength') || undefined;
        break;
      }
      case F1_PACKET_ID.lapData:
        readLap(state, car(F1_LAP_DATA, F1_LAP_DATA.packetSize));
        break;
      case F1_PACKET_ID.carStatus: {
        const status = car(F1_CAR_STATUS, F1_CAR_STATUS.packetSize);
        const capacity = status('fuelCapacity');
        state.status = {
          rpmMax: status('maxRPM'),
          rpmIdle: status('idleRPM'),
          fuelNorm: capacity > 0 ? status('fuelInTank') / capacity : undefined,
        };
        break;
      }
      case F1_PACKET_ID.carDamage: {
        const damage = car(F1_CAR_DAMAGE_HEAD, F1_CAR_DAMAGE_STRIDE);
        state.wear = perCorner((w) => damage(`tyresWear${w}`) / 100);
        break;
      }
      case F1_PACKET_ID.carTelemetry:
        return {
          ok: true,
          frame: telemetryFrame(
            state,
            car(F1_CAR_TELEMETRY, F1_CAR_TELEMETRY.packetSize),
            receivedAt,
            header('sessionTime'),
          ),
        };
    }
    return {
      ok: false,
      reason: 'control-packet',
      detail: `F1 packet ${packetId} (state update)`,
    };
  };
}

function readMotion(
  state: F1State,
  m: (name: keyof typeof F1_CAR_MOTION.fields) => number,
): void {
  const forward = {
    x: m('worldForwardDirX') / DIR_SCALE,
    y: m('worldForwardDirY') / DIR_SCALE,
    z: m('worldForwardDirZ') / DIR_SCALE,
  };
  const right = {
    x: m('worldRightDirX') / DIR_SCALE,
    y: m('worldRightDirY') / DIR_SCALE,
    z: m('worldRightDirZ') / DIR_SCALE,
  };
  const velocity = {
    x: m('worldVelocityX'),
    y: m('worldVelocityY'),
    z: m('worldVelocityZ'),
  };
  state.motion = {
    position: {
      x: m('worldPositionX'),
      y: m('worldPositionY'),
      z: m('worldPositionZ'),
    },
    // Projected on the car's own axes, so the world's handedness doesn't matter.
    velocity: { x: dot(velocity, right), y: 0, z: dot(velocity, forward) },
    // The game reports g; the model uses m/s².
    accel: {
      x: m('gForceLateral') * G,
      y: m('gForceVertical') * G,
      z: m('gForceLongitudinal') * G,
    },
    yaw: m('yaw'),
    pitch: m('pitch'),
    roll: m('roll'),
  };
}

function readLap(
  state: F1State,
  l: (name: keyof typeof F1_LAP_DATA.fields) => number,
): void {
  const lapNumber = l('currentLapNum');
  const previous = state.lap;
  if (previous && lapNumber > previous.lapNumber) {
    // The flag belongs to the lap that just ended.
    state.lastLapValid = !previous.currentLapInvalid;
  }
  const lastLapS = l('lastLapTimeInMS') / 1000 || undefined;
  if (
    previous &&
    lapNumber > previous.lapNumber &&
    lastLapS !== undefined &&
    state.lastLapValid !== false
  ) {
    state.bestLapS = Math.min(state.bestLapS ?? Infinity, lastLapS);
  }
  const lapDistance = l('lapDistance');
  state.lap = {
    lapNumber,
    currentLapS: l('currentLapTimeInMS') / 1000,
    lastLapS,
    // Negative before crossing the line for the first time.
    lapDistanceM: lapDistance >= 0 ? lapDistance : undefined,
    distanceM: l('totalDistance'),
    racePosition: l('carPosition') || undefined,
    currentLapInvalid: l('currentLapInvalid') !== 0,
    inGarage: l('driverStatus') === 0,
  };
}

function telemetryFrame(
  state: F1State,
  t: (name: keyof typeof F1_CAR_TELEMETRY.fields) => number,
  receivedAt: number,
  sessionTimeS: number,
): TelemetryFrame {
  const { lap, status, motion } = state;
  return {
    game: 'f1',
    receivedAt,
    gameTimestampMs: Math.round(sessionTimeS * 1000),
    gameSessionId: state.sessionUid,
    isRaceOn: !lap?.inGarage,
    trackId: state.trackId,

    rpm: t('engineRPM'),
    rpmMax: status?.rpmMax,
    rpmIdle: status?.rpmIdle,
    gear: t('gear'),
    speedMps: kmhToMps(t('speed')),

    throttle: t('throttle'),
    brake: t('brake'),
    clutch: t('clutch') / 100,
    steer: t('steer'),

    ...motion,

    tires: perCorner((w, corner): TireState => ({
      tempC: t(`tyresSurfaceTemperature${w}`),
      pressureKpa: psiToKpa(t(`tyresPressure${w}`)),
      ...(state.wear ? { wearNorm: state.wear[corner] } : {}),
    })),

    trackLengthM: state.trackLengthM,
    distanceM: lap?.distanceM,
    lapDistanceM: lap?.lapDistanceM,
    lapNumber: lap?.lapNumber,
    racePosition: lap?.racePosition,
    currentLapS: lap?.currentLapS,
    lastLapS: lap?.lastLapS,
    lastLapValid: state.lastLapValid,
    bestLapS: state.bestLapS,

    fuelNorm: status?.fuelNorm,
  };
}

type Wheel = (typeof WHEEL)[Corner];

function perCorner<T>(fn: (wheel: Wheel, corner: Corner) => T): PerCorner<T> {
  return {
    fl: fn(WHEEL.fl, 'fl'),
    fr: fn(WHEEL.fr, 'fr'),
    rl: fn(WHEEL.rl, 'rl'),
    rr: fn(WHEEL.rr, 'rr'),
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
