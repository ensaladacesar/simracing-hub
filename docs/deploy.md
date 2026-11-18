# Despliegue en el Optiplex

Todo corre con Docker Compose: `timescaledb`, `ingest` (UDP → WebSocket, REST y base de datos) y `dashboard` (nginx con el build de Angular y proxy hacia `ingest`).

```
PC / PS5 --UDP--> Optiplex :5601 :5602 :20777 :20778 --> ingest --> timescaledb (sin puertos publicados)
Tablet / móvil --HTTP--> Optiplex :8080 --> dashboard (nginx) --/ws /api /health--> ingest
```

## Primera instalación

```sh
git clone git@github.com:ensaladacesar/simracing-hub.git
cd simracing-hub
cp .env.example .env
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
chmod 600 .env
docker compose up -d --build
docker compose ps        # los tres servicios deben quedar "healthy"
```

- El primer arranque aplica las migraciones de la base de datos.
- Los contenedores se reinician solos (`restart: unless-stopped`), incluso después de reiniciar el Optiplex.
- `.env` no se versiona. Si se pierde, la contraseña sigue guardada en el volumen de la base, así que hay que volver a ponerla igual.

## Direcciones

Con la configuración actual del Optiplex (`hostname optiplex`):

| Red       | IP             | Uso                                                          |
| --------- | -------------- | ------------------------------------------------------------ |
| LAN       | `192.168.1.50` | Juegos (PC y PS5) y dashboard en casa                        |
| Tailscale | `100.x.y.z` | Dashboard fuera de casa, o juegos desde una PC con Tailscale |

**Conviene reservar `192.168.1.50` en el DHCP del router**: si cambia, hay que reconfigurar los juegos.

## A qué IP y puerto apunta cada juego

| Juego               | Dónde se configura                                                    | IP             | Puerto UDP |
| ------------------- | --------------------------------------------------------------------- | -------------- | ---------- |
| Forza Motorsport    | Settings > Gameplay & HUD > UDP Race Telemetry, formato **Dash**      | `192.168.1.50` | `5601`     |
| Forza Horizon 5 / 6 | Settings > HUD and Gameplay > Data Out                                | `192.168.1.50` | `5602`     |
| EA SPORTS WRC (PC)  | `config.json` ([guía](wrc-setup.md))                                  | `192.168.1.50` | `20778`    |
| F1 25 (PC / PS5)    | Settings > Telemetry Settings, formato **2025** ([guía](f1-setup.md)) | `192.168.1.50` | `20777`    |

- La PS5 no tiene Tailscale: para F1 desde la consola usa siempre la IP de LAN.
- Desde una PC con Tailscale se puede usar `100.x.y.z` en lugar de la IP de LAN, por ejemplo jugando fuera de casa.
- Los puertos del host se cambian en `.env`. Dentro del contenedor siempre son los mismos.

## Dashboard

- En casa: `http://192.168.1.50:8080`
- Por Tailscale: `http://100.x.y.z:8080` o `http://optiplex:8080` (con MagicDNS)
- Estado del servicio: `http://192.168.1.50:8080/health`

Para que la tablet no apague la pantalla (Wake Lock), el navegador exige HTTPS. Tailscale lo da sin abrir nada a Internet:

```sh
sudo tailscale serve --bg --https=443 http://127.0.0.1:8080
# Luego: https://optiplex.<tailnet>.ts.net
```

## Firewall

El Optiplex tiene **UFW activo**. Antes de abrir nada, ten en cuenta esto:

> **Docker publica los puertos sin pasar por UFW.** Las reglas que Docker añade a iptables se evalúan antes que las de UFW, así que los puertos de `docker-compose.yml` quedan accesibles aunque UFW no los permita, y una regla `ufw deny` tampoco los cierra.

En la práctica:

1. **No hace falta añadir reglas de UFW** para que funcione: el Optiplex ya recibe UDP de la LAN en `5601`, `5602`, `20777` y `20778`, y TCP en `8080`. Así se probó en este despliegue.
2. **No abras ni redirijas estos puertos en el router.** El proyecto no tiene autenticación y está pensado para la LAN y Tailscale. Detrás del NAT del router, nada de esto es accesible desde Internet.
3. **Para limitar la exposición a una sola interfaz**, define `BIND_IP` en `.env`:
   - `BIND_IP=192.168.1.50`: solo LAN (los juegos y el dashboard en casa).
   - `BIND_IP=100.x.y.z`: solo Tailscale (pero entonces la PS5 no llega).

   Hoy queda en `0.0.0.0` (LAN y Tailscale) porque la PS5 necesita la LAN y el acceso remoto necesita Tailscale.

4. Si en el futuro se quiere que UFW controle estos puertos, hay que usar la cadena `DOCKER-USER` de iptables (por ejemplo, con `ufw-docker`). Queda fuera de esta fase.

En la **PC de juego** no hay que abrir nada: los juegos solo envían (salida UDP).

### Si pones otro proxy delante de `ingest`

`ingest` rechaza con 403 las escrituras (login, cambios) cuyo `Origin` no coincide con el host de la petición. Cualquier proxy debe reenviar `Host` o `X-Forwarded-Host` **con el puerto que ve el navegador**, y `X-Forwarded-Proto` para que la cookie de sesión sea `Secure` por HTTPS. El `docker/nginx.conf` del repo ya lo hace.

## Operación

```sh
docker compose ps                          # estado
docker compose logs -f ingest              # sesiones, vueltas, paquetes descartados
docker compose restart ingest

# Actualizar a la última versión del repo
git pull
docker compose up -d --build

# Respaldo de la base de datos
docker compose exec -T timescaledb pg_dump -U simracing -Fc simracing > simracing-$(date +%F).dump

# Restaurar (sobre una base vacía)
docker compose exec -T timescaledb pg_restore -U simracing -d simracing --clean --if-exists < simracing-AAAA-MM-DD.dump
```

### Grabar paquetes crudos (para validar parsers)

Con `RECORD_DIR=/captures` en `.env` (y `docker compose up -d`), `ingest` sigue funcionando normalmente y además guarda en `captures/<juego>/`:

- 1 de cada `RECORD_EVERY` paquetes con frame;
- todos los paquetes de control (por ejemplo, inicio y fin de etapa en WRC);
- los primeros descartados de cada motivo.

Se detiene al llegar a `RECORD_MAX_PER_GAME` archivos por juego. Los nombres respetan el orden de llegada. Las capturas útiles se copian a `packages/parsers/fixtures/<juego>/`, y `npx nx test parsers` las valida. `captures/` no se versiona y tiene que pertenecer al uid 1000. Guía de la primera prueba: [first-test.md](first-test.md).

`docker compose down` detiene todo y **conserva** los datos (volumen `simracing-hub_timescaledb-data`). `docker compose down -v` **borra** la base de datos.

## Comprobaciones hechas en este despliegue

Con el simulador desde el propio Optiplex, enviando a la IP de LAN, como haría un juego:

- [x] Los tres servicios quedan `healthy` con `docker compose up -d`.
- [x] UDP de los cuatro juegos por `192.168.1.50`: 1200 frames por juego en 20 s, sin descartes, y 1599 muestras guardadas.
- [x] Dashboard por LAN y por Tailscale: en vivo a 60 Hz a través de nginx (WebSocket), en tamaño teléfono y tablet, sin errores.
- [x] nginx: `/api` y `/health` llegan a `ingest`, las rutas del cliente devuelven `index.html`, y los bundles se sirven con gzip y caché permanente.
- [x] `docker compose down` y `up` conservan las sesiones; la sesión abierta se cierra con motivo `shutdown`.
- [ ] **Un juego real en la PC visto en el dashboard.** Pendiente: hay que hacerlo desde la PC o la PS5.
