import {
  fahrenheitToCelsius,
  normalizeSigned,
  normalizeUnsigned,
  type GameId,
  type PerCorner,
  type TelemetryFrame,
  type TireState,
} from '@simracing/telemetry-core';
import { createReader } from '../binary';
import type { ParseContext, ParseResult } from '../types';
import {
  FORZA_HORIZON,
  FORZA_HORIZON_SIZE,
  FORZA_MOTORSPORT_DASH,
  FORZA_MOTORSPORT_DASH_SIZE,
  FORZA_SLED_SIZE,
} from './layouts';

type MotorsportField = keyof typeof FORZA_MOTORSPORT_DASH.fields;
type HorizonField = keyof typeof FORZA_HORIZON.fields;
type CommonField = MotorsportField & HorizonField;
type Read<N extends string> = (name: N) => number;

const CORNER_SUFFIX = {
  fl: 'FrontLeft',
  fr: 'FrontRight',
  rl: 'RearLeft',
  rr: 'RearRight',
} as const;

/**
 * Parses a Forza "Data Out" packet, choosing the layout by packet length:
 * 331 = Forza Motorsport "Dash", 324 = Forza Horizon (5/6).
 * Never throws; unknown lengths and the "Sled" format are rejected.
 */
export function parseForza(data: Uint8Array, ctx: ParseContext): ParseResult {
  switch (data.byteLength) {
    case FORZA_MOTORSPORT_DASH_SIZE: {
      const read = createReader(FORZA_MOTORSPORT_DASH, data);
      const frame = commonFrame('forza-motorsport', read, ctx);
      frame.trackId = String(read('TrackOrdinal'));
      for (const [corner, suffix] of entries(CORNER_SUFFIX)) {
        // Wear range is not documented; assumed 0 = new .. 1 = worn.
        frame.tires[corner].wearNorm = read(`TireWear${suffix}`);
      }
      return { ok: true, frame };
    }
    case FORZA_HORIZON_SIZE:
      return {
        ok: true,
        frame: commonFrame(
          'forza-horizon',
          createReader(FORZA_HORIZON, data),
          ctx,
        ),
      };
    case FORZA_SLED_SIZE:
      return {
        ok: false,
        reason: 'unsupported-format',
        detail:
          'Forza "Sled" packet (232 bytes) has no gear, pedals or lap data; set Data Out Packet Format to "Dash"',
      };
    default:
      return {
        ok: false,
        reason: 'unexpected-length',
        detail: `Forza packet of ${data.byteLength} bytes; expected ${FORZA_MOTORSPORT_DASH_SIZE} (Motorsport Dash) or ${FORZA_HORIZON_SIZE} (Horizon)`,
      };
  }
}

function commonFrame(
  game: GameId,
  read: Read<CommonField>,
  { receivedAt }: ParseContext,
): TelemetryFrame & { tires: PerCorner<TireState> } {
  const perCorner = <T>(fn: (suffix: string) => T): PerCorner<T> => ({
    fl: fn(CORNER_SUFFIX.fl),
    fr: fn(CORNER_SUFFIX.fr),
    rl: fn(CORNER_SUFFIX.rl),
    rr: fn(CORNER_SUFFIX.rr),
  });
  const corner = (prefix: string, suffix: string) =>
    read(`${prefix}${suffix}` as CommonField);

  const racePosition = read('RacePosition');

  return {
    game,
    receivedAt,
    gameTimestampMs: read('TimestampMS'),
    isRaceOn: read('IsRaceOn') !== 0,
    carId: String(read('CarOrdinal')),

    rpm: read('CurrentEngineRpm'),
    rpmMax: read('EngineMaxRpm'),
    rpmIdle: read('EngineIdleRpm'),
    gear: forzaGear(read('Gear')),
    speedMps: read('Speed'),

    throttle: normalizeUnsigned(read('Accel'), 255),
    brake: normalizeUnsigned(read('Brake'), 255),
    clutch: normalizeUnsigned(read('Clutch'), 255),
    handbrake: normalizeUnsigned(read('HandBrake'), 255),
    steer: normalizeSigned(read('Steer'), 127),

    accel: {
      x: read('AccelerationX'),
      y: read('AccelerationY'),
      z: read('AccelerationZ'),
    },
    velocity: {
      x: read('VelocityX'),
      y: read('VelocityY'),
      z: read('VelocityZ'),
    },
    angularVelocity: {
      x: read('AngularVelocityX'),
      y: read('AngularVelocityY'),
      z: read('AngularVelocityZ'),
    },
    yaw: read('Yaw'),
    pitch: read('Pitch'),
    roll: read('Roll'),

    tires: perCorner((s) => ({
      // Not in the docs; °F confirmed with Forza Horizon 6 captures.
      tempC: fahrenheitToCelsius(corner('TireTemp', s)),
      slipRatio: corner('TireSlipRatio', s),
      slipAngle: corner('TireSlipAngle', s),
      onRumble: corner('WheelOnRumbleStrip', s) !== 0,
    })),
    suspension: perCorner((s) => ({
      travelNorm: corner('NormalizedSuspensionTravel', s),
    })),

    position: {
      x: read('PositionX'),
      y: read('PositionY'),
      z: read('PositionZ'),
    },
    distanceM: read('DistanceTraveled'),
    // Forza reports laps completed; the model uses the current lap, 1-based.
    lapNumber: read('LapNumber') + 1,
    racePosition: racePosition > 0 ? racePosition : undefined,

    currentLapS: read('CurrentLap'),
    lastLapS: positiveOrUndefined(read('LastLap')),
    bestLapS: positiveOrUndefined(read('BestLap')),
    currentRaceS: read('CurrentRaceTime'),

    fuelNorm: read('Fuel'),
  };
}

/**
 * Forza's Gear byte is undocumented for reverse and neutral. Confirmed with
 * Forza Horizon 6 captures: 0 = reverse (the car accelerates backwards on
 * throttle) and 11 = neutral (at rest and for an instant during shifts).
 * Assumed the same for Forza Motorsport until a capture confirms it.
 */
export const FORZA_GEAR_REVERSE = 0;
export const FORZA_GEAR_NEUTRAL = 11;

function forzaGear(raw: number): number {
  if (raw === FORZA_GEAR_REVERSE) return -1;
  if (raw === FORZA_GEAR_NEUTRAL) return 0;
  return raw;
}

/** Forza sends 0.0 for lap times that do not apply yet. */
function positiveOrUndefined(value: number): number | undefined {
  return value > 0 ? value : undefined;
}

function entries<K extends string, V>(record: Record<K, V>): [K, V][] {
  return Object.entries(record) as [K, V][];
}
