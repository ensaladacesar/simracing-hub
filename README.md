# simracing-hub

Dashboard de telemetría en tiempo real para juegos de conducción (Forza, EA Sports WRC, F1, Assetto Corsa Rally), pensado para desplegarse con Docker en un servidor local.

Monorepo Nx con Angular y Node/TypeScript.

## Estructura

- `apps/dashboard`: frontend Angular
- `apps/ingest`: servicio Node que recibe UDP y emite por WebSocket
- `packages/telemetry-core`: modelo de telemetría compartido
- `packages/parsers`: parsers por juego

## Comandos

```bash
npm install --legacy-peer-deps
npx nx serve dashboard
npx nx serve ingest
npx nx run-many -t build,test,lint
```

El plan de implementación está en [`docs/PLAN.md`](docs/PLAN.md).
