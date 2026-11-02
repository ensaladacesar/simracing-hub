# Assetto Corsa Rally: investigación de telemetría (fase 9)

Fecha: 2026-11-02. Juego en acceso anticipado (versión 0.x), solo PC.

## Conclusión

**Hay una vía viable, pero no por UDP.** Assetto Corsa Rally (ACR) no envía telemetría por la red. La expone en **memoria compartida de Windows**, como los demás juegos de Kunos. Para traerla al Optiplex hace falta un **agente pequeño en la PC de juego** que lea esa memoria y la reenvíe por UDP a `ingest`.

Antes de implementarlo conviene confirmar la estructura exacta con un volcado real, porque las fuentes no coinciden en el formato y el juego sigue cambiando en cada actualización.

## Qué expone el juego

| Vía                | Estado                                                                                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UDP propio         | **No existe.** No hay opción en el juego ni documentación. SimTools lo marca como "UDP Relay Supported: False".                                                               |
| Memoria compartida | **Sí.** Mapeos `Local\acpmf_physics`, `Local\acpmf_graphics` y `Local\acpmf_static`, los mismos nombres que AC1 y ACC.                                                        |
| API oficial        | No hay anuncio de Kunos ni de Supernova Games de una API de telemetría propia. El soporte en herramientas llegó con colaboración de los estudios (SimHub, noviembre de 2025). |

Herramientas que ya la leen: SimHub (desde la 9.10.7, noviembre de 2025), Next Level Racing Platform Manager, DR Sim Manager (hasta 200 Hz), Live Telemetry Evo, Racing Overlay (con un lector aparte, `ACRallyMemReader`) y `acr_telemetry` (código abierto, en Rust).

## Formato: lo que está claro y lo que no

- **Nombres de los mapeos:** iguales que en AC1 y ACC (`Local\acpmf_*`).
- **Estructura:** las fuentes se contradicen.
  - DR Sim Manager dice que es "el mismo formato que el Assetto Corsa original".
  - `acr_telemetry` lee ACR con una librería de memoria compartida de **ACC** (`acc_shared_memory_rs`).
  - Live Telemetry Evo dice que AC1, ACC y ACR usan los mismos nombres pero **estructuras distintas**.

  Las tres pueden ser parcialmente ciertas: en Kunos, la página de física de ACC extiende a la de AC1 y comparte el comienzo. Solo un volcado real lo resuelve.

- **Datos confirmados por varias herramientas:**
  - física: velocidad, rpm, marcha, pedales, fuerzas G en 3 ejes, velocidad local, velocidad angular, orientación y recorrido de suspensión;
  - datos estáticos: nombre del auto.
- **Datos problemáticos:**
  - En las versiones 0.2 y 0.3 partes de la página gráfica (`graphics`, con tiempos y estado) aparecían vacías.
  - El juego todavía no expone la ubicación ni la etapa.
  - SimHub tuvo que corregir las rpm máximas y ofrece "aceleración reconstruida" como alternativa a la nativa.
  - Mapas de pista en vivo: un usuario reporta que no funcionan.

## Propuesta de implementación

```
PC de juego (Windows)                         Optiplex
ACR --memoria compartida--> acr-agent --UDP--> ingest (parser ACR) --> dashboard / DB
```

1. **`tools/acr-agent`:** un ejecutable de Windows que abre los tres mapeos, lee `physics` a 60 Hz y `graphics`/`static` con menos frecuencia, y envía las páginas **crudas** por UDP, con un byte de tipo y un contador delante. No interpreta nada, así la lógica del formato queda en `packages/parsers` y se puede testear con fixtures, igual que los demás juegos. Opciones para escribirlo:
   - **Node + koffi (FFI a `kernel32`)**, empaquetado como ejecutable único: mismo lenguaje que el resto del monorepo. Es la opción recomendada.
   - Python con `mmap` (`tagname`): es lo más corto, pero exige instalar Python en la PC de juego.
   - Rust o C#: un binario pequeño, pero suma otro lenguaje al proyecto.
2. **Modo volcado del agente** (`--dump`): guarda las páginas crudas durante una etapa para confirmar la estructura y usarlas como fixtures. **Es el primer paso, antes de escribir el parser.**
3. **Parser `acr`** en `packages/parsers`, basado en la documentación oficial de memoria compartida de ACC ("ACC Shared Memory Documentation", Kunos) y verificado contra el volcado. Puerto propuesto: `9996/udp` (`ACR_UDP_PORT`).
4. **Límites a aceptar:**
   - sin nombre de etapa;
   - tiempos de etapa poco fiables mientras la página gráfica venga incompleta;
   - sin soporte en consola.

   El agente tiene que estar corriendo en la PC mientras se juega.

## Riesgos

| Riesgo                                                                                   | Mitigación                                                                                     |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| El juego está en acceso anticipado y la estructura cambia con las actualizaciones        | Fixtures por versión. El agente envía las páginas crudas, así que solo hay que tocar el parser |
| Formato sin documentación propia                                                         | Validar con volcados antes de dar por bueno cualquier campo                                    |
| Permisos: el lector y el juego deben correr con el mismo nivel (con o sin administrador) | Documentarlo. El agente avisa si no puede abrir los mapeos                                     |
| Otro proceso más en la PC de juego                                                       | El agente solo lee memoria y envía UDP: consumo mínimo                                         |

## Fuentes

- SimHub, releases y notas de cambios (soporte de ACR, corrección de rpm máximas, aceleración nativa o reconstruida): https://github.com/SHWotever/SimHub/releases
- Steam, "Telemetry support/SimHub" (Assetto Corsa Rally): https://steamcommunity.com/app/3917090/discussions/0/573770913622945670/
- SimTools, plugin de Assetto Corsa Rally (UDP Relay no soportado, datos incompletos): https://simtools.us/plugin/?varname=2008&color=0e97dd
- DR Sim Manager, fuente Assetto Corsa Rally: https://docs.departedreality.com/dr-sim-manager/general/sources/assetto-corsa-rally/
- `nibeaos9/acr_telemetry` (lector en Rust con librería de memoria compartida de ACC): https://github.com/nibeaos9/acr_telemetry
- Racing Overlay, soporte de ACR mediante `ACRallyMemReader`: https://luizzak.itch.io/racing-overlay/devlog/1321475/assetto-corsa-rally-telemetry-support
- Live Telemetry Evo (mismos nombres de mapeo, distinta estructura): https://www.overtake.gg/downloads/live-telemetry-evo.84121/
