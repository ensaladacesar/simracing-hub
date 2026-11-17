# Plan: usuarios, configuración, acceso compartido y modelo de datos

Aprobado el 2026-11-17. Complementa a [PLAN.md](PLAN.md).

## Decisiones

1. **Base de datos:** solo PostgreSQL. TimescaleDB para las muestras y `JSONB` para documentos (configuración, setups, eventos). Sin MongoDB.
2. **Registro:** solo por invitación. El primer usuario es admin. Cualquier usuario puede invitar compartiendo acceso; el admin puede desactivarlo o crear cuentas directamente.
3. **Dueño de las sesiones:** por equipo (IP de origen del UDP), con un botón "Estoy manejando".
4. **Privacidad:** todo es privado por defecto. Se comparte con permisos `live`, `stats` y `history`, en una sola dirección y revocables, además de sesiones sueltas.
5. **Invitaciones sin correo:** por enlace por ahora; email cuando haya SMTP.
6. **Recuperar contraseña:** por el admin o por comando.
7. **Cloudflare Access:** se mantiene delante del túnel, además del login de la app.
8. **Servidor HTTP:** `ingest` pasa a Fastify con validación `zod`. UDP y WebSocket no cambian.
9. **Retención:** guardar todo y comprimir las muestras de más de 7 días.

## Autenticación

- Contraseñas con Argon2id (`@node-rs/argon2`).
- Sesiones en el servidor: token aleatorio en una cookie `httpOnly` y `SameSite=Lax` (`Secure` cuando la petición llega por HTTPS). En la base solo se guarda el hash del token. Duran 30 días y se renuevan con el uso.
- El WebSocket valida la misma cookie al conectarse.
- Límite de intentos de login por IP y por email; comprobación de `Origin` y solo JSON en las peticiones que modifican datos; errores que no revelan si un email existe.
- Sin base de datos (desarrollo sin `DATABASE_URL`) la autenticación queda desactivada y se avisa en el log.

## Acceso compartido

| Permiso | Qué ve el otro usuario |
|---|---|
| `live` | Si estás manejando y tu telemetría en vivo |
| `stats` | Estadísticas generales y récords |
| `history` | Detalle de sesiones y vueltas, y comparación de vueltas |

- Invitación por email con los permisos elegidos. Si el destinatario tiene cuenta, la acepta en la app; si no, recibe un enlace para registrarse.
- Una única función `canView(viewer, owner, permiso)` decide el acceso, tanto en la API REST como en el WebSocket.
- El WebSocket solo envía a cada cliente sus frames y los de quienes le compartieron `live`. Un mensaje `presence` alimenta la lista de quién está manejando.

## Modelo de datos

| Tabla | Contenido |
|---|---|
| `users` | email (único), hash de contraseña, nombre, rol, fechas |
| `auth_sessions` | hash del token, usuario, expiración, IP y navegador |
| `user_settings` | usuario y documento `JSONB` versionado: unidades, widgets por juego, luces de cambio, rangos de neumáticos, tema, idioma |
| `rigs` | nombre, IP de origen, usuario por defecto, conductor activo |
| `user_shares` | dueño, destinatario, permisos, fechas de aceptación y revocación |
| `share_invitations` | quien invita, email, permisos, hash del token, estado, expiración |
| `session_shares` | sesión y destinatario |
| `tracks`, `cars` | catálogo por juego (id del juego, nombre y datos); se crean al ver un id nuevo |
| `sessions` (ampliada) | + usuario, equipo, pista, auto, tipo de sesión, clima, resultado, notas y etiquetas |
| `laps` (ampliada) | + sectores, validez, velocidad máxima y media, G máxima, combustible, neumáticos, boxes, posición |
| `samples` | hypertable actual, con compresión pasados 7 días |
| `session_events` | eventos del juego en `JSONB` (penalizaciones, banderas, choques) |
| `car_setups` | setups por usuario, auto y pista en `JSONB` |
| `reference_laps` | vuelta de referencia para comparar |

Vistas derivadas: récords personales por juego, pista y auto (con vuelta teórica), estadísticas de uso y agregados a 1 Hz.

## Etapas

1. **Fastify y autenticación básica:** usuarios, sesiones, login y logout, primer admin, API y WebSocket protegidos, pantalla de login y restablecimiento de contraseña por comando.
2. **Configuración de usuario:** documento validado, página de configuración (con cambio de contraseña) y unidades en los widgets.
3. **Equipos y dueño de las sesiones:** IP de origen, rigs, "Estoy manejando", historial propio.
4. **Compartir e invitaciones:** permisos, enlaces, filtrado del WebSocket, presencia, selector "Ver a".
5. **Catálogo y datos ampliados:** pistas, autos, tipo de sesión, métricas por vuelta, eventos y compresión.
6. **Estadísticas y récords**, conectado con la fase 11 del plan general.
