# EA SPORTS WRC: configuración de telemetría

EA SPORTS WRC envía telemetría por UDP con una estructura de paquete que define el usuario. Este proyecto usa una propia, `simracinghub`, con solo los canales que necesita.

## Resumen

|                |                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| Plataforma     | PC. En PS5 no se pueden editar los archivos del juego (ver más abajo)                                               |
| Puerto         | `20778/udp` en el servidor (`EA_WRC_UDP_PORT` en `ingest`)                                                          |
| Estructura     | [`docs/wrc/simracinghub.json`](wrc/simracinghub.json)                                                               |
| Paquetes       | `session_start` (27 bytes), `session_update` (221), `session_end` (28), `session_pause` (20), `session_resume` (12) |
| También acepta | `session_update` de la estructura v1 (144), la experimental (234) y la `wrc` que trae el juego (237)                |

## Fuentes

EA publica una guía, "EA SPORTS WRC – How to use User Datagram Protocol (UDP) on PC", en sus foros, pero esa página no permite descargas automáticas. El parser se basa en los archivos que **el propio juego genera** en `telemetry/readme/` cada vez que arranca:

- `channels.json`: identificador, tipo, unidad y descripción de cada canal (versión `schema 1`, `data 2`).
- `udp/wrc.json`: la estructura por defecto `wrc`.

También se tomaron varios `config.json` reales de herramientas de la comunidad como referencia del formato. Antes de dar el parser por terminado hay que validarlo con capturas reales (ver "Validar con una captura").

## Pasos (PC)

### 1. Arrancar el juego una vez

Al iniciarse, el juego crea la carpeta `Documents\My Games\WRC\telemetry\` con:

```
telemetry\
  config.json        configuración: qué paquetes se envían, a qué IP y puerto
  log.txt            errores al leer la configuración
  readme\            referencia generada por el juego (no editar)
    channels.json
    udp\wrc.json, wrc_experimental.json, ...
  udp\               estructuras de paquete del usuario
```

Cierra el juego antes de editar.

### 2. Copiar la estructura

Copia [`docs/wrc/simracinghub.json`](wrc/simracinghub.json) a:

```
Documents\My Games\WRC\telemetry\udp\simracinghub.json
```

No la modifiques: `ingest` identifica cada paquete por su tamaño exacto. Si cambia la estructura, hay que cambiar también el parser (`packages/parsers/src/lib/wrc/structures.ts`). Un test comprueba que el archivo y el código coinciden.

### 3. Añadir las entradas a `config.json` sin borrar las existentes

**Haz una copia de `config.json` antes de tocarlo.** Otras herramientas (SimHub, Simucube Tuner, apps de copiloto) añaden sus propias entradas, y algunas reescriben el archivo completo. Este proyecto solo agrega tres entradas al final de la lista `udp.packets`.

Abre `config.json` y, dentro de `"udp": { "packets": [ ... ] }`, añade estas cinco entradas después de la última existente (cuidado con la coma entre entradas). `192.168.1.50` es una IP de ejemplo: usa la de tu servidor en la LAN (o su IP de Tailscale):

```json
{
  "structure": "simracinghub",
  "packet": "session_start",
  "ip": "192.168.1.50",
  "port": 20778,
  "frequencyHz": 0,
  "bEnabled": true
},
{
  "structure": "simracinghub",
  "packet": "session_update",
  "ip": "192.168.1.50",
  "port": 20778,
  "frequencyHz": -1,
  "bEnabled": true
},
{
  "structure": "simracinghub",
  "packet": "session_end",
  "ip": "192.168.1.50",
  "port": 20778,
  "frequencyHz": 0,
  "bEnabled": true
},
{
  "structure": "simracinghub",
  "packet": "session_pause",
  "ip": "192.168.1.50",
  "port": 20778,
  "frequencyHz": 0,
  "bEnabled": true
},
{
  "structure": "simracinghub",
  "packet": "session_resume",
  "ip": "192.168.1.50",
  "port": 20778,
  "frequencyHz": 0,
  "bEnabled": true
}
```

Si ya tenías las tres entradas de la versión anterior, basta con añadir `session_pause` y `session_resume`. Sin ellas, una pausa de más de 30 s parte la etapa en varias sesiones.

- `frequencyHz: 0` envía el paquete solo cuando ocurre el evento (inicio o fin de etapa). `-1` lo envía en cada frame. Son los mismos valores que usa el juego en sus entradas por defecto. `ingest` limita la frecuencia hacia el dashboard (`WS_MAX_HZ`) y hacia la base de datos (`SAMPLE_HZ`).
- No uses un puerto que ya use otra entrada habilitada de otra herramienta: solo una aplicación puede escuchar en cada puerto.
- No hace falta desactivar las entradas de otras herramientas.

El archivo completo queda más o menos así (las entradas `...` son las que ya tenías):

```json
{
  "schema": 2,
  "udp": {
    "packets": [
      { "structure": "wrc", "packet": "session_update", "...": "..." },
      { "structure": "simracinghub", "packet": "session_start", "...": "..." },
      { "structure": "simracinghub", "packet": "session_update", "...": "..." },
      { "structure": "simracinghub", "packet": "session_end", "...": "..." },
      { "structure": "simracinghub", "packet": "session_pause", "...": "..." },
      { "structure": "simracinghub", "packet": "session_resume", "...": "..." }
    ]
  }
}
```

### 4. Comprobar que el juego aceptó la configuración

Arranca el juego y revisa `telemetry\log.txt`. Si hay un error de sintaxis en `config.json`, o un canal o estructura desconocidos, el juego lo registra ahí y no envía nada.

### 5. Comprobar que llegan datos

Empieza una etapa y mira `http://192.168.1.50:8080/health` (o el dashboard):

```json
{ "game": "ea-wrc", "port": 20778, "received": 5230, "parsed": 5229, "control": 1, "dropped": {} }
```

- `control` sube con cada inicio o fin de etapa.
- `dropped.unexpected-length` indica que llegan paquetes de un tamaño desconocido: la estructura instalada no es la de este repositorio, u otra entrada del juego apunta al mismo puerto.

## Qué trae cada versión de la estructura

| Dato                                                                            | v1 (144 bytes) | v2 (221) | Experimental (234) |
| ------------------------------------------------------------------------------- | -------------- | -------- | ------------------ |
| Motor, marchas, pedales, velocidad, fuerzas G, posición, etapa                  | ✅             | ✅       | ✅                 |
| Temperatura de frenos ×4                                                        | —              | ✅       | ✅                 |
| Suspensión (posición y velocidad del buje) ×4                                   | —              | ✅       | ✅                 |
| Velocidad de rueda en el suelo ×4 (patinaje y bloqueo)                          | —              | ✅       | ✅                 |
| Luces de cambio del juego (punto de cambio real)                                | —              | ✅       | ✅                 |
| Pausa y reanudación (la etapa no se parte)                                      | —              | ✅       | ✅                 |
| Último parcial, progreso de etapa, luz de ABS, estado de neumáticos (pinchazos) | —              | —        | ✅                 |

WRC **no publica temperatura ni presión de neumáticos** en ninguna versión: el panel "Ruedas" muestra frenos, suspensión y patinaje en su lugar.

Para actualizar desde la v1: reemplaza `udp\simracinghub.json` por el nuevo `docs/wrc/simracinghub.json` y añade las entradas de pausa y reanudación. `ingest` sigue aceptando la v1 mientras tanto.

### Estructura experimental

`docs/wrc/simracinghub_experimental.json` añade canales que en la versión 1.8.0 del juego hicieron que dejara de enviar UDP. Tu versión es más nueva y puede que ya funcionen. Para probarla:

1. Copia el archivo a `udp\` (junto a `simracinghub.json`).
2. En las cinco entradas de `config.json`, cambia `"structure": "simracinghub"` por `"structure": "simracinghub_experimental"`.
3. Arranca el juego, revisa `log.txt` y corre una etapa. Si `/health` muestra que `ea-wrc.received` sube, los canales funcionan. Si no llega nada, vuelve a `simracinghub`.

## Cómo se representa una etapa

- Cada etapa es una **sesión**, con el auto (`vehicle_id`) y la ruta (`route_id`) que llegan en `session_start`.
- Toda la etapa es la **vuelta 1**. Cuando `session_end` llega con la distancia recorrida igual a la longitud de la etapa (con 25 m de margen), el tiempo de la etapa se guarda como vuelta completada.
- Si abandonas o reinicias la etapa, la sesión se cierra sin tiempo.
- Ejes: WRC usa X positivo a la izquierda. `ingest` lo invierte para que coincida con el resto del sistema (X a la derecha). Velocidad y aceleración llegan en ejes del mundo y se proyectan sobre los vectores de dirección del auto para obtener las fuerzas G laterales y longitudinales.

## Canales evitados

En la versión 1.8.0 del juego, incluir estos canales hacía que el juego dejara de enviar UDP: `stage_progress`, `stage_result_time`, `stage_result_time_penalty`, `stage_result_status`, `vehicle_tyre_state_*`. La estructura no los usa, y tampoco `game_mode`, que apareció en la misma época. Un test impide añadirlos por error.

Para añadir canales: hazlo de a uno, comprueba `log.txt` y que siga llegando telemetría, y actualiza `structures.ts`, `docs/wrc/simracinghub.json` y los tests.

## PS5

En consola no se puede editar `config.json` ni instalar estructuras. La guía oficial habla de UDP **en PC**. Si la versión de PS5 ofrece telemetría UDP en sus menús, lo más probable es que use la estructura por defecto `wrc`, que `ingest` también acepta (sin auto, ruta ni tiempo de etapa, porque esa estructura no los trae). **Sin confirmar**: hace falta revisarlo en la consola.

## Validar con una captura

Para dar el parser por bueno hacen falta capturas reales. Con `ingest` detenido (usa el mismo puerto):

```sh
node tools/capture/udp-capture.mjs --port 20778 --out packages/parsers/fixtures/wrc \
  --prefix wrc-<rally>-<etapa> --count 300 --every 30 --always-keep 27,28
```

Arranca la captura antes de entrar a la etapa y termina la etapa completa. `--always-keep 27,28` guarda siempre los paquetes de inicio y fin. Después, `npx nx test parsers` procesa todos los `.bin` de `fixtures/wrc` en orden y comprueba que los valores tengan sentido.

Puntos a confirmar con la captura:

- [ ] Los tamaños reales son 27, 144 y 28 bytes (es decir, que el juego no añade una cabecera propia).
- [ ] Numeración de marchas: que la primera sea `1` y que neutral y reversa coincidan con `vehicle_gear_index_neutral` y `vehicle_gear_index_reverse`.
- [ ] Velocidad y aceleración en ejes del mundo: con el auto en recta, la velocidad proyectada hacia adelante debe ser igual a `vehicle_speed`.
- [ ] Cuándo llega `session_end` (al cruzar la meta o al salir de la pantalla de resultados) y que la distancia en ese momento cubra la etapa.
- [ ] Que `frequencyHz: -1` no satura la red. Si hiciera falta, probar un valor positivo como `60`.
