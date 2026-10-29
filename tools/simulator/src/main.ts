import { createSocket } from 'node:dgram';
import { parseArgs } from 'node:util';
import { CarSim, DEFAULT_CAR } from './lib/car-sim';
import { encodeForza, type ForzaGame } from './lib/forza-encoder';
import { buildTrack } from './lib/track';

const DEFAULT_PORTS: Record<ForzaGame, number> = {
  'forza-motorsport': 5601,
  'forza-horizon': 5602,
};

const USAGE = `Sends simulated telemetry over UDP, as a game would.

Usage: npx nx start simulator -- [options]

  --game <id>       forza-horizon (default) or forza-motorsport
  --host <host>     target host (default 127.0.0.1)
  --port <port>     target UDP port (default 5602 for FH, 5601 for FM)
  --rate <hz>       packets per second (default 60)
  --duration <s>    stop after this many seconds (default: run until Ctrl+C)
  --help`;

const { values } = parseArgs({
  options: {
    game: { type: 'string', default: 'forza-horizon' },
    host: { type: 'string', default: '127.0.0.1' },
    port: { type: 'string' },
    rate: { type: 'string', default: '60' },
    duration: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const game = values.game as ForzaGame;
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

const sim = new CarSim(buildTrack());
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

function tick() {
  const state = sim.step(dt);
  inFlight++;
  socket.send(encodeForza(game, state, DEFAULT_CAR), port, values.host, () => {
    inFlight--;
    closeWhenIdle();
  });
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
  console.log(`Sent ${ticks} packets`);
}

process.once('SIGINT', stop);
