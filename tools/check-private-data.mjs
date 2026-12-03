#!/usr/bin/env node
// Fails if tracked text files contain details of someone's private setup:
// Tailscale (CGNAT) addresses, real *.ts.net host names or personal email
// addresses. Docs use placeholders instead: 100.x.y.z, <host>.<tailnet>.ts.net.
// Usage: node tools/check-private-data.mjs   (run in CI)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const CHECKS = [
  {
    name: 'Tailscale / CGNAT address (use 100.x.y.z)',
    re: /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g,
  },
  {
    name: 'Tailscale host name (use <host>.<tailnet>.ts.net)',
    re: /[A-Za-z0-9-]+\.ts\.net\b/g,
  },
  {
    name: 'personal email address',
    re: /[\w.+-]+@(?:gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|proton|protonmail)\.[a-z.]+/gi,
  },
];

const SKIP = [
  /^package-lock\.json$/,
  /\.(png|jpe?g|bin|ico|woff2?)$/i,
  /^tools\/check-private-data\.mjs$/,
];

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((f) => f && !SKIP.some((re) => re.test(f)));

let found = 0;
for (const file of files) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue; // deleted in the working tree
  }
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const { name, re } of CHECKS) {
      for (const match of line.matchAll(re)) {
        found++;
        console.error(`${file}:${i + 1}: ${name}: ${match[0]}`);
      }
    }
  });
}

if (found) {
  console.error(
    `\n${found} private detail(s) found. Replace them with placeholders.`,
  );
  process.exit(1);
}
console.log(`No private details in ${files.length} tracked files.`);
