# Contributing

Thanks for helping! Issues and pull requests are welcome in English or Spanish (_también en español_).

## Ways to help

- **Packet captures.** The most valuable contribution. Parsers are validated against real packets, and every game version, car or track can reveal something new. See below.
- **Bug reports.** Include the game, platform and game version, what you saw and what you expected, and `/health` output if packets are dropped.
- **New games or data.** Open an issue first with links to the game's official telemetry documentation.
- **Code and docs.** Pick an issue, or propose a change in one before starting something large.

## Before starting a `good first issue` or `help wanted` issue

For these, write a short spec as a comment on the issue before opening a pull
request with code, and wait for a maintainer to approve it. Keep it short:

- Inputs/outputs, or the exact API/function contract affected.
- At least two edge cases you considered.
- What's explicitly out of scope for this issue.

This is only required for issues opened for outside contributors — it exists so
you don't spend time on an approach that gets rejected after the fact. Issues
without those labels don't need this step; their one-line acceptance criteria is
enough.

## Development setup

Requirements: Node 24, Docker.

```sh
npm install
docker compose -f docker-compose.dev.yml up -d
DATABASE_URL=postgres://simracing:simracing@localhost:55432/simracing npx nx serve ingest
npx nx start simulator          # fake telemetry, no game needed
npx nx serve dashboard          # http://localhost:4200
```

See the [README](README.md) for database tests and configuration.

## Before opening a pull request

```sh
npx nx run-many -t build,typecheck,test,lint
node tools/check-private-data.mjs
```

- Run commands through `npx nx`.
- Keep `packages/telemetry-core` free of Node and Angular imports (lint enforces it).
- Use the system units in `TelemetryFrame` (m/s, radians, °C, kPa, seconds) and convert in the parser.
- **Don't guess packet layouts.** Transcribe them from the game's official documentation, cite the source in the code, and pin them with tests. Validate with real captures before calling a parser done.
- Add tests for every change: parsers with synthetic packets and, when possible, real captures; ingest and dashboard with unit or integration tests.
- Never commit your own IPs, host names, emails or `.env`. Use placeholders such as `192.168.1.50`, `100.x.y.z` and `<host>.<tailnet>.ts.net`; the check above fails otherwise.

## Contributing packet captures

1. Run the stack with `RECORD_DIR=/captures` in `.env` (see [docs/deploy.md](docs/deploy.md)), or use `tools/capture/udp-capture.mjs`.
2. Drive normally, including the situation you want to show (reverse, a pause, a finished stage…).
3. Pick a few representative files from `captures/<game>/` and copy them to `packages/parsers/fixtures/<game>/` with descriptive names, for example `fh6-reverse.bin`.
4. Run `npx nx test parsers`, then open a pull request saying which game, version and platform they come from.

Captures contain only telemetry values (speeds, positions, inputs), not personal data.

## Code of Conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). By taking part, you agree to it.
