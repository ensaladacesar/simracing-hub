# Despliegue en un servidor local

Todo corre con Docker Compose: `timescaledb`, `ingest` (UDP → WebSocket, REST y base de datos) y `dashboard` (nginx con el build de Angular y proxy hacia `ingest`). Pensado para una máquina siempre encendida en casa (un mini PC, un NAS con Docker, un servidor viejo).

```
PC / consola --UDP--> servidor :5601 :5602 :20777 :20778 --> ingest --> timescaledb (sin puertos publicados)
Tablet / móvil --HTTP--> servidor :8080 --> dashboard (nginx) --/ws /api /health--> ingest
```

En esta guía, el servidor tiene la IP de LAN de ejemplo `192.168.1.50` y la IP de Tailscale `100.x.y.z`. Usa las de tu servidor (`ip -4 addr` y `tailscale ip -4`).

## Primera instalación

```sh
git clone https://github.com/ensaladacesar/simracing-hub.git
cd simracing-hub
cp .env.example .env
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
chmod 600 .env
mkdir -p captures        # grabación opcional de paquetes; debe pertenecer al uid 1000
docker compose up -d --build
docker compose ps        # los tres servicios deben quedar "healthy"
```

- El primer arranque aplica las migraciones de la base de datos.
- Abre `http://192.168.1.50:8080`: la primera visita pide crear la cuenta de administrador.
- Los contenedores se reinician solos (`restart: unless-stopped`), incluso después de reiniciar el servidor.
- `.env` no se versiona. Si se pierde, la contraseña sigue guardada en el volumen de la base, así que hay que volver a ponerla igual.
- Si olvidas la contraseña de la app: `docker compose exec ingest node main.js user:reset-password tu@email.com`.

## Direcciones

| Red       | IP de ejemplo  | Uso                                                          |
| --------- | -------------- | ------------------------------------------------------------ |
| LAN       | `192.168.1.50` | Juegos (PC y consola) y dashboard en casa                    |
| Tailscale | `100.x.y.z`    | Dashboard fuera de casa, o juegos desde una PC con Tailscale |

**Reserva la IP de LAN del servidor en el DHCP del router**: si cambia, hay que reconfigurar los juegos.

## A qué IP y puerto apunta cada juego

| Juego               | Dónde se configura                                                    | Puerto UDP |
| ------------------- | --------------------------------------------------------------------- | ---------- |
| Forza Motorsport    | Settings > Gameplay & HUD > UDP Race Telemetry, formato **Dash**      | `5601`     |
| Forza Horizon 5 / 6 | Settings > HUD and Gameplay > Data Out                                | `5602`     |
| EA SPORTS WRC (PC)  | `config.json` ([guía](wrc-setup.md))                                  | `20778`    |
| F1 25 (PC / PS5)    | Settings > Telemetry Settings, formato **2025** ([guía](f1-setup.md)) | `20777`    |

- La IP es siempre la del servidor en la LAN (`192.168.1.50` en el ejemplo).
- Las consolas no tienen Tailscale: usa siempre la IP de LAN.
- Desde una PC con Tailscale se puede usar la IP de Tailscale, por ejemplo jugando fuera de casa.
- Los puertos del host se cambian en `.env`. Dentro del contenedor siempre son los mismos.

## Dashboard

- En casa: `http://192.168.1.50:8080`
- Por Tailscale: `http://100.x.y.z:8080` (o el nombre MagicDNS del servidor)
- Estado del servicio: `http://192.168.1.50:8080/health`

Para que la tablet no apague la pantalla (Wake Lock), el navegador exige HTTPS. Tailscale lo da sin abrir nada a Internet:

```sh
sudo tailscale serve --bg --https=443 http://127.0.0.1:8080
# Luego: https://<host>.<tailnet>.ts.net
```

## Firewall

Si el servidor usa UFW, ten en cuenta esto antes de abrir nada:

> **Docker publica los puertos sin pasar por UFW.** Las reglas que Docker añade a iptables se evalúan antes que las de UFW, así que los puertos de `docker-compose.yml` quedan accesibles aunque UFW no los permita, y una regla `ufw deny` tampoco los cierra.

En la práctica:

1. **No hace falta añadir reglas de UFW** para que funcione: el servidor recibe UDP de la LAN en `5601`, `5602`, `20777` y `20778`, y TCP en `8080`.
2. **No abras ni redirijas estos puertos en el router.** La app tiene login, pero está pensada para la LAN y Tailscale; los puertos UDP de telemetría no tienen autenticación. Para acceso desde Internet, usa Tailscale o un túnel con su propia capa de acceso (por ejemplo, Cloudflare Tunnel con Access).
3. **Para limitar la exposición a una sola interfaz**, define `BIND_IP` en `.env`:
   - `BIND_IP=192.168.1.50`: solo LAN (los juegos y el dashboard en casa).
   - `BIND_IP=100.x.y.z`: solo Tailscale (pero entonces las consolas no llegan).

   Por defecto es `0.0.0.0` (todas las interfaces).

4. Si se quiere que UFW controle estos puertos, hay que usar la cadena `DOCKER-USER` de iptables (por ejemplo, con `ufw-docker`).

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

- los primeros paquetes de cada tamaño, y luego 1 de cada `RECORD_EVERY`;
- todos los paquetes de control (por ejemplo, inicio de etapa en WRC);
- los primeros descartados de cada motivo.

Se detiene al llegar a `RECORD_MAX_PER_GAME` archivos por juego. Los nombres respetan el orden de llegada. Las capturas útiles se copian a `packages/parsers/fixtures/<juego>/`, y `npx nx test parsers` las valida. `captures/` no se versiona y tiene que pertenecer al uid 1000. Guía de la primera prueba: [first-test.md](first-test.md).

`docker compose down` detiene todo y **conserva** los datos (volumen `simracing-hub_timescaledb-data`). `docker compose down -v` **borra** la base de datos.

## Comprobación después de desplegar

Con el simulador desde el propio servidor, enviando a su IP de LAN como haría un juego (`npx nx start simulator -- --host 192.168.1.50`):

- [ ] Los tres servicios quedan `healthy` con `docker compose up -d`.
- [ ] `/health` muestra paquetes recibidos y procesados, sin descartes.
- [ ] El dashboard se ve en vivo por LAN (y por Tailscale si lo usas), en teléfono y tablet.
- [ ] `docker compose down` y `up` conservan las sesiones.
- [ ] Un juego real en la PC o consola se ve en el dashboard.
