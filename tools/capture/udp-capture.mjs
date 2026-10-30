#!/usr/bin/env node
// Records raw UDP payloads to .bin files for parser fixtures.
// Usage: node tools/capture/udp-capture.mjs --port 5602 --out <dir> [--prefix name] [--count 5] [--every 1]
//        [--always-keep 27,28]  keep every packet of these sizes, e.g. WRC session start/end
import { createSocket } from 'node:dgram';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    port: { type: 'string' },
    out: { type: 'string' },
    prefix: { type: 'string', default: 'capture' },
    count: { type: 'string', default: '5' },
    every: { type: 'string', default: '1' },
    'always-keep': { type: 'string', default: '' },
  },
});

if (!values.port || !values.out) {
  console.error(
    'Usage: udp-capture.mjs --port <port> --out <dir> [--prefix name] [--count n] [--every n]',
  );
  process.exit(1);
}

const count = Number(values.count);
const every = Number(values.every);
const alwaysKeep = new Set(
  values['always-keep'].split(',').filter(Boolean).map(Number),
);
mkdirSync(values.out, { recursive: true });

let seen = 0;
let saved = 0;
const socket = createSocket('udp4');

socket.on('message', (msg, rinfo) => {
  const keep = alwaysKeep.has(msg.length) || seen % every === 0;
  seen++;
  if (!keep) return;
  const file = join(
    values.out,
    `${values.prefix}-${String(++saved).padStart(3, '0')}.bin`,
  );
  writeFileSync(file, msg);
  console.log(`${file} (${msg.length} bytes from ${rinfo.address})`);
  if (saved >= count) socket.close();
});

socket.bind(Number(values.port), () => {
  console.log(
    `Listening on UDP ${values.port}, saving ${count} packet(s) to ${values.out}`,
  );
});
