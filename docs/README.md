# Índice de docs

Guía rápida de qué cubre cada documento — están en español porque son las guías
de configuración y planificación del proyecto; el `README.md` de la raíz está
en inglés y español para quien llega desde GitHub.

## Planes

Hay tres documentos de plan, con alcances distintos y no superpuestos:

- [`PLAN.md`](PLAN.md) — el plan original de implementación: qué juegos
  soportar, arquitectura general (ingest/dashboard/Docker) y las fases ya
  construidas.
- [`plan-users.md`](plan-users.md) — usuarios, autenticación, acceso
  compartido y el modelo de datos. Complementa a `PLAN.md`.
- [`ai-engineer/plan.md`](ai-engineer/plan.md) — el plan de la capa de IA
  (agente que analiza la telemetría y explica dónde se pierde tiempo),
  organizado por etapas con dependencias, no por fecha. Depende de
  [`ai-engineer/brief.md`](ai-engineer/brief.md) (brief de cliente, con una
  sección de entrevistas aún pendiente).

## Guías de juegos y despliegue

- [`deploy.md`](deploy.md) — cómo desplegar el stack completo con Docker
  Compose en un servidor local.
- [`first-test.md`](first-test.md) — cómo validar un juego nuevo o un parser
  recién cambiado contra el stack ya desplegado.
- [`wrc-setup.md`](wrc-setup.md) — configuración de telemetría UDP para EA
  SPORTS WRC.
- [`f1-setup.md`](f1-setup.md) — configuración de telemetría UDP para F1 25.
- [`acr-research.md`](acr-research.md) — investigación (no soporte activo)
  de telemetría para Assetto Corsa Rally.

## Decisiones de arquitectura

- [`adr/001-numeros-deterministas.md`](adr/001-numeros-deterministas.md) —
  por qué los números (detección de curvas, deltas) los calcula código
  determinista y no un LLM.

## Otros

- `wrc/` — definiciones del paquete UDP propio (`simracinghub`) que usa EA
  SPORTS WRC.
- `images/` — capturas usadas en el `README.md` de la raíz.
