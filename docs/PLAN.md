# Plan de implementación — simracing-hub

Dashboard de telemetría en tiempo real para juegos de conducción, desplegado en el Optiplex (Docker).

## Estado actual
Solo el esqueleto del monorepo (Nx 24 + Angular 22). Compila, pasa lint y tests. No hay lógica todavía.

| Proyecto | Ruta | Rol |
|---|---|---|
| `dashboard` | `apps/dashboard` | Angular (standalone, signals, SCSS). Gauges y gráficas en vivo |
| `ingest` | `apps/ingest` | Node/TS. Recibe UDP, normaliza, guarda y emite por WebSocket |
| `telemetry-core` | `packages/telemetry-core` | Modelo normalizado `TelemetryFrame` y tipos compartidos (frontend + backend) |
| `parsers` | `packages/parsers` | Un parser por juego: bytes UDP → `TelemetryFrame` |

Alias de import: `@simracing/telemetry-core`, `@simracing/parsers`.

## Juegos y protocolos (verificado en documentación oficial/comunidad)

| Juego | Plataforma | Cómo se activa | Notas |
|---|---|---|---|
| Forza Motorsport | PC | Ajustes > HUD y juego > Data Out (IP del Optiplex, puerto, formato **Dash**) | Paquete Dash de 331 bytes. Sled (232) no trae marchas ni pedales |
| Forza Horizon 5/6 | PC | Data Out, formato fijo | 324 bytes. FH6 agrega CarGroup, SmashableVelDiff y SmashableMass después de NumCylinders. Evitar puertos 5200–5300 |
| EA Sports WRC | PC y PS5 | `Documents/My Games/WRC/telemetry/config.json` + estructura custom en `udp/*.json` | Paquetes configurables por canales (`readme/channels.json`). Hay que definir nuestra propia estructura. Campos nuevos (p. ej. `stage_progress`) rompieron el envío en v1.8.0, validar con el log del juego |
| F1 (EA) | PC y PS5 | Menú de pausa > Telemetría | Spec UDP pública de Codemasters. Evitar puertos 5200–5300 en Forza |
| Assetto Corsa Rally | PC | **Pendiente de investigar** | No encontré confirmación de UDP en una búsqueda rápida. Verificar antes de prometerlo. Si no hay UDP, evaluar shared memory vía un agente en la PC |
| Gran Turismo 7 | PS5 | UDP automático, cifrado Salsa20 | Solo si se quiere añadir. No incluido en el alcance actual |

Importante: la PS5 no puede ejecutar nada propio. Solo sirven los juegos que emiten UDP a la red local.

## Arquitectura

```
Juego (PC/PS5) --UDP--> ingest (Node) --+--> TimescaleDB (histórico)
                                        +--> WebSocket --> dashboard (Angular)
```

- Un socket UDP por juego (puertos distintos), cada uno con su parser.
- Todos los parsers producen `TelemetryFrame` (modelo común: velocidad, rpm, marcha, pedales, G, temperaturas/presión/desgaste de neumáticos, tiempos de vuelta, posición, `game`, `sessionId`).
- El dashboard se conecta por WebSocket y renderiza el stream a ~30–60 Hz con signals.
- Persistencia: muestreo reducido (p. ej. 10–20 Hz) a TimescaleDB, además de eventos de vuelta/sesión.
- Los puertos UDP deben abrirse en el firewall del Optiplex y la PC debe apuntar a su IP (Tailscale o LAN).

## Fases

1. **Núcleo (`telemetry-core`)**: definir `TelemetryFrame`, enums de juego y tipos de eventos (vuelta, sesión). Tests.
2. **Parser Forza (Motorsport Dash + Horizon)**: detectar formato por longitud del paquete. Tests con paquetes sintéticos y, de preferencia, capturas reales.
3. **Ingesta (`ingest`)**: sockets UDP, configuración por variables de entorno, gateway WebSocket, healthcheck, logs de paquetes descartados.
4. **Simulador**: script en `tools/` que emite paquetes sintéticos por UDP para desarrollar sin abrir el juego.
5. **Dashboard mínimo**: velocidad, rpm, marcha, pedales, G-force, neumáticos. Selector de juego y estado de conexión.
6. **Persistencia**: TimescaleDB, esquema de sesiones/vueltas/muestras, endpoints para consultar historial.
7. **Parser EA WRC**: definir `udp/simracing-hub.json` con los canales necesarios, documentar la config y escribir el parser.
8. **Parser F1**: seguir la spec UDP vigente de la versión del juego que se use.
9. **Assetto Corsa Rally**: investigar el soporte real; decidir UDP, shared memory o descartarlo.
10. **Docker y despliegue**: `docker-compose.yml` (ingest, dashboard con nginx, timescaledb), publicar puertos UDP, volumen de datos, notas de red para el Optiplex.
11. **Historial en el dashboard**: comparar vueltas, mapa de pista, gráficas por sesión.

## Decisiones abiertas
- Alcance de PS5: solo EA WRC/F1, o también GT7.
- Estructura de paquete propia para EA WRC (qué canales incluir).
- Retención de datos en TimescaleDB (compresión y borrado automático).
- Autenticación del dashboard si se expone fuera de la red local o Tailscale.
