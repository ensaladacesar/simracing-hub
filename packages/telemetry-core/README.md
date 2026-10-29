# telemetry-core

Normalized telemetry model shared by `ingest` and `dashboard`: `TelemetryFrame`, `GameId`, session and lap events, and unit conversions.

The system uses fixed units: m/s, radians, °C, kPa and seconds. Each parser converts from the game's units to these.

This library must not depend on Node or Angular. The `lib` and `types` settings in `tsconfig.lib.json` and a lint rule enforce it.

Run `npx nx test telemetry-core` for the unit tests.
