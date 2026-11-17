# Primera prueba con juegos reales

El stack corre en el Optiplex (`192.168.1.50`), con la grabación de paquetes crudos activada (`RECORD_DIR=/captures` en `.env`). Cada sesión de manejo alimenta el dashboard y, a la vez, guarda capturas en `captures/<juego>/` para validar los parsers.

## 0. Antes de abrir el juego (PC con Windows)

1. Abre `http://192.168.1.50:8080` en el navegador de la PC, o en el celular o tablet. Debe cargar y mostrar **"Sin datos del juego"**: eso confirma que la red llega al Optiplex.
2. Deja abierta, en otra pestaña, `http://192.168.1.50:8080/health`. Recárgala para ver los contadores `received`, `parsed` y `dropped` de cada juego.

En Windows no hay que abrir nada en el firewall: los juegos solo envían UDP.

## 1. Forza Horizon (puerto 5602)

**Settings > HUD and Gameplay**:

| Opción              | Valor          |
| ------------------- | -------------- |
| Data Out            | On             |
| Data Out IP Address | `192.168.1.50` |
| Data Out IP Port    | `5602`         |

Maneja 3 a 5 minutos. FH **solo envía mientras conduces**: nada en menús, pausa ni repeticiones. Prueba que haya de todo: arranque desde parado, todas las marchas, **reversa**, frenadas fuertes, curvas a ambos lados y, si puedes, una carrera con vueltas.

Qué mirar:

- `/health`: `forza-horizon.received` sube y `dropped` queda vacío.
- Dashboard: rpm, velocidad, pedales y fuerzas G se mueven. Anota cómo se ve la marcha en reversa y en neutro, y si las temperaturas de neumáticos son razonables (unos 60 a 110 °C).

## 2. Forza Motorsport (puerto 5601)

**Settings > Gameplay & HUD > UDP RACE TELEMETRY**:

| Opción                 | Valor              |
| ---------------------- | ------------------ |
| Data Out               | On                 |
| Data Out IP Address    | `192.168.1.50`     |
| Data Out IP Port       | `5601`             |
| Data Out Packet Format | **Dash** (no Sled) |

Haz unas vueltas en una práctica. Si el formato queda en Sled, `/health` muestra `dropped.unsupported-format`.

## 3. EA SPORTS WRC (puerto 20778)

Sigue [wrc-setup.md](wrc-setup.md): copia `docs/wrc/simracinghub.json` a `Documents\My Games\WRC\telemetry\udp\`, añade las tres entradas a `config.json` **sin borrar las existentes** y con la IP `192.168.1.50`, y revisa `log.txt` al arrancar.

Corre **una etapa completa**, de la salida a la meta. Si puedes, corre otra y abandónala a mitad de camino, para ver cómo se cierra una sesión sin tiempo.

## 4. Assetto Corsa Rally

Todavía no: necesita el agente de memoria compartida para Windows (ver [acr-research.md](acr-research.md)). Será el siguiente paso, después de validar los otros juegos.

## Después de manejar

Avísame cuando termines cada juego. Desde el Optiplex reviso los logs (`docker compose logs ingest`), las capturas de `captures/<juego>/` y las sesiones guardadas (`/api/sessions`). Con eso:

- valido cada parser con datos reales y guardo algunas capturas como fixtures en `packages/parsers/fixtures/<juego>/`;
- corrijo lo que haya quedado como supuesto: codificación de marchas en Forza, unidad de temperatura de neumáticos, signo de las fuerzas G, ejes de WRC y cuándo llega `session_end`.

Al terminar las pruebas, desactiva la grabación (`RECORD_DIR=` vacío en `.env` y `docker compose up -d`).
