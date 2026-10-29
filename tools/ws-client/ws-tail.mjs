#!/usr/bin/env node
// Prints messages from the ingest WebSocket, one line per frame.
// Usage: node tools/ws-client/ws-tail.mjs [ws://localhost:3000/ws] [--count n]
import { parseArgs } from 'node:util';
import WebSocket from 'ws';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { count: { type: 'string' } },
});
const url = positionals[0] ?? 'ws://localhost:3000/ws';
const limit = values.count ? Number(values.count) : Infinity;

let frames = 0;
let windowStart = Date.now();
let windowFrames = 0;
const ws = new WebSocket(url);

ws.on('open', () => console.log(`Connected to ${url}`));
ws.on('close', () => console.log('Disconnected'));
ws.on('error', (err) => console.error(err.message));
ws.on('message', (data) => {
  const msg = JSON.parse(String(data));
  if (msg.type !== 'frame') {
    console.log(JSON.stringify(msg));
    return;
  }
  const f = msg.frame;
  windowFrames++;
  const now = Date.now();
  const hz = (windowFrames * 1000) / Math.max(1, now - windowStart);
  if (now - windowStart > 2000) {
    windowStart = now;
    windowFrames = 0;
  }
  console.log(
    `${f.game} race=${f.isRaceOn} rpm=${Math.round(f.rpm ?? 0)} gear=${f.gear} ` +
      `speed=${((f.speedMps ?? 0) * 3.6).toFixed(1)}km/h thr=${(f.throttle ?? 0).toFixed(2)} ` +
      `brk=${(f.brake ?? 0).toFixed(2)} lap=${f.lapNumber} ~${hz.toFixed(0)}Hz`,
  );
  if (++frames >= limit) ws.close();
});
