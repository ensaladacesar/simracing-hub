import type {
  Corner,
  Gear,
  PerCorner,
  SuspensionState,
  TelemetryFrame,
  Vec3,
  WheelState,
} from '@simracing/telemetry-core';
import { clamp } from '@simracing/telemetry-core';
import { createReader, type Layout } from '../binary';
import type { PacketParser, ParseResult } from '../types';
import type { WrcChannel } from './channels';
import {
  WRC_DEFAULT_UPDATE,
  WRC_SESSION_END,
  WRC_SESSION_PAUSE,
  WRC_SESSION_RESUME,
  WRC_SESSION_START,
  WRC_SESSION_UPDATE,
  WRC_SESSION_UPDATE_EXPERIMENTAL,
  WRC_SESSION_UPDATE_V1,
} from './structures';

/** A stage counts as finished when session_end arrives this close to its end. */
const FINISH_TOLERANCE_M = 25;
/** Below this speed, wheel slip is measured against this floor (m/s). */
const SLIP_MIN_SPEED_MPS = 2;

/** Channels every update layout has (v1, v2, experimental, game default). */
type UpdateChannel = keyof typeof WRC_SESSION_UPDATE_V1.fields &
  keyof typeof WRC_DEFAULT_UPDATE.fields;
type Read = (name: UpdateChannel) => number;
/** For channels only some layouts carry. */
type ReadOptional = (name: WrcChannel) => number | undefined;

const UPDATE_LAYOUTS = new Map<number, Layout<string>>(
  [
    WRC_SESSION_UPDATE,
    WRC_SESSION_UPDATE_V1,
    WRC_SESSION_UPDATE_EXPERIMENTAL,
    WRC_DEFAULT_UPDATE,
  ].map((l) => [l.packetSize, l as Layout<string>]),
);

/** Model corner -> WRC wheel suffix (WRC says "back", not "rear"). */
const WHEEL: Record<Corner, 'fl' | 'fr' | 'bl' | 'br'> = {
  fl: 'fl',
  fr: 'fr',
  rl: 'bl',
  rr: 'br',
};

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
 * Packets are identified by length: this project's structure (v2, the older
 * v1 or the experimental variant: start, update, end, pause, resume) or the
 * game's default "wrc" session_update.
 *
 * A rally stage is reported as one lap: when session_end arrives at the end of
 * the stage, the frame moves to lap 2 with the stage time as lastLapS, so the
 * session tracker records it as a completed lap. session_pause produces a
 * paused frame, which keeps the session open while the game is paused.
 */
export function createWrcParser(): PacketParser {
  const stage: StageState = { finished: false };

  return (data, { receivedAt }): ParseResult => {
    const updateLayout = UPDATE_LAYOUTS.get(data.byteLength);
    if (updateLayout) {
      const read = createReader(updateLayout, data);
      const readOptional: ReadOptional = (name) =>
        name in updateLayout.fields ? read(name) : undefined;
      const frame = updateFrame(read as Read, readOptional, receivedAt, stage);
      const gameTime = readOptional('game_total_time');
      if (gameTime !== undefined) {
        frame.gameTimestampMs = Math.round(gameTime * 1000);
      }
      return { ok: true, frame };
    }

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

      case WRC_SESSION_PAUSE.packetSize: {
        const read = createReader(WRC_SESSION_PAUSE, data);
        return {
          ok: true,
          frame: {
            game: 'ea-wrc',
            receivedAt,
            isRaceOn: !stage.finished,
            paused: true,
            carId: stage.carId,
            trackId: stage.trackId,
            currentLapS: read('stage_current_time'),
            currentRaceS: read('stage_current_time'),
            distanceM: read('stage_current_distance'),
            lapNumber: stage.finished ? 2 : 1,
          },
        };
      }

      case WRC_SESSION_RESUME.packetSize:
        // The next session_update clears the pause.
        return {
          ok: false,
          reason: 'control-packet',
          detail: 'WRC session_resume',
        };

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
          detail: `WRC packet of ${data.byteLength} bytes; expected ${[...UPDATE_LAYOUTS.keys()].join('/')} (update), ${WRC_SESSION_START.packetSize} (start), ${WRC_SESSION_END.packetSize} (end), ${WRC_SESSION_PAUSE.packetSize} (pause) or ${WRC_SESSION_RESUME.packetSize} (resume). Is docs/wrc/simracinghub.json the installed structure?`,
        };
    }
  };
}

function updateFrame(
  read: Read,
  readOptional: ReadOptional,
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
  const speedMps = read('vehicle_speed');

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
    speedMps,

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

    ...wheelData(readOptional, speedMps),
    ...optionalExtras(readOptional),
  };
}

/** Brakes, wheel speed and suspension, when the layout carries them (v2+). */
function wheelData(
  readOptional: ReadOptional,
  speedMps: number,
): Pick<TelemetryFrame, 'wheels' | 'suspension'> {
  if (readOptional('vehicle_brake_temperature_fl') === undefined) return {};
  const corner = <T>(fn: (w: (typeof WHEEL)[Corner]) => T): PerCorner<T> => ({
    fl: fn(WHEEL.fl),
    fr: fn(WHEEL.fr),
    rl: fn(WHEEL.rl),
    rr: fn(WHEEL.rr),
  });
  return {
    wheels: corner((w): WheelState => {
      const wheelSpeedMps = readOptional(`vehicle_cp_forward_speed_${w}`) ?? 0;
      return {
        brakeTempC: readOptional(`vehicle_brake_temperature_${w}`),
        wheelSpeedMps,
        slip: clamp(
          (wheelSpeedMps - speedMps) / Math.max(speedMps, SLIP_MIN_SPEED_MPS),
          -1,
          5,
        ),
      };
    }),
    suspension: corner((w): SuspensionState => ({
      travelM: readOptional(`vehicle_hub_position_${w}`),
      velocityMps: readOptional(`vehicle_hub_velocity_${w}`),
    })),
  };
}

/** Shift lights (v2+) and the experimental channels, when present. */
function optionalExtras(
  readOptional: ReadOptional,
): Pick<
  TelemetryFrame,
  'shiftLights' | 'absActive' | 'splitTimeS' | 'stageProgress' | 'tires'
> {
  const extras: ReturnType<typeof optionalExtras> = {};
  if (readOptional('shiftlights_rpm_valid')) {
    extras.shiftLights = {
      fraction: clamp(readOptional('shiftlights_fraction') ?? 0, 0, 1),
      rpmStart: readOptional('shiftlights_rpm_start'),
      rpmEnd: readOptional('shiftlights_rpm_end'),
    };
  }
  const abs = readOptional('vehicle_cluster_abs');
  if (abs !== undefined) extras.absActive = abs !== 0;
  const split = readOptional('stage_previous_split_time');
  if (split !== undefined && split > 0) extras.splitTimeS = split;
  const progress = readOptional('stage_progress');
  // "Unspecified before the start line and after the finish line."
  if (progress !== undefined && progress >= 0 && progress <= 1) {
    extras.stageProgress = progress;
  }
  if (readOptional('vehicle_tyre_state_fl') !== undefined) {
    extras.tires = {
      fl: { stateId: readOptional('vehicle_tyre_state_fl') },
      fr: { stateId: readOptional('vehicle_tyre_state_fr') },
      rl: { stateId: readOptional('vehicle_tyre_state_bl') },
      rr: { stateId: readOptional('vehicle_tyre_state_br') },
    };
  }
  return extras;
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
