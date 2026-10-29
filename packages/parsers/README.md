# parsers

One parser per game, all producing `TelemetryFrame` from `@simracing/telemetry-core`. Parsers never throw on bad input; they return `{ ok: false, reason, detail }`.

Packet layouts are declared as ordered field lists transcribed from each game's official docs (`defineLayout`), so offsets are derived, not hand-written. `encodePacket` builds synthetic packets from the same layouts for tests and the simulator.

| Game              | Layout | Size      | Source                                                       |
| ----------------- | ------ | --------- | ------------------------------------------------------------ |
| Forza Motorsport  | Dash   | 331 bytes | support.forza.net, "Forza Motorsport Data Out Documentation" |
| Forza Horizon 5/6 | fixed  | 324 bytes | support.forza.net, "Forza Horizon 6 Data Out Documentation"  |

Real captures go in `fixtures/` (see `fixtures/README.md`).

Run `npx nx test parsers` for the unit tests.
