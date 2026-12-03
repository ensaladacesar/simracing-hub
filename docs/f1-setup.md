# F1 25: configuración de telemetría

F1 25 envía telemetría UDP desde un menú del juego, tanto en PC como en PS5 o Xbox. No hay archivos que editar.

## Resumen

|                 |                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------- |
| Plataforma      | PC, PS5, Xbox                                                                             |
| Puerto          | `20777/udp` en el servidor (`F1_UDP_PORT` en `ingest`)                                    |
| Formato UDP     | **2025** (`m_packetFormat = 2025`)                                                        |
| Paquetes usados | Motion (0), Session (1), Lap Data (2), Car Telemetry (6), Car Status (7), Car Damage (10) |
| Ignorados       | Los demás (eventos, participantes, setups, etc.): se cuentan como `control` en `/health`  |

## Fuentes

La especificación oficial es "EA SPORTS™ F1® 25 UDP Specification" (foros de EA, F1 Games Info Hub), pero el sitio no permite descargas automáticas. El parser se transcribió de dos implementaciones independientes que reproducen esa especificación campo por campo:

- `f1-game-library-models-25` 0.5.0 (Rust, crates.io): incluye comprobaciones de tamaño de cada struct y paquete.
- `rehan-br/f1-25-telemetry-decoder` (Python): incluye tests de tamaños.

Las dos coinciden en todos los campos y tamaños usados. Aun así, el parser solo se da por bueno cuando se valida con capturas reales.

## Configuración en el juego

Menú principal: **Settings > Telemetry Settings**

| Opción             | Valor                                                                             |
| ------------------ | --------------------------------------------------------------------------------- |
| UDP Telemetry      | On                                                                                |
| UDP Broadcast Mode | Off                                                                               |
| UDP IP Address     | IP del servidor en la LAN (o su IP de Tailscale)                                  |
| UDP Port           | `20777`                                                                           |
| UDP Send Rate      | `60Hz` (el dashboard necesita 30 Hz o más para verse fluido)                      |
| UDP Format         | `2025`                                                                            |
| Your Telemetry     | Indiferente: solo restringe lo que ven otros jugadores de tu auto en multijugador |

Si otra herramienta (F1Laps, SimHub, etc.) ya usa el puerto 20777 en la misma máquina, cambia el puerto en el juego y en `F1_UDP_PORT`. El juego envía a una sola IP y un solo puerto: para usar dos herramientas a la vez, una tiene que reenviar los datos a la otra.

### Sobre el formato 2026

F1 25 recibió un "2026 Season Pack" que añade un formato UDP `2026` (hasta 24 autos y un paquete Car Telemetry 2). **Ese formato no está soportado.** Si el juego lo envía, `ingest` lo rechaza con el motivo `unsupported-format` e indica en el log que hay que elegir `2025`. El formato 2025 solo trae datos de 22 autos, pero eso no afecta al auto del jugador, que es lo único que se usa.

## Comprobar que llegan datos

Sal a pista y mira `http://<IP-del-servidor>:8080/health`:

```json
{ "game": "f1", "port": 20777, "received": 16460, "parsed": 4081, "control": 12379, "dropped": {} }
```

- `parsed` cuenta un frame por paquete Car Telemetry.
- `control` cuenta los demás paquetes, que actualizan el estado (posición, vueltas, combustible, desgaste) o no se usan.
- `dropped.unsupported-format` indica que **UDP Format** no está en 2025.

## Qué se toma de cada paquete

| Paquete           | Datos                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Car Telemetry (6) | velocidad (km/h → m/s), acelerador, freno, embrague, volante, marcha (R = −1, N = 0), rpm, temperatura de superficie y presión de neumáticos (PSI → kPa) |
| Car Status (7)    | rpm máximas y en ralentí, combustible (en tanque / capacidad)                                                                                            |
| Lap Data (2)      | vuelta actual, tiempos de vuelta actual y anterior, distancia en la vuelta y total, posición, vuelta inválida, en boxes                                  |
| Motion (0)        | posición, velocidad (proyectada sobre los ejes del auto), fuerzas G, yaw/pitch/roll                                                                      |
| Session (1)       | id y longitud de la pista                                                                                                                                |
| Car Damage (10)   | desgaste de neumáticos                                                                                                                                   |

Sesiones:

- Cada sesión del juego (práctica, clasificación, carrera…) tiene un `sessionUID` propio. Cuando cambia, `ingest` cierra la sesión anterior con el motivo `session-changed` y abre otra.
- Una vuelta se guarda como válida o inválida según la marca de vuelta inválida del juego. La mejor vuelta solo considera vueltas válidas.
- En el garaje (`driverStatus = 0`) no se considera que se esté corriendo.

## Validar con una captura

Con `ingest` detenido (usa el mismo puerto):

```sh
node tools/capture/udp-capture.mjs --port 20777 --out packages/parsers/fixtures/f1 \
  --prefix f1-<pista> --count 400 --every 5
```

Sal a pista antes de empezar la captura. Después, `npx nx test parsers` procesa todos los `.bin` de `fixtures/f1` en orden y comprueba que los valores tengan sentido.

Puntos a confirmar con la captura:

- [ ] Signo de la fuerza G lateral: en una curva a la derecha, `accel.x` debe ser positivo (el modelo usa X a la derecha).
- [ ] Orientación del mapa: que `position` x/z dibuje la pista sin espejarla (se verá en la fase 11).
- [ ] Que el juego no envía el formato 2026 con la opción 2025 elegida, y que los tamaños de los paquetes coinciden con la especificación.
- [ ] Que el envío a 60 Hz no pierde paquetes en la red (ver `received` frente a lo esperado).
