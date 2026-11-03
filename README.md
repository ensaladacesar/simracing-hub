# simracing-hub

Dashboard de telemetría en tiempo real para juegos de conducción (Forza, EA Sports WRC, F1, Assetto Corsa Rally), pensado para desplegarse con Docker en un servidor local.

Monorepo Nx con Angular y Node/TypeScript.

## Estructura

- `apps/dashboard`: frontend Angular (tablero en vivo)
- `apps/ingest`: servicio Node que recibe UDP, guarda sesiones en TimescaleDB y emite por WebSocket y REST
- `packages/telemetry-core`: modelo de telemetría compartido
- `packages/parsers`: parsers por juego
- `tools/simulator`: envía telemetría simulada por UDP, sin abrir ningún juego
- `tools/capture`, `tools/ws-client`: grabar paquetes reales y ver lo que emite `ingest`

## Despliegue

En el Optiplex, con Docker Compose:

```bash
cp .env.example .env   # y define POSTGRES_PASSWORD
docker compose up -d --build
```

Dashboard en `http://<servidor>:8080`. Puertos, firewall, IP de cada juego, respaldos y actualizaciones: [`docs/deploy.md`](docs/deploy.md).

## Desarrollo

```bash
npm install                      # .npmrc ya activa legacy-peer-deps

# Base de datos (TimescaleDB en localhost:55432)
docker compose -f docker-compose.dev.yml up -d

# Servicio de ingesta, con persistencia
DATABASE_URL=postgres://simracing:simracing@localhost:55432/simracing npx nx serve ingest

# Telemetría simulada hacia ingest (Forza Horizon, puerto 5602; --game ea-wrc o f1)
npx nx start simulator

# Dashboard en http://localhost:4200 (proxy de /ws, /api y /health hacia ingest)
npx nx serve dashboard
```

Comprobaciones antes de cada commit:

```bash
npx nx run-many -t build,typecheck,test,lint
```

Los tests de TimescaleDB se ejecutan solo si existe `TEST_DATABASE_URL`; esa base se borra, así que su nombre debe terminar en `_test`:

```bash
docker exec simracing-dev-timescaledb-1 psql -U simracing -d postgres -c 'CREATE DATABASE simracing_test'
TEST_DATABASE_URL=postgres://simracing:simracing@localhost:55432/simracing_test npx nx test ingest
```

## Configuración de `ingest`

| Variable                    | Por defecto | Descripción                                                                  |
| --------------------------- | ----------- | ---------------------------------------------------------------------------- |
| `PORT`                      | `3000`      | HTTP, WebSocket (`/ws`), REST (`/api`) y `/health`                           |
| `HOST`                      | `0.0.0.0`   | Interfaz para HTTP y UDP                                                     |
| `FORZA_MOTORSPORT_UDP_PORT` | `5601`      | Puerto UDP; `off` lo desactiva                                               |
| `FORZA_HORIZON_UDP_PORT`    | `5602`      | Puerto UDP; `off` lo desactiva                                               |
| `EA_WRC_UDP_PORT`           | `20778`     | Puerto UDP de EA WRC ([guía](docs/wrc-setup.md))                             |
| `F1_UDP_PORT`               | `20777`     | Puerto UDP de F1 25 ([guía](docs/f1-setup.md))                               |
| `WS_MAX_HZ`                 | `60`        | Frames por segundo enviados a cada cliente, por juego                        |
| `DATABASE_URL`              | sin valor   | PostgreSQL con TimescaleDB; sin ella no se guarda nada y `/api` responde 503 |
| `SAMPLE_HZ`                 | `20`        | Muestras guardadas por segundo y por sesión                                  |
| `SESSION_TIMEOUT_S`         | `30`        | Segundos sin datos para cerrar una sesión                                    |

## API REST

- `GET /api/sessions?limit=50&before=<fecha ISO>`: sesiones, la más reciente primero
- `GET /api/sessions/:id`: sesión con sus vueltas
- `GET /api/sessions/:id/laps/:lap/samples`: muestras de una vuelta (tiempo y distancia dentro de la vuelta, velocidad, rpm, marcha, pedales, fuerzas G, posición)

Una sesión termina con uno de estos motivos: `race-off`, `timeout`, `car-changed`, `track-changed`, `restarted`, `session-changed` o `shutdown`. Si `ingest` se cae, al reiniciar marca como `interrupted` las sesiones que quedaron abiertas.

El plan de implementación está en [`docs/PLAN.md`](docs/PLAN.md).
