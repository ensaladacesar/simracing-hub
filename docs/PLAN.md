# Plan de implementación: simracing-hub

Dashboard de telemetría en tiempo real para juegos de conducción, desplegado con Docker en un servidor local (Dell Optiplex). Este documento está pensado para que un agente de código lo ejecute fase por fase.

## 1. Objetivo

Capturar telemetría UDP de los juegos de conducción del usuario y mostrarla en un dashboard web en vivo, guardando el histórico para analizar sesiones y vueltas.

Juegos objetivo:

| Juego | Plataforma | Prioridad |
|---|---|---|
| Forza Motorsport / Forza Horizon | PC | 1 |
| EA Sports WRC | PC y PS5 | 2 |
| F1 (EA) | PC y PS5 | 3 |
| Assetto Corsa Rally | PC | 4, **requiere investigación previa** |

La PS5 no puede ejecutar software propio. Solo sirven los juegos que emiten UDP a la red local (EA WRC y F1). Gran Turismo 7 también lo hace, pero queda fuera del alcance actual.

## 2. Decisiones ya tomadas

- Monorepo **Nx 24** con **Angular 22** (standalone, signals, SCSS, Vitest) y **Node/TypeScript** (esbuild).
- Dashboard web en pantalla aparte (tablet, celular o segundo monitor). No hay overlay sobre el juego.
- Historial persistente en **PostgreSQL con TimescaleDB**.
- Despliegue con **Docker Compose** en el Optiplex. Acceso por LAN o Tailscale.
- Convención de código: TypeScript estricto, lint y tests por proyecto vía `nx`.

## 3. Estado actual del repo

Solo el esqueleto. Compila, pasa lint y tests. No hay lógica.

| Proyecto | Ruta | Rol | Import |
|---|---|---|---|
| `dashboard` | `apps/dashboard` | Frontend Angular | n/a |
| `ingest` | `apps/ingest` | Servicio Node: UDP → normalización → WebSocket y base de datos. Trae Dockerfile | n/a |
| `telemetry-core` | `packages/telemetry-core` | Modelo normalizado y tipos compartidos | `@simracing/telemetry-core` |
| `parsers` | `packages/parsers` | Un parser por juego | `@simracing/parsers` |

Notas de entorno:
- `npm install` necesita `legacy-peer-deps=true` (ya está en `.npmrc`) por un bug de npm con este árbol de dependencias.
- Usar siempre `npx nx ...` para build, test y lint (ver `CLAUDE.md`).
- Reglas de dependencias: `parsers` depende de `telemetry-core`; `ingest` y `dashboard` dependen de ambos. `telemetry-core` no debe importar nada de Node ni de Angular para poder usarse en los dos lados.

## 4. Arquitectura

```
Juego (PC/PS5) --UDP--> ingest --+--> TimescaleDB (histórico)
                                 +--> WebSocket --> dashboard (Angular)
                                 +--> REST (sesiones, vueltas, muestras)
```

- Un socket UDP por juego, cada uno con puerto propio y su parser.
- Todos los parsers producen el mismo `TelemetryFrame`.
- El dashboard recibe frames por WebSocket y los pinta con signals, sin pasar por la base de datos.
- La persistencia muestrea a 10–20 Hz y registra eventos de sesión y vuelta.

### 4.1 Modelo normalizado (`telemetry-core`)

Unidades fijas para todo el sistema: velocidad en m/s, ángulos en radianes, temperaturas en °C, presiones en kPa, tiempos en segundos. Cada parser convierte desde las unidades del juego.

`TelemetryFrame` (campos opcionales cuando un juego no los expone):

- Identidad: `game`, `sessionId`, `receivedAt`, `gameTimestampMs`
- Estado: `isRaceOn`, `carId`, `trackId`
- Motor: `rpm`, `rpmMax`, `rpmIdle`, `gear`, `speedMps`
- Entradas: `throttle`, `brake`, `clutch`, `handbrake`, `steer` (todas 0–1, steer −1 a 1)
- Dinámica: `accel {x,y,z}`, `velocity {x,y,z}`, `angularVelocity {x,y,z}`, `yaw`, `pitch`, `roll`
- Neumáticos (FL, FR, RL, RR): `tempC`, `pressureKpa`, `wearNorm`, `slipRatio`, `slipAngle`, `onRumble`
- Suspensión (FL, FR, RL, RR): `travelNorm`
- Posición: `position {x,y,z}`, `distanceM`, `lapNumber`, `racePosition`
- Tiempos: `currentLapS`, `lastLapS`, `bestLapS`, `currentRaceS`
- Combustible: `fuelNorm`

Eventos: `SessionStarted`, `SessionEnded`, `LapCompleted`.

## 5. Protocolos por juego

**Regla para el agente:** no copiar offsets de memoria ni de blogs. Tomar la estructura de la documentación oficial o de un repo de referencia, y validar cada parser con capturas reales de paquetes.

| Juego | Activación | Referencia |
|---|---|---|
| Forza Motorsport | Ajustes > Gameplay & HUD > UDP Race Telemetry. IP del servidor, puerto, formato **Dash**. Paquete Dash de 331 bytes; el Sled (232) no trae marchas ni pedales | support.forza.net, artículo "Forza Motorsport Data Out Documentation" |
| Forza Horizon 5 / 6 | Ajustes > HUD and Gameplay > Data Out. Formato fijo, 324 bytes. FH6 inserta `CarGroup`, `SmashableVelDiff` y `SmashableMass` después de `NumCylinders` | support.forza.net, artículo "Forza Horizon 6 Data Out Documentation" |
| EA Sports WRC | `Documents/My Games/WRC/telemetry/config.json` y estructura propia en `udp/<id>.json`. Los canales disponibles están en `readme/channels.json` (se regenera al abrir el juego) | Guía "EA SPORTS WRC UDP Telemetry Guide" y foros de EA |
| F1 (EA) | Menú de pausa > Telemetría | Especificación UDP de Codemasters/EA para la versión del juego usada |
| Assetto Corsa Rally | **Sin confirmar.** Investigar antes de implementar | n/a |

Detalles que rompen cosas:
- Forza: evitar los puertos 5200–5300 (el juego usa uno de ese rango para su socket de salida). El paquete se distingue por su longitud.
- Forza Horizon solo envía datos mientras se conduce activamente (no en menús, pausas ni repeticiones).
- EA WRC: en la v1.8.0 algunos campos nuevos (`stage_progress`, `stage_result_*`, `vehicle_tyre_state_*`) hicieron que el juego dejara de enviar UDP. Introducir canales de a pocos y revisar `log.txt` del juego.
- EA WRC: varias herramientas de terceros sobrescriben `config.json`. Añadir la entrada de este proyecto sin borrar las existentes.

Puertos propuestos (configurables por variables de entorno):

| Juego | Puerto UDP |
|---|---|
| Forza Motorsport | 5601 |
| Forza Horizon | 5602 |
| EA WRC | 20778 |
| F1 | 20777 |
| AC Rally | por definir |

## 6. Fases

Cada fase termina con `npx nx run-many -t build,test,lint` en verde y un commit.

### Fase 1: núcleo
- Definir `TelemetryFrame`, `GameId`, tipos de eventos y utilidades de conversión de unidades en `telemetry-core`.
- Aceptación: tipos exportados desde `@simracing/telemetry-core`, sin dependencias de Node ni Angular, con tests de las conversiones.

### Fase 2: parser Forza
- Un parser por layout (Motorsport Dash, Horizon 5, Horizon 6), elegido por longitud de paquete. Rechazar paquetes de longitud inesperada sin lanzar excepciones.
- Aceptación: tests con paquetes sintéticos construidos desde la spec y, cuando existan, con capturas reales guardadas en `packages/parsers/fixtures/`.

### Fase 3: ingesta
- En `apps/ingest`: sockets UDP configurables, parser por puerto, gateway WebSocket que emite frames con un límite de frecuencia, endpoint `/health` y logs de paquetes descartados.
- Aceptación: arrancar con `nx serve ingest` y recibir frames sintéticos de un cliente WebSocket de prueba.

### Fase 4: simulador
- Script en `tools/simulator` que genera paquetes sintéticos (vuelta simulada, rpm, marchas, pedales) y los envía por UDP a un host y puerto.
- Aceptación: permite desarrollar y demostrar el dashboard sin abrir ningún juego.

### Fase 5: dashboard mínimo
- Servicio de WebSocket con reconexión, estado en signals, y componentes: velocímetro, rpm y marcha, pedales, círculo de G, neumáticos, estado de conexión y selector de juego.
- Aceptación: con el simulador corriendo se ve el dashboard actualizándose de forma fluida a 30 Hz o más. Funciona en móvil y tablet.

### Fase 6: persistencia
- TimescaleDB: tablas de sesiones, vueltas y muestras (hypertable), con migraciones versionadas.
- `ingest` guarda muestras a 10–20 Hz y eventos. Endpoints REST para listar sesiones y consultar vueltas.
- Aceptación: una sesión simulada queda guardada y se puede consultar después de reiniciar el servicio.

### Fase 7: EA WRC
- Definir una estructura de paquete propia con solo los canales necesarios, documentar cómo activarla (incluyendo el `config.json` que no debe sobrescribirse) y escribir el parser.
- Aceptación: captura real de una etapa, validada. Documento `docs/wrc-setup.md` con los pasos.

### Fase 8: F1
- Parser según la especificación de la versión del juego. Los paquetes llevan cabecera y tipo; solo procesar los necesarios (telemetría del coche, estado, vueltas).
- Aceptación: captura real validada y documento de configuración.

### Fase 9: Assetto Corsa Rally
- Investigar si el juego expone telemetría (UDP, memoria compartida u otra vía). Si es memoria compartida, evaluar un pequeño agente en la PC que la reenvíe por UDP.
- Aceptación: informe corto con la conclusión. Implementar solo si hay una vía viable.

### Fase 10: Docker y despliegue
- `docker-compose.yml` con `ingest`, `dashboard` (nginx sirviendo el build de Angular y haciendo proxy del WebSocket y la API) y `timescaledb`.
- Publicar los puertos UDP con `-p <puerto>:<puerto>/udp`. Volumen persistente para la base de datos. Variables de entorno en `.env.example`.
- Documentar reglas de firewall del Optiplex y a qué IP debe apuntar cada juego.
- Aceptación: `docker compose up -d` en el Optiplex deja todo funcionando y un juego real en la PC se ve en el dashboard.

### Fase 11: historial y análisis
- Vistas de sesiones, comparación de vueltas (delta de tiempo por distancia), mapa de pista a partir de la posición y gráficas por vuelta.

## 7. Pruebas y calidad

- Tests unitarios de cada parser con fixtures binarias.
- Test de integración de `ingest`: UDP de entrada → frame por WebSocket.
- Capturas reales: guardar el payload crudo de algunos paquetes por juego en `fixtures/` (sin datos personales) para evitar regresiones.
- Lint y typecheck obligatorios antes de cada commit.
- CI en GitHub Actions (build, test y lint con `nx affected`) cuando el repo esté subido.

## 8. Riesgos

| Riesgo | Mitigación |
|---|---|
| Formatos UDP que cambian con parches de los juegos | Fixtures reales, parsers aislados por versión y detección por longitud |
| Documentación incompleta de algún juego | Validar siempre con capturas reales antes de dar un parser por terminado |
| Pérdida de paquetes UDP o carga alta | Medir descartes en `ingest`; limitar la frecuencia hacia el dashboard y la base de datos |
| AC Rally sin telemetría accesible | Fase 9 empieza con investigación; no se promete hasta confirmarlo |
| Exponer el dashboard fuera de la red local | Mantenerlo en LAN o Tailscale; añadir autenticación si se publica |

## 9. Decisiones abiertas

- Si se añade Gran Turismo 7 para PS5.
- Qué canales incluir en la estructura propia de EA WRC.
- Política de retención y compresión de datos en TimescaleDB.
- Autenticación del dashboard.
- Diseño visual del dashboard (tema oscuro, layout por juego).

## 10. Primer paso sugerido para el agente

Empezar por la fase 1 y la fase 2, y detenerse a mostrar los tests antes de seguir con la ingesta. Antes de escribir un parser, descargar y leer la documentación oficial correspondiente.
