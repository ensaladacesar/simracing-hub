# simulator

Sends simulated telemetry over UDP, the same way a game does, so the dashboard can be developed and demonstrated without opening any game.

A simple car laps a closed 2.5 km circuit with four corners. Each lap takes about 57 s and speed ranges between 85 and 235 km/h. The car follows the track's speed limit with bounded acceleration and braking, which produces believable throttle and brake, gear changes, rpm, g-forces, tire temperatures, lap times and fuel use. Pace varies slightly from lap to lap (deterministically), so lap comparisons have something to show.

```sh
# Forza Horizon packets to localhost:5602 at 60 Hz until Ctrl+C
npx nx start simulator

# EA WRC packets (each lap is a stage, with session start/end) to port 20778
npx nx start simulator -- --game ea-wrc

# F1 25 packets (UDP format 2025) to port 20777
npx nx start simulator -- --game f1

# Forza Motorsport "Dash" packets to the Optiplex, for 2 minutes
npx nx start simulator -- --game forza-motorsport --host 192.168.1.50 --duration 120

npx nx start simulator -- --help
```

To watch what `ingest` forwards to the dashboard:

```sh
node tools/ws-client/ws-tail.mjs ws://localhost:3000/ws
```
