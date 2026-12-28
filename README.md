# simracing-hub

**English** · [Español](README.es.md)

Real-time telemetry dashboard for racing games, self-hosted with Docker. Your games send UDP telemetry to a small server at home; you watch speed, rpm, gears, pedals, g-forces and wheel data live on a phone, tablet or second monitor, and every session is stored for later analysis.

![Live dashboard on a tablet, with EA SPORTS WRC data](docs/images/dashboard-tablet.png)

## Supported games

| Game                | Platform      | Status                                                                                          |
| ------------------- | ------------- | ----------------------------------------------------------------------------------------------- |
| Forza Horizon 5 / 6 | PC, Xbox      | ✅ Validated with real data (FH6)                                                               |
| Forza Motorsport    | PC, Xbox      | 🟡 Implemented (`Dash` format); real-data validation pending                                    |
| EA SPORTS WRC       | PC            | ✅ Validated with real data (custom packet structure, [setup guide](docs/wrc-setup.md))         |
| F1 25               | PC, PS5, Xbox | 🟡 Implemented (UDP format 2025, [setup guide](docs/f1-setup.md)); real-data validation pending |
| Assetto Corsa Rally | PC            | 🔬 Research only: no UDP, needs a shared-memory agent ([report](docs/acr-research.md))          |

Parsers are built from each game's official telemetry documentation and pinned with tests that use real packet captures. Captures from other cars, tracks and game versions are very welcome (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## Features

- **Live dashboard** at 60 Hz: speedometer and tachometer dials, shift lights (using the game's own shift point when available), pedals, g-force circle and a per-wheel panel (tyre temperature/pressure/wear, brake temperature, suspension, wheelspin and lock-up), showing only what each game provides.
- **Sessions and laps** stored in PostgreSQL + TimescaleDB, with a REST API. Rally stages are stored as one lap; pauses don't split a stage.
- **Accounts** with email and password (Argon2id, httpOnly session cookies). The first account is the admin.
- **Works on phones and tablets**, and keeps the screen awake over HTTPS.
- **Simulator** that sends realistic telemetry for every supported game, to develop or demo without a game.
- **Raw packet recording** to turn real driving into parser test fixtures.

> The dashboard UI is currently in Spanish. Translations are a welcome contribution.

## Quick start (Docker)

On any always-on Linux machine at home (mini PC, NAS with Docker, old laptop):

```sh
git clone https://github.com/ensaladacesar/simracing-hub.git
cd simracing-hub
cp .env.example .env
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
mkdir -p captures
docker compose up -d --build
```

Open `http://<server-ip>:8080`, create the admin account, then point each game's telemetry output to `<server-ip>` and its port:

| Game             | UDP port |
| ---------------- | -------- |
| Forza Motorsport | `5601`   |
| Forza Horizon    | `5602`   |
| EA SPORTS WRC    | `20778`  |
| F1 25            | `20777`  |

Full guide (firewall, Tailscale, backups, updates): [docs/deploy.md](docs/deploy.md) (Spanish).

**Keep it on your LAN or a VPN such as Tailscale.** Don't forward these ports on your router: the UDP telemetry ports have no authentication.

## Architecture

```
Game (PC/console) --UDP--> ingest --+--> TimescaleDB (history)
                                    +--> WebSocket --> dashboard (Angular)
                                    +--> REST API (sessions, laps, samples)
```

Nx monorepo, TypeScript throughout:

| Project          | Path                      | Role                                                                                    |
| ---------------- | ------------------------- | --------------------------------------------------------------------------------------- |
| `dashboard`      | `apps/dashboard`          | Angular frontend (signals, standalone components, ECharts dials)                        |
| `ingest`         | `apps/ingest`             | Node service: UDP → parsers → sessions → WebSocket, REST and database (Fastify, ws, pg) |
| `telemetry-core` | `packages/telemetry-core` | Normalised telemetry model, units and shared API types; no Node or Angular dependencies |
| `parsers`        | `packages/parsers`        | One parser per game, declared from the official packet layouts                          |
| `simulator`      | `tools/simulator`         | Sends simulated telemetry over UDP                                                      |

## Development

```sh
npm install                      # .npmrc enables legacy-peer-deps

# Database (TimescaleDB on localhost:55432)
docker compose -f docker-compose.dev.yml up -d

# Ingest service, with persistence
DATABASE_URL=postgres://simracing:simracing@localhost:55432/simracing npx nx serve ingest

# Simulated telemetry (Forza Horizon on 5602; --game ea-wrc, forza-motorsport or f1)
npx nx start simulator

# Dashboard on http://localhost:4200 (proxies /ws, /api and /health to ingest)
npx nx serve dashboard
```

Without `DATABASE_URL`, ingest runs without persistence or login, which is handy for working on the dashboard.

Before every commit:

```sh
npx nx run-many -t build,typecheck,test,lint
```

Database tests run only when `TEST_DATABASE_URL` is set. That database is wiped, so its name must end in `_test`:

```sh
docker exec simracing-dev-timescaledb-1 psql -U simracing -d postgres -c 'CREATE DATABASE simracing_test'
TEST_DATABASE_URL=postgres://simracing:simracing@localhost:55432/simracing_test npx nx test ingest
```

## `ingest` configuration

| Variable                    | Default   | Description                                                                |
| --------------------------- | --------- | -------------------------------------------------------------------------- |
| `PORT`                      | `3000`    | HTTP, WebSocket (`/ws`), REST (`/api`) and `/health`                       |
| `HOST`                      | `0.0.0.0` | Interface for HTTP and UDP                                                 |
| `FORZA_MOTORSPORT_UDP_PORT` | `5601`    | UDP port; `off` disables it                                                |
| `FORZA_HORIZON_UDP_PORT`    | `5602`    | UDP port; `off` disables it                                                |
| `EA_WRC_UDP_PORT`           | `20778`   | UDP port for EA SPORTS WRC                                                 |
| `F1_UDP_PORT`               | `20777`   | UDP port for F1 25                                                         |
| `WS_MAX_HZ`                 | `60`      | Frames per second sent to each client, per game                            |
| `DATABASE_URL`              | unset     | PostgreSQL with TimescaleDB; without it nothing is stored and login is off |
| `SAMPLE_HZ`                 | `20`      | Samples stored per second, per session                                     |
| `SESSION_TIMEOUT_S`         | `30`      | Seconds without data before a session ends                                 |
| `RECORD_DIR`                | unset     | Save raw packets to `<dir>/<game>/` for parser fixtures                    |
| `RECORD_EVERY`              | `30`      | Keep one frame packet in this many (after the first ones of each size)     |
| `RECORD_MAX_PER_GAME`       | `3000`    | Stop recording a game after this many files                                |

## REST API

All routes except `/health` and the login routes need a session cookie.

- `GET /api/auth/state`, `POST /api/auth/setup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/password`
- `GET /api/sessions?limit=50&before=<ISO date>`: sessions, newest first
- `GET /api/sessions/:id`: a session with its laps
- `GET /api/sessions/:id/laps/:lap/samples`: samples of one lap (time and distance into the lap, speed, rpm, gear, pedals, g-forces, position)

A session ends with one of: `race-off`, `timeout`, `car-changed`, `track-changed`, `restarted`, `session-changed` or `shutdown`. If ingest stops unexpectedly, sessions left open are marked `interrupted` on the next start.

Forgot the admin password? `docker compose exec ingest node main.js user:reset-password you@example.com`.

## Roadmap

See [docs/PLAN.md](docs/PLAN.md) and [docs/plan-users.md](docs/plan-users.md) (Spanish): user settings, sharing sessions and live telemetry between users, track and car catalogues, lap comparison and track maps. [docs/README.md](docs/README.md) indexes every doc in the project, including the setup guides linked above.

## Contributing

Issues and pull requests are welcome. Packet captures from your games are especially useful. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). To report a security issue, see [SECURITY.md](SECURITY.md).

## Disclaimer

simracing-hub is an independent project. It is not affiliated with, endorsed or sponsored by Microsoft, Turn 10 Studios, Playground Games, Electronic Arts, Codemasters, Formula One Group, Kunos Simulazioni, Supernova Games Studios or 505 Games. Forza, EA SPORTS WRC, F1, Assetto Corsa and all related names are trademarks of their respective owners, used here only to describe compatibility.

## License

[MIT](LICENSE)
