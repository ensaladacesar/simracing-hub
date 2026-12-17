# Ingeniero de pista con IA para simracing-hub

Plan que convierte la ruta de aprendizaje de Forward Deployed Engineer (FDE) en una
funcionalidad real dentro de simracing-hub: un agente que analiza tu telemetría,
señala en qué curvas pierdes tiempo y por qué, y mide si el consejo funcionó.

Este documento ordena los pasos por **dependencia**, no por calendario. Cada etapa
se empieza cuando la anterior que la bloquea está lista, no en una fecha fija. Cada
etapa trae dos partes: qué se construye, y qué concepto de IA aplicada está
practicando esa construcción (la parte teórica no es un aparte, es la razón de ser
de cada etapa).

## Principio de diseño

Los números los calcula el código, no el modelo. La detección de curvas, la
comparación de vueltas y el delta por distancia son funciones deterministas con
tests. El agente solo elige qué herramientas llamar, prioriza y explica. Así cada
frase del consejo se puede verificar contra datos, y eso es lo que hace posibles
las evals.

> **Teoría — por qué esto importa:** es la separación entre *generación* y
> *verificación* que distingue un producto de IA confiable de una demo. Un LLM es
> bueno explicando y malo haciendo aritmética o siguiendo reglas exactas de forma
> consistente. Si el modelo calculara los deltas, cada consejo sería no verificable
> y las evals de fidelidad (etapa 6) no tendrían contra qué comparar. Esta decisión
> va en `docs/adr/001-numeros-deterministas.md` antes de escribir una sola línea de
> integración con un LLM, porque cambia el diseño de cada componente posterior.

## Qué hay hoy en el repo (verificado en el código, no solo en los docs)

- Tablas `sessions`, `laps` y `samples` (hypertable) con `lap_distance_m`,
  `pos_x/y/z`, pedales, G, marcha y temperaturas.
- API REST con `GET /api/sessions/:id/laps/:lap/samples`.
- La fase 11 de `docs/PLAN.md` (comparación de vueltas, delta por distancia y mapa
  de pista) todavía no existe — es la base de todo lo demás, así que es la primera
  etapa de construcción.
- `docs/plan-users.md` ya decidió "solo PostgreSQL" y prevé `reference_laps` y
  `car_setups`. Encaja con usar `pgvector` para el RAG en vez de otra base.
- El simulador (`tools/simulator`) no tiene todavía flags de inyección de fallas.
- No hay código de LLM todavía: se empieza limpio, sin nada que migrar.

## Orden de las etapas

```
1. Discovery ─────────────────────────────┐
                                           ▼
2. Cimientos deterministas (fase 11) ──► 3. Inyección de fallas (paralelo posible)
      │                                   │
      ▼                                   │
4. Adaptador LLM + debrief                │
      │                                   │
      ▼                                   │
5. Agente (tool calling + memoria) ◄───────┘ (necesita datos deterministas y fallas conocidas)
      │
      ▼
6. Evals (diagnóstico, fidelidad, resultado real)
      │
      ▼
7. RAG de setups + observabilidad
      │
      ▼
8. Deploy, MCP, caso de estudio

Comunidad (formato de export, plugins) ── puede arrancar en paralelo después de la etapa 2
```

---

### Etapa 1 — Discovery con clientes reales

Lo primero, porque todo lo demás depende de saber qué consejo le sirve a un piloto
real y cómo medir si funcionó.

- Brief del cliente como si fueras FDE: "Piloto amateur de 5 a 10 h por semana,
  quiere bajar tiempos y no sabe leer telemetría".
- 5 entrevistas a sim racers (Discord de tu liga, r/simracing, amigos): qué
  herramientas usan, qué entienden de un gráfico de telemetría, qué consejo les
  sirvió alguna vez, cuánto pagarían.
- Definir métricas con umbral: mejora de tiempo en la curva señalada, % de
  consejos verificables contra datos, costo por debrief, latencia.
- Empezar ya a reclutar voluntarios para la etapa 6.3 (mejora real) — es la parte
  del plan con menos control sobre el calendario, porque necesita varias sesiones
  por persona antes de dar señal. Cuanto antes se abra la convocatoria, menos
  bloquea al final.
- **ADR-001**: números deterministas, explicación con LLM (alternativas
  descartadas: que el LLM lea las muestras crudas; consecuencias de la decisión).

> **Teoría:** esto es *customer discovery*, no una lista de features. La pregunta
> no es "qué puedo construir" sino "qué decisión cambia el comportamiento del
> piloto". Las métricas con umbral definidas aquí son las que luego hacen de gate
> en CI (etapa 6.2) — sin esto, las evals no tienen contra qué comparar "bien" o
> "mal".

**Entregables:** `docs/ai-engineer/brief.md`, `docs/adr/001-numeros-deterministas.md`.

---

### Etapa 2 — Cimientos deterministas (cierra la fase 11)

Bloquea casi todo lo siguiente: sin esto no hay datos estructurados que explicar.
Conviene dividirla en dos partes que se pueden entregar por separado:

**2a. Backend con tests (sin UI todavía)**
- Segmentación de curvas por pista: detectar curvas desde velocidad mínima, ángulo
  de dirección y G lateral sobre `lap_distance_m`; guardar el mapa por `track_id`.
- Comparación de vueltas por distancia: paquete nuevo `packages/analysis` y
  endpoint `GET /api/sessions/:id/laps/:lap/compare?ref=...` con delta acumulado y
  métricas por curva (punto de frenada, velocidad mínima, velocidad de salida,
  tiempo).
- Vuelta de referencia: tabla `reference_laps` (ya prevista en
  `docs/plan-users.md`), marcar la mejor vuelta o importar una.

**2b. Vista en el dashboard**
- Gráfica de delta y mapa de pista coloreado por ganancia/pérdida. Esto ya es útil
  sin nada de IA — es un buen punto para parar si el tiempo aprieta, porque entrega
  valor por sí solo.

> **Teoría:** este es el "feature engineering" del que depende toda IA aplicada a
> series temporales. Un LLM no puede ver 20 Hz de posición y pedales y sacar algo
> útil sin que antes alguien lo convierta en "curva 3: frenaste 15 m tarde,
> perdiste 0.4 s". La calidad del dato estructurado pone un techo a la calidad de
> cualquier explicación que venga después, sin importar qué tan bueno sea el
> modelo.

**Entregables:** issues 3, 4 y 5 del plan original de issues (sin cambios en su
contenido, solo en el orden en que se ejecutan).

---

### Etapa 3 — Inyección de fallas en el simulador

Puede arrancar en paralelo con la 2b (no depende de la UI, solo necesita que el
simulador y el formato de muestras existan, que ya es el caso). Se hace pronto
porque el set dorado de la etapa 6.1 depende de esto, y conviene no dejarlo para el
final.

- Flags como `--fault late-brake:corner=3:meters=15` para generar vueltas con
  errores conocidos (frenar tarde, salir con poco acelerador, marcha equivocada).
- Tests que verifican que la falla aparece en las muestras en la curva indicada.

> **Teoría:** esto es lo que le da "ground truth" al proyecto — la respuesta
> correcta se conoce de antemano porque la generaste tú. Es la diferencia entre
> una demo donde "parece que funciona" y un sistema donde se puede medir precisión
> y recall de verdad. Pocos proyectos de portafolio tienen esto porque normalmente
> no se controla la fuente de los datos.

**Entregable:** issue 10 (etiquetado `good first issue`).

---

### Etapa 4 — Adaptador de proveedor LLM + debrief

Depende de la etapa 2a (necesita datos estructurados que resumir).

- Interfaz común para Claude por API y modelos locales (Ollama) — el proyecto es
  self-hosted y habrá usuarios que no quieran mandar datos fuera. Configurada por
  variables de entorno, desactivada si no hay configuración (la app debe arrancar
  igual sin IA).
- Definir aquí mismo — no después — el presupuesto de tokens, el límite de costo
  por debrief y el timeout. Si se deja para la etapa 5 (agente), hay que rediseñar
  el adaptador.
- Endpoint `POST /api/sessions/:id/debrief`: resumen estructurado (top 3 curvas con
  más pérdida, con sus números) que el LLM explica en español claro.
- Salida validada por esquema (zod): cada consejo lleva curva, métrica, valor
  propio, valor de referencia y acción sugerida.

> **Teoría:** esto es *structured output* / salida validada por esquema, la
> técnica que hace posible automatizar la eval de fidelidad en la etapa 6.2 — si
> la salida del modelo no tiene una forma fija, no hay manera barata de verificar
> en CI que cada número mencionado existe de verdad en los datos.

**Entregables:** issues 6 y 7.

---

### Etapa 5 — Agente con tool calling, memoria y aprobación humana

Depende de la etapa 4 (usa el mismo adaptador) y se beneficia de la etapa 3 (las
fallas conocidas ayudan a probar el agente antes de llegar a las evals formales).

- Herramientas: `list_sessions`, `get_lap_summary`, `compare_laps`,
  `get_corner_stats`, `get_driver_profile`.
- Memoria del piloto en JSONB: errores recurrentes, consejos ya dados y si
  funcionaron.
- Aprobación humana: el agente propone un plan de práctica ("siguiente stint:
  enfócate en la curva 3 y la 7") y el piloto lo acepta o edita antes de que quede
  como objetivo de la siguiente sesión.
- Límites ya definidos en la etapa 4 (llamadas a herramientas, timeout, tokens) se
  aplican aquí al bucle del agente.

> **Teoría:** este es el patrón *agente con tool calling y human-in-the-loop* — el
> modelo no actúa directamente sobre el plan de práctica del piloto, solo lo
> propone. Es la diferencia entre "agente autónomo" (que decide y ejecuta) y
> "agente con aprobación" (que decide y pide confirmación), una distinción de
> diseño más que de capacidad del modelo, y la que mitiga el riesgo de un consejo
> que suena bien pero es falso.

**Entregables:** issues 8 y 9.

---

### Etapa 6 — Evals

Depende de las etapas 2, 3, 4 y 5 (necesita datos, fallas conocidas, debriefs y
agente ya funcionando). Es el corazón del portafolio: tres niveles con objetivos
distintos.

**6.1 — Precisión diagnóstica con set dorado**
- 50 casos generados con la etapa 3 y un runner (`nx run ai-evals:run`) que reporta
  precisión, recall, costo y latencia de al menos dos modelos comparados.

**6.2 — Fidelidad (gate en CI)**
- Cada número que el agente menciona se compara contra el resultado de las
  herramientas; un dato inventado cuenta como fallo.
- Se complementa con un juez LLM para claridad y accionabilidad, calibrado con 30
  ejemplos etiquetados a mano.
- El job de CI falla si la precisión o la fidelidad bajan del umbral acordado en
  la etapa 1.

**6.3 — Mejora real**
- Con los voluntarios reclutados desde la etapa 1: comparar el tiempo en curvas
  señaladas antes y después del consejo, contra curvas control no señaladas.
- Es ruidoso; se reporta con intervalos de confianza, siendo honesto con el tamaño
  de muestra.

> **Teoría:** son tres preguntas distintas que se suelen confundir en proyectos de
> IA — "¿el modelo encuentra el problema correcto?" (6.1, precisión/recall contra
> ground truth), "¿lo que dice es verdad?" (6.2, fidelidad / groundedness, barata y
> automatizable, por eso va en CI) y "¿cambia el resultado real?" (6.3, el único
> nivel que mide impacto, pero el más lento y ruidoso). Un sistema puede ser fiel
> y preciso y aun así no mover la aguja — por eso no basta con quedarse en 6.1 y
> 6.2 si el objetivo final es que el piloto baje tiempos.

**Entregables:** issues 11, 12 y 13.

---

### Etapa 7 — RAG de setups y observabilidad

Depende de la etapa 4 (mismo adaptador de LLM) pero no de la 5 ni la 6 — puede
adelantarse si el reclutamiento de voluntarios (6.3) todavía no dio suficientes
sesiones.

- Base de conocimiento con guías de setup redistribuibles (propias o con licencia
  abierta), troceadas y en `pgvector` dentro del mismo Postgres.
- "¿Cómo arreglo el subviraje a la salida de curva lenta?" responde con citas y
  cruza con los datos del piloto (por ejemplo, ángulo de deslizamiento delantero en
  esas curvas).
- Eval de retrieval: 40 preguntas con el pasaje correcto, midiendo recall@5.
- Observabilidad: cada debrief guarda traza de herramientas llamadas, tokens,
  costo y latencia, visible en una página de admin.

> **Teoría:** *retrieval-augmented generation* — el modelo no "sabe" setups de
> memoria, los busca en una base controlada por ti y cita la fuente. El recall@5
> mide si la búsqueda encuentra el pasaje correcto antes de que el modelo lo use;
> si el retrieval falla, ningún prompt lo arregla. La observabilidad (trazas,
> costo, latencia) es lo que convierte "funciona en mi máquina" en algo operable:
> sin esto no se puede saber cuánto cuesta servir esto a usuarios reales.

**Riesgo a vigilar:** derechos de autor de las guías — solo fuentes propias o con
licencia que permita redistribución. Si no aparece contenido suficiente, un plan
B razonable es escribir 3-4 guías propias para no bloquear la etapa.

**Entregables:** issues 14 y 15.

---

### Etapa 8 — Deploy, MCP y caso de estudio

Depende de que al menos las etapas 4-6 estén maduras (no tiene sentido exponer un
servidor MCP de un agente que aún no pasa sus propias evals).

- Perfil `ai` en Docker Compose para que la IA sea opcional y el proyecto siga
  funcionando sin ella (`docker compose --profile ai up`).
- Servidor MCP que expone las herramientas de telemetría con la misma
  autenticación de la app — cualquier cliente MCP puede preguntar "¿dónde perdí
  tiempo ayer en Monza?".
- Caso de estudio en el portafolio: problema, entrevistas, decisiones (ADRs),
  resultados de evals con números, costo por debrief y qué no funcionó.
- No incluye hacer público el repo ni el release — eso ya está resuelto aparte.

> **Teoría:** exponer las herramientas por MCP en vez de una API a medida practica
> el patrón de interoperabilidad entre agentes — cualquier cliente que hable el
> protocolo (no solo el tuyo) puede usar las mismas herramientas con la misma
> autenticación. El caso de estudio es, en sí mismo, la demostración de que los
> números del punto 6 no son anecdóticos.

**Entregables:** issues 16 y 17.

---

### En paralelo, después de la etapa 2 — Comunidad y plugins

No bloquea ni bloquean nada del camino principal, así que se pueden tomar cuando
haya tiempo libre entre etapas:

- Interfaz de plugin documentada para parsers y formato abierto de export de
  vueltas (JSON con esquema versionado), para comparar vueltas entre herramientas.
- iRacing, ACC y Assetto Corsa usan memoria compartida, no UDP —
  `docs/acr-research.md` ya propone un agente en la PC que reenvía por UDP; puede
  ser un proyecto aparte para contribuidores de Windows.
- Etiquetar issues como `good first issue` y `help wanted`, compartir el debrief en
  video en comunidades de simracing para conseguir testers de la eval 6.3.

**Entregable:** issue 18.

---

## Spec-driven, en versión ligera

Regla ya documentada en [`CONTRIBUTING.md`](../../CONTRIBUTING.md): los issues
etiquetados `good first issue` o `help wanted` (10, 16 y 18 de este plan) exigen
una spec corta como comentario en el issue — entradas/salidas o el contrato
exacto que toca, al menos dos casos límite, y qué queda fuera de alcance —
aprobada por el mantenedor antes de abrir el PR.

No aplica a los issues que resuelves tú directamente: ahí el criterio de
aceptación de una línea que ya trae cada issue es suficiente, y una spec formal
sería fricción sin beneficio en un proyecto de un solo mantenedor. El valor de
spec-driven crece con el número de colaboradores que no pueden simplemente
preguntarte — por eso la regla se activa justo en el borde de ese grupo.

---

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Consejos que suenan bien pero son falsos | Números solo desde herramientas (etapa 2) y eval de fidelidad en CI (etapa 6.2) |
| Ruido en la métrica de mejora real | Curvas control, varias sesiones e intervalos de confianza (etapa 6.3); no prometer más de lo que muestran los datos |
| Costo de API para usuarios self-hosted | Modelo local como opción, presupuesto por debrief y resúmenes compactos antes de llamar al LLM (definido en la etapa 4) |
| Derechos de autor de guías de setup | Solo fuentes propias o con licencia que permita redistribución (etapa 7) |
| Alcance excesivo | La etapa 2 ya es valiosa por sí sola; cada etapa deja algo usable |
| Reclutamiento de voluntarios tarde | Arranca en la etapa 1, en paralelo con las entrevistas, no se espera a la etapa 6 |

## Issues propuestos

Mismo contenido que antes, sin cambios de alcance — solo se reordena cuándo se
abren, siguiendo las etapas de arriba en vez de un número de semana. Etiquetas
sugeridas: `ai-engineer`, `analysis`, `evals`, `rag`, `docs`, `good first issue`.

Redactados para aprobación; no están creados en GitHub todavía.
