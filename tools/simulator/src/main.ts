import { createSocket } from 'node:dgram';
import { parseArgs } from 'node:util';
import { CarSim, DEFAULT_CAR, type CarState } from './lib/car-sim';
import { encodeF1Packets } from './lib/f1-encoder';
import { parseFault } from './lib/faults';
import { encodeForza } from './lib/forza-encoder';
import { buildTrack } from './lib/track';
import {
  encodeWrcEnd,
  encodeWrcStart,
  encodeWrcUpdate,
  type WrcStage,
} from './lib/wrc-encoder';

type Game = 'forza-motorsport' | 'forza-horizon' | 'ea-wrc' | 'f1';

const DEFAULT_PORTS: Record<Game, number> = {
  'forza-motorsport': 5601,
  'forza-horizon': 5602,
  'ea-wrc': 20778,
  f1: 20777,
};

const USAGE = `Sends simulated telemetry over UDP, as a game would.

Usage: npx nx start simulator -- [options]

  --game <id>       forza-horizon (default), forza-motorsport, ea-wrc or f1
                    (WRC: each lap is a stage, with session start/end packets;
                    F1: UDP format 2025)
  --host <host>     target host (default 127.0.0.1)
  --port <port>     target UDP port (default 5602 FH, 5601 FM, 20778 WRC,
                    20777 F1)
  --rate <hz>       packets per second (default 60)
  --duration <s>    stop after this many seconds (default: run until Ctrl+C)
  --fault <spec>    inject a known driving mistake, for ground-truth testing;
                    repeatable. <spec> is "<kind>:corner=<n>:meters=<m>":
                      late-brake:corner=3:meters=15  (brakes m late for corner n)
                      timid-exit:corner=1:meters=20  (half throttle for m after
                                                      corner n's exit)
                    corners are 1-based, in the order they appear on the lap.
  --help`;

const { values } = parseArgs({
  options: {
    game: { type: 'string', default: 'forza-horizon' },
    host: { type: 'string', default: '127.0.0.1' },
    port: { type: 'string' },
    rate: { type: 'string', default: '60' },
    duration: { type: 'string' },
    fault: { type: 'string', multiple: true, default: [] },
    help: { type: 'boolean', default: false },
  },
});

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const game = values.game as Game;
if (!(game in DEFAULT_PORTS)) {
  console.error(`Unknown --game "${values.game}"\n\n${USAGE}`);
  process.exit(1);
}
const port = values.port ? Number(values.port) : DEFAULT_PORTS[game];
const rate = Number(values.rate);
const durationS = values.duration ? Number(values.duration) : Infinity;
if (!Number.isInteger(port) || !(rate > 0) || !(durationS > 0)) {
  console.error(`Invalid --port, --rate or --duration\n\n${USAGE}`);
  process.exit(1);
}

let faults;
try {
  faults = values.fault.map(parseFault);
} catch (err) {
  console.error(`${(err as Error).message}\n\n${USAGE}`);
  process.exit(1);
}

const track = buildTrack();
const sim = new CarSim(track, DEFAULT_CAR, undefined, faults);
const socket = createSocket('udp4');
const dt = 1 / rate;
const startedAt = performance.now();
let ticks = 0;
let lastLog = 0;
let inFlight = 0;
let stopping = false;

const closeWhenIdle = () => {
  if (stopping && inFlight === 0) socket.close();
};

console.log(
  `Sending ${game} telemetry to ${values.host}:${port} at ${rate} Hz (Ctrl+C to stop)`,
);

let wrcUid = 0;
let wrcLap = 0;
const wrcStage = (lap: number): WrcStage => ({
  vehicleId: 1,
  routeId: lap,
  lengthM: track.length,
});

/** Packets for one simulation step; WRC adds stage start/end around each lap. */
const f1SessionUid = Date.now();
let f1LastSlow = -Infinity;

function packetsFor(state: CarState): Uint8Array[] {
  if (game === 'f1') {
    // Session and damage change slowly; the game sends them less often too.
    const slow = state.timeS - f1LastSlow >= 1;
    if (slow) f1LastSlow = state.timeS;
    return encodeF1Packets(
      state,
      DEFAULT_CAR,
      track.length,
      f1SessionUid,
      slow,
    );
  }
  if (game !== 'ea-wrc') return [encodeForza(game, state, DEFAULT_CAR)];
  const packets: Uint8Array[] = [];
  if (state.lapNumber !== wrcLap) {
    if (wrcLap > 0 && state.lastLapS !== undefined) {
      packets.push(
        encodeWrcEnd(++wrcUid, wrcStage(wrcLap), state.lastLapS, track.length),
      );
    }
    wrcLap = state.lapNumber;
    packets.push(encodeWrcStart(++wrcUid, wrcStage(wrcLap)));
  }
  packets.push(encodeWrcUpdate(++wrcUid, wrcStage(wrcLap), state, DEFAULT_CAR));
  return packets;
}

function tick() {
  const state = sim.step(dt);
  for (const packet of packetsFor(state)) {
    inFlight++;
    socket.send(packet, port, values.host, () => {
      inFlight--;
      closeWhenIdle();
    });
  }
  ticks++;

  if (state.timeS - lastLog >= 1) {
    lastLog = state.timeS;
    console.log(
      `lap ${state.lapNumber} ${state.currentLapS.toFixed(1)}s | ` +
        `${(state.speedMps * 3.6).toFixed(0)} km/h gear ${state.gear} ` +
        `${state.rpm.toFixed(0)} rpm | thr ${state.throttle.toFixed(2)} brk ${state.brake.toFixed(2)}` +
        (state.lastLapS ? ` | last ${state.lastLapS.toFixed(2)}s` : ''),
    );
  }

  if (state.timeS >= durationS) return stop();
  // Schedule against the start time so the rate doesn't drift.
  const next = startedAt + ticks * dt * 1000;
  timer = setTimeout(tick, Math.max(0, next - performance.now()));
}

let timer = setTimeout(tick, 0);

function stop() {
  clearTimeout(timer);
  // Close only after queued sends go out, so the last packet isn't lost.
  stopping = true;
  closeWhenIdle();
  console.log(`Sent ${ticks} steps`);
}

process.once('SIGINT', stop);
