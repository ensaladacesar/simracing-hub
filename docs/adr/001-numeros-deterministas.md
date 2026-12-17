# ADR-001: números deterministas, explicación con LLM

## Estado

Aceptado.

## Contexto

El ingeniero de pista con IA (ver [plan](../ai-engineer/plan.md)) necesita decirle
a un piloto en qué curvas pierde tiempo y por qué. Esos consejos tienen que ser
verificables, porque sobre eso se construyen las evals de fidelidad (etapa 6.2) y
la confianza de cualquiera que use el proyecto para mejorar de verdad, no solo
para recibir texto que suena razonable.

Un LLM es bueno explicando en lenguaje natural y malo haciendo aritmética o
siguiendo reglas exactas de forma consistente sobre miles de muestras a 20 Hz.

## Decisión

La detección de curvas, la comparación de vueltas y el cálculo de todo delta
(tiempo, velocidad, punto de frenada) se implementan como funciones
deterministas, con tests, en código normal (`packages/analysis`, etapa 2 del
plan). El LLM nunca ve las muestras crudas ni calcula un número: recibe el
resumen estructurado que ya produjo ese código, y su único trabajo es priorizar,
explicar y redactar en español claro.

Cada frase del consejo final debe poder rastrearse hasta un valor que salió de
una herramienta, no del modelo. Esto se refuerza con un esquema de salida
validado (zod, etapa 4) y con la eval de fidelidad en CI (etapa 6.2).

## Alternativas descartadas

- **Que el LLM lea las muestras crudas de la vuelta.** Más simple de implementar
  al inicio, pero el modelo tendría que hacer la aritmética de comparación él
  mismo, de forma no determinista y no verificable. Un mismo input podría dar
  números distintos en dos llamadas, y no habría contra qué comparar un "dato
  inventado" en la eval de fidelidad — el fallo y el acierto se verían igual.
- **Modelo híbrido: el LLM calcula y el código solo valida rangos razonables.**
  Descartada por la misma razón: validar que un número "parece razonable" no es
  lo mismo que saber que es el número correcto, y no sirve de ground truth para
  el set dorado del simulador (etapa 3).

## Consecuencias

- Cada funcionalidad nueva que agregue un dato al consejo (ej. temperatura de
  neumáticos, ángulo de deslizamiento) necesita primero una función determinista
  con test, antes de que el LLM pueda mencionarla.
- El adaptador de LLM (etapa 4) se diseña desde el inicio para recibir un resumen
  estructurado, no telemetría cruda — esto limita cuánto contexto necesita enviar
  el modelo y por lo tanto el costo por debrief.
- La eval de fidelidad (etapa 6.2) es posible precisamente porque cada número
  mencionado tiene una fuente de verdad única y determinista contra la cual
  comparar.
- Si en el futuro se quisiera que el modelo detecte patrones que el código
  determinista no anticipó (ej. un estilo de conducción inusual), esa detección
  tendría que convertirse primero en una función determinista propia, no en una
  excepción a esta regla.
