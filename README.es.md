# simracing-hub

[English](README.md) · **Español**

Dashboard de telemetría en tiempo real para juegos de conducción, autoalojado con Docker. Tus juegos envían telemetría UDP a un servidor pequeño en casa; ves velocidad, rpm, marchas, pedales, fuerzas G y datos de cada rueda en vivo desde el celular, una tablet o un segundo monitor, y cada sesión queda guardada para analizarla después.

![Dashboard en vivo en una tablet, con datos de EA SPORTS WRC](docs/images/dashboard-tablet.png)

## Juegos soportados

| Juego               | Plataforma    | Estado                                                                                                          |
| ------------------- | ------------- | --------------------------------------------------------------------------------------------------------------- |
| Forza Horizon 5 / 6 | PC, Xbox      | ✅ Validado con datos reales (FH6)                                                                              |
| Forza Motorsport    | PC, Xbox      | 🟡 Implementado (formato `Dash`); falta validarlo con datos reales                                              |
| EA SPORTS WRC       | PC            | ✅ Validado con datos reales (estructura de paquete propia, [guía](docs/wrc-setup.md))                          |
| F1 25               | PC, PS5, Xbox | 🟡 Implementado (formato UDP 2025, [guía](docs/f1-setup.md)); falta validarlo con datos reales                  |
| Assetto Corsa Rally | PC            | 🔬 Solo investigación: no tiene UDP, necesita un agente de memoria compartida ([informe](docs/acr-research.md)) |

Los parsers se construyen a partir de la documentación oficial de telemetría de cada juego y se fijan con tests que usan capturas reales de paquetes. Las capturas de otros autos, pistas y versiones del juego son muy bienvenidas (ver [CONTRIBUTING.md](CONTRIBUTING.md)).

## Funciones

- **Dashboard en vivo** a 60 Hz: velocímetro y tacómetro de aguja, luces de cambio (con el punto de cambio del propio juego cuando existe), pedales, círculo de fuerzas G y un panel por rueda (temperatura, presión y desgaste del neumático, temperatura de frenos, suspensión, patinaje y bloqueo). Muestra solo lo que cada juego entrega.
- **Sesiones y vueltas** guardadas en PostgreSQL + TimescaleDB, con API REST. Las etapas de rally se guardan como una vuelta, y las pausas no parten la etapa.
- **Cuentas** con email y contraseña (Argon2id, cookies de sesión httpOnly). La primera cuenta es la de administrador.
- **Funciona en celulares y tablets**, y mantiene la pantalla encendida por HTTPS.
- **Simulador** que envía telemetría realista de cada juego soportado, para desarrollar o hacer demos sin el juego.
- **Grabación de paquetes crudos** para convertir sesiones reales en fixtures de tests.

## Arranque rápido (Docker)

En cualquier máquina Linux siempre encendida en casa (mini PC, NAS con Docker, portátil viejo):

```sh
git clone https://github.com/ensaladacesar/simracing-hub.git
cd simracing-hub
cp .env.example .env
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
mkdir -p captures
docker compose up -d --build
```

Abre `http://<IP-del-servidor>:8080`, crea la cuenta de administrador y apunta la telemetría de cada juego a `<IP-del-servidor>` con su puerto:

| Juego            | Puerto UDP |
| ---------------- | ---------- |
| Forza Motorsport | `5601`     |
| Forza Horizon    | `5602`     |
| EA SPORTS WRC    | `20778`    |
| F1 25            | `20777`    |

Guía completa (firewall, Tailscale, respaldos, actualizaciones): [docs/deploy.md](docs/deploy.md).

**Mantenlo en tu LAN o detrás de una VPN como Tailscale.** No redirijas estos puertos en el router: los puertos UDP de telemetría no tienen autenticación.

## Arquitectura

```
Juego (PC/consola) --UDP--> ingest --+--> TimescaleDB (histórico)
                                     +--> WebSocket --> dashboard (Angular)
                                     +--> API REST (sesiones, vueltas, muestras)
```

Monorepo Nx, todo en TypeScript:

| Proyecto         | Ruta                      | Rol                                                                                               |
| ---------------- | ------------------------- | ------------------------------------------------------------------------------------------------- |
| `dashboard`      | `apps/dashboard`          | Frontend Angular (signals, componentes standalone, diales con ECharts)                            |
| `ingest`         | `apps/ingest`             | Servicio Node: UDP → parsers → sesiones → WebSocket, REST y base de datos (Fastify, ws, pg)       |
| `telemetry-core` | `packages/telemetry-core` | Modelo de telemetría normalizado, unidades y tipos de la API; sin dependencias de Node ni Angular |
| `parsers`        | `packages/parsers`        | Un parser por juego, declarado a partir de los formatos oficiales                                 |
| `simulator`      | `tools/simulator`         | Envía telemetría simulada por UDP                                                                 |

## Desarrollo

```sh
npm install                      # .npmrc ya activa legacy-peer-deps

# Base de datos (TimescaleDB en localhost:55432)
docker compose -f docker-compose.dev.yml up -d

# Servicio de ingesta, con persistencia
DATABASE_URL=postgres://simracing:simracing@localhost:55432/simracing npx nx serve ingest

# Telemetría simulada (Forza Horizon en 5602; --game ea-wrc, forza-motorsport o f1)
npx nx start simulator

# Dashboard en http://localhost:4200 (proxy de /ws, /api y /health hacia ingest)
npx nx serve dashboard
```

Sin `DATABASE_URL`, `ingest` funciona sin persistencia ni login, lo que sirve para trabajar en el dashboard.

Antes de cada commit:

```sh
npx nx run-many -t build,typecheck,test,lint
```

Los tests de base de datos solo corren si existe `TEST_DATABASE_URL`. Esa base se borra, así que su nombre debe terminar en `_test`:

```sh
docker exec simracing-dev-timescaledb-1 psql -U simracing -d postgres -c 'CREATE DATABASE simracing_test'
TEST_DATABASE_URL=postgres://simracing:simracing@localhost:55432/simracing_test npx nx test ingest
```

## Configuración de `ingest`

| Variable                    | Por defecto | Descripción                                                                    |
| --------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `PORT`                      | `3000`      | HTTP, WebSocket (`/ws`), REST (`/api`) y `/health`                             |
| `HOST`                      | `0.0.0.0`   | Interfaz para HTTP y UDP                                                       |
| `FORZA_MOTORSPORT_UDP_PORT` | `5601`      | Puerto UDP; `off` lo desactiva                                                 |
| `FORZA_HORIZON_UDP_PORT`    | `5602`      | Puerto UDP; `off` lo desactiva                                                 |
| `EA_WRC_UDP_PORT`           | `20778`     | Puerto UDP de EA SPORTS WRC                                                    |
| `F1_UDP_PORT`               | `20777`     | Puerto UDP de F1 25                                                            |
| `WS_MAX_HZ`                 | `60`        | Frames por segundo enviados a cada cliente, por juego                          |
| `DATABASE_URL`              | sin valor   | PostgreSQL con TimescaleDB; sin ella no se guarda nada y no hay login          |
| `SAMPLE_HZ`                 | `20`        | Muestras guardadas por segundo y por sesión                                    |
| `SESSION_TIMEOUT_S`         | `30`        | Segundos sin datos para cerrar una sesión                                      |
| `RECORD_DIR`                | sin valor   | Guarda paquetes crudos en `<dir>/<juego>/` para fixtures                       |
| `RECORD_EVERY`              | `30`        | Guarda 1 de cada N paquetes con frame (después de los primeros de cada tamaño) |
| `RECORD_MAX_PER_GAME`       | `3000`      | Deja de grabar un juego al llegar a esta cantidad de archivos                  |

## API REST

Todas las rutas, salvo `/health` y las de login, necesitan la cookie de sesión.

- `GET /api/auth/state`, `POST /api/auth/setup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/password`
- `GET /api/sessions?limit=50&before=<fecha ISO>`: sesiones, la más reciente primero
- `GET /api/sessions/:id`: sesión con sus vueltas
- `GET /api/sessions/:id/laps/:lap/samples`: muestras de una vuelta (tiempo y distancia dentro de la vuelta, velocidad, rpm, marcha, pedales, fuerzas G, posición)

Una sesión termina con uno de estos motivos: `race-off`, `timeout`, `car-changed`, `track-changed`, `restarted`, `session-changed` o `shutdown`. Si `ingest` se cae, al reiniciar marca como `interrupted` las sesiones que quedaron abiertas.

¿Olvidaste la contraseña del administrador? `docker compose exec ingest node main.js user:reset-password tu@email.com`.

## Próximos pasos

Ver [docs/PLAN.md](docs/PLAN.md) y [docs/plan-users.md](docs/plan-users.md): configuración por usuario, compartir sesiones y telemetría en vivo entre usuarios, catálogos de pistas y autos, comparación de vueltas y mapas de pista. [docs/README.md](docs/README.md) indexa todos los documentos del proyecto, incluidas las guías enlazadas arriba.

## Contribuir

Los issues y pull requests son bienvenidos, y las capturas de paquetes de tus juegos son especialmente útiles. Lee [CONTRIBUTING.md](CONTRIBUTING.md) y el [Código de conducta](CODE_OF_CONDUCT.md). Para reportar un problema de seguridad, ver [SECURITY.md](SECURITY.md).

## Aviso

simracing-hub es un proyecto independiente. No está afiliado, respaldado ni patrocinado por Microsoft, Turn 10 Studios, Playground Games, Electronic Arts, Codemasters, Formula One Group, Kunos Simulazioni, Supernova Games Studios ni 505 Games. Forza, EA SPORTS WRC, F1, Assetto Corsa y los nombres relacionados son marcas de sus respectivos dueños, y se mencionan aquí solo para describir la compatibilidad.

## Licencia

[MIT](LICENSE)
