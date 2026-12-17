# Brief del cliente: ingeniero de pista con IA

Estado: borrador. La sección de entrevistas está pendiente — necesita
conversaciones reales con sim racers, no se puede completar por escritorio.

## Perfil del piloto (hipótesis inicial, a validar con las entrevistas)

Piloto amateur de sim racing, 5 a 10 horas por semana, compite en ligas
informales o solo contra su propio tiempo. Sabe que existe telemetría (la ve en
el HUD del juego o en herramientas de terceros) pero no sabe leer un gráfico de
canales y traducirlo en "qué cambiar en la próxima vuelta". Quiere bajar tiempos
de forma concreta, no una explicación teórica de física del automóvil.

Esta hipótesis es el punto de partida de las entrevistas, no su resultado — se
espera que cambie después de hablar con 5 personas reales.

## El problema

Hoy, un piloto amateur que termina una sesión tiene dos opciones: mirar un
gráfico de telemetría que no sabe interpretar, o adivinar por sensación qué
mejorar. No existe, en el espacio de herramientas self-hosted, algo que le diga
en lenguaje simple "en la curva 3 frenaste 15 metros tarde, eso te costó 0.4 s" y
que además verifique, en las siguientes vueltas, si el consejo funcionó.

## Guía de entrevista (5 sim racers — Discord de tu liga, r/simracing, amigos)

Preguntas sugeridas, en orden, dejando espacio para que la conversación se
desvíe si aparece algo más interesante:

1. ¿Qué juego(s) corres y cuánto tiempo le dedicas a la semana?
2. ¿Usas telemetría hoy? ¿Cuál (HUD del juego, MoTeC, una app, nada)?
3. Muéstrame el último gráfico de telemetría que viste. ¿Qué entendiste de él sin
   ayuda?
4. Cuéntame de un consejo de manejo que alguien te dio (un amigo, un video, un
   coach) que de verdad te sirvió para bajar tiempo. ¿Por qué ese sí funcionó?
5. ¿Alguna vez un consejo de telemetría o de un coach resultó ser falso o no
   aplicable a tu caso? ¿Cómo te diste cuenta?
6. Si una herramienta te dijera, después de cada sesión, en qué 2-3 curvas
   perdiste más tiempo y por qué, ¿la usarías? ¿Qué te haría confiar en ella?
7. ¿Pagarías por algo así? ¿Cuánto, y por qué esa cifra? (si la respuesta es "no
   pagaría", preguntar por qué no, es tan útil como un sí)
8. ¿Te preocupa que tus datos de sesión salgan de tu PC/red? (relevante para la
   etapa 4: adaptador local vs. API)

Registrar, por persona: juego(s), nivel de experiencia, si usa telemetría hoy, la
cita más útil de la entrevista, y si pagaría o no.

## Métricas de éxito (borrador con umbral — ajustar después de las entrevistas)

| Métrica | Umbral propuesto | Por qué este umbral |
|---|---|---|
| Mejora de tiempo en la curva señalada | Mediana > 0 s con intervalo de confianza que no cruce 0, en al menos 10 sesiones de prueba | Es la métrica que importa de verdad (etapa 6.3); un umbral laxo porque la señal es ruidosa por diseño |
| % de consejos verificables contra datos (fidelidad) | ≥ 95% | Es la métrica barata y automatizable (etapa 6.2) — el umbral debe ser alto porque un dato inventado rompe la confianza inmediatamente |
| Costo por debrief | < $0.05 USD con API, o $0 con modelo local | Tiene que ser viable para un proyecto self-hosted sin monetización |
| Latencia del debrief | < 10 s | Es un resumen post-sesión, no una respuesta en tiempo real; no necesita ser instantáneo pero sí no sentirse roto |
| Precisión diagnóstica en el set dorado | ≥ 80% de las fallas inyectadas detectadas en la curva correcta | Umbral alcanzable con un modelo razonable; sirve de gate en CI (etapa 6.2) sin ser imposible de cumplir |

Estos umbrales son un punto de partida para que las entrevistas los confirmen o
los corrijan — en particular el de "¿pagarías?" y el de confianza (pregunta 6)
pueden cambiar todo el umbral de fidelidad si la gente resulta más o menos
exigente de lo esperado.

## Pendiente

- [ ] Hacer las 5 entrevistas y completar la tabla de registro de arriba.
- [ ] Revisar y ajustar los umbrales de la tabla de métricas con lo que se
      escuche.
- [ ] Decidir, con esas respuestas, si el adaptador local (Ollama) es
      imprescindible desde el principio o puede esperar a después del prototipo
      (afecta el orden de la etapa 4).
