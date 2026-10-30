import type { Gear, TelemetryFrame, Vec3 } from '@simracing/telemetry-core';
import { clamp } from '@simracing/telemetry-core';
import { createReader } from '../binary';
import type { PacketParser, ParseResult } from '../types';
import {
  WRC_DEFAULT_UPDATE,
  WRC_SESSION_END,
  WRC_SESSION_START,
  WRC_SESSION_UPDATE,
} from './structures';

/** A stage counts as finished when session_end arrives this close to its end. */
const FINISH_TOLERANCE_M = 25;

/** Channels shared by our session_update and the game's default packet. */
type UpdateChannel = keyof typeof WRC_SESSION_UPDATE.fields &
  keyof typeof WRC_DEFAULT_UPDATE.fields;
type Read = (name: UpdateChannel) => number;

interface StageState {
  carId?: string;
  trackId?: string;
  /** After a completed stage, further updates are not racing. */
  finished: boolean;
}

/**
 * EA SPORTS WRC parser. Stateful: session_start carries the car and stage,
 * which then label the update frames. Create one per UDP socket.
 *
 * Packets are identified by length: this project's structure (session_start,
 * session_update, session_end) or the game's default "wrc" session_update.
 *
 * A rally stage is reported as one lap: when session_end arrives at the end of
 * the stage, the frame moves to lap 2 with the stage time as lastLapS, so the
 * session tracker records it as a completed lap.
 */
export function createWrcParser(): PacketParser {
  const stage: StageState = { finished: false };

  return (data, { receivedAt }): ParseResult => {
    switch (data.byteLength) {
      case WRC_SESSION_START.packetSize: {
        const read = createReader(WRC_SESSION_START, data);
        stage.carId = String(read('vehicle_id'));
        stage.trackId = String(read('route_id'));
        stage.finished = false;
        return {
          ok: false,
          reason: 'control-packet',
          detail: 'WRC session_start',
        };
      }

      case WRC_SESSION_UPDATE.packetSize:
      case WRC_DEFAULT_UPDATE.packetSize: {
        const layout =
          data.byteLength === WRC_SESSION_UPDATE.packetSize
            ? WRC_SESSION_UPDATE
            : WRC_DEFAULT_UPDATE;
        const frame = updateFrame(
          createReader(layout, data),
          receivedAt,
          stage,
        );
        if (layout === WRC_DEFAULT_UPDATE) {
          const read = createReader(WRC_DEFAULT_UPDATE, data);
          frame.gameTimestampMs = Math.round(read('game_total_time') * 1000);
        }
        return { ok: true, frame };
      }

      case WRC_SESSION_END.packetSize: {
        const read = createReader(WRC_SESSION_END, data);
        const timeS = read('stage_current_time');
        const distanceM = read('stage_current_distance');
        const lengthM = read('stage_length');
        const completed =
          lengthM > 0 && distanceM >= lengthM - FINISH_TOLERANCE_M && timeS > 0;
        stage.finished = completed;
        const frame: TelemetryFrame = {
          game: 'ea-wrc',
          receivedAt,
          // A retirement or restart ends the session without a stage time.
          isRaceOn: completed,
          carId: stage.carId,
          trackId: stage.trackId,
          distanceM,
          trackLengthM: lengthM,
          currentRaceS: timeS,
          ...(completed
            ? { lapNumber: 2, lastLapS: timeS, currentLapS: 0 }
            : { lapNumber: 1, currentLapS: timeS }),
        };
        return { ok: true, frame };
      }

      default:
        return {
          ok: false,
          reason: 'unexpected-length',
          detail: `WRC packet of ${data.byteLength} bytes; expected ${WRC_SESSION_UPDATE.packetSize} (update), ${WRC_SESSION_START.packetSize} (start), ${WRC_SESSION_END.packetSize} (end) or ${WRC_DEFAULT_UPDATE.packetSize} (default "wrc" structure)`,
        };
    }
  };
}

function updateFrame(
  read: Read,
  receivedAt: number,
  stage: StageState,
): TelemetryFrame {
  // Direction vectors and world-space vectors share the game's axes, so dot
  // products give car-local components regardless of the X-left convention.
  const left = vec(read, 'vehicle_left_direction');
  const forward = vec(read, 'vehicle_forward_direction');
  const up = vec(read, 'vehicle_up_direction');
  const toLocal = (v: Vec3): Vec3 => ({
    x: -dot(v, left), // model: x = right
    y: dot(v, up),
    z: dot(v, forward),
  });
  const timeS = read('stage_current_time');

  return {
    game: 'ea-wrc',
    receivedAt,
    isRaceOn: !stage.finished,
    carId: stage.carId,
    trackId: stage.trackId,

    rpm: read('vehicle_engine_rpm_current'),
    rpmMax: read('vehicle_engine_rpm_max'),
    rpmIdle: read('vehicle_engine_rpm_idle'),
    gear: gear(read),
    // Body speed; vehicle_transmission_speed is the speedo value and can differ.
    speedMps: read('vehicle_speed'),

    throttle: clamp(read('vehicle_throttle'), 0, 1),
    brake: clamp(read('vehicle_brake'), 0, 1),
    clutch: clamp(read('vehicle_clutch'), 0, 1),
    handbrake: clamp(read('vehicle_handbrake'), 0, 1),
    steer: clamp(read('vehicle_steering'), -1, 1),

    accel: toLocal(vec(read, 'vehicle_acceleration')),
    velocity: toLocal(vec(read, 'vehicle_velocity')),
    // Heading from the forward vector, with X flipped to point right.
    yaw: Math.atan2(-forward.x, forward.z),
    pitch: Math.asin(clamp(forward.y, -1, 1)),
    // Positive when the left side is higher, i.e. leaning right.
    roll: Math.asin(clamp(left.y, -1, 1)),

    position: flipX(vec(read, 'vehicle_position')),
    distanceM: read('stage_current_distance'),
    trackLengthM: read('stage_length'),
    lapNumber: stage.finished ? 2 : 1,
    currentLapS: timeS,
    currentRaceS: timeS,
  };
}

/** Maps the game's gear index (with its own N and R values) to -1/0/1..n. */
function gear(read: Read): Gear {
  const index = read('vehicle_gear_index');
  if (index === read('vehicle_gear_index_reverse')) return -1;
  if (index === read('vehicle_gear_index_neutral')) return 0;
  return index;
}

type VecPrefix =
  | 'vehicle_position'
  | 'vehicle_velocity'
  | 'vehicle_acceleration'
  | 'vehicle_left_direction'
  | 'vehicle_forward_direction'
  | 'vehicle_up_direction';

function vec(read: Read, prefix: VecPrefix): Vec3 {
  return {
    x: read(`${prefix}_x`),
    y: read(`${prefix}_y`),
    z: read(`${prefix}_z`),
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** WRC world X points left; the model's points right. */
function flipX(v: Vec3): Vec3 {
  return { x: -v.x, y: v.y, z: v.z };
}
