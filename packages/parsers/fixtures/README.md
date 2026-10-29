# Fixtures

Raw UDP payloads captured from real games, one datagram per `.bin` file, grouped by parser (`forza/`, `wrc/`, `f1/`). The parser specs load every `.bin` in their folder and check that it parses to a sane frame.

Name files `<game>-<context>-<nnn>.bin`, for example `fh5-driving-003.bin` or `fm-dash-pitlane-001.bin`. Payloads contain no personal data, but don't capture anything other than the game's telemetry port.

## Capturing

Point the game's Data Out at this machine and run:

```sh
node tools/capture/udp-capture.mjs --port 5602 --out packages/parsers/fixtures/forza --prefix fh5-driving --count 5 --every 60
```

`--every 60` keeps one packet out of every 60 (one per second at 60 Hz), so the captures cover different moments.

## Pending checks for Forza

These things aren't in the official docs. Confirm each one with a capture and update the parser:

- Encoding of `Gear` for reverse and neutral (the parser passes it through raw for now).
- Unit of `TireTemp*` (the parser assumes °F).
- Range of `TireWear*` in Forza Motorsport (assumed 0 = new, 1 = worn).
- That FH5 uses the same 324-byte layout as FH6 (`CarGroup`, `SmashableVelDiff` and `SmashableMass` after `NumCylinders`).
