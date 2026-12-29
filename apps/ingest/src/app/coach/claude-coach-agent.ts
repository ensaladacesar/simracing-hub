import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { TelemetryStore } from '../db/store';
import {
  proposedPlanSchema,
  type CoachAgent,
  type CoachRequest,
  type CoachResponse,
  type ProposedPlan,
} from './coach-agent';
import { createCoachTools } from './coach-tools';

export interface ClaudeCoachAgentOptions {
  apiKey: string;
  model?: string;
  maxOutputTokens?: number;
  timeoutMs?: number;
  store: TelemetryStore;
}

export const DEFAULT_COACH_MODEL = 'claude-sonnet-5-5';
const DEFAULT_MAX_OUTPUT_TOKENS = 2000;
/** Bounds the whole multi-turn loop, not just one request. */
const DEFAULT_TIMEOUT_MS = 120_000;
/** Exploration tool calls plus the final `propose_practice_plan` call. */
const MAX_ITERATIONS = 10;

const SYSTEM_PROMPT = `Eres un ingeniero de carreras con memoria de las vueltas anteriores de este piloto.
Usa las herramientas disponibles para explorar sus sesiones recientes en el circuito indicado, comparar
su vuelta contra la de referencia, revisar sus propias curvas y consultar lo que ya sabes de él en ese
circuito. Con esa información, decide en qué 1 a 5 curvas debería enfocarse en su próxima sesión y por
qué. Cuando tengas suficiente información, llama a propose_practice_plan exactamente una vez con tu
conclusión — no respondas con texto, termina siempre llamando a esa herramienta. No la llames sin antes
haber revisado al menos la comparación de la vuelta contra la de referencia.`;

/** Claude API implementation of `CoachAgent`, using the beta Tool Runner. */
export class ClaudeCoachAgent implements CoachAgent {
  readonly model: string;
  private readonly client: Anthropic;
  private readonly store: TelemetryStore;
  private readonly maxOutputTokens: number;
  private readonly timeoutMs: number;

  constructor(options: ClaudeCoachAgentOptions) {
    this.model = options.model ?? DEFAULT_COACH_MODEL;
    this.maxOutputTokens = options.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.store = options.store;
    this.client = new Anthropic({ apiKey: options.apiKey });
  }

  async proposePlan(request: CoachRequest): Promise<CoachResponse> {
    let proposed: ProposedPlan | null = null;

    const proposePracticePlan = betaZodTool({
      name: 'propose_practice_plan',
      description:
        'Records the final practice plan for this driver. Call this exactly once, after exploring their data, to finish.',
      inputSchema: proposedPlanSchema,
      run: (plan) => {
        proposed = plan;
        return 'plan recorded';
      },
    });

    const runner = this.client.beta.messages.toolRunner(
      {
        model: this.model,
        max_tokens: this.maxOutputTokens,
        max_iterations: MAX_ITERATIONS,
        system: SYSTEM_PROMPT,
        tools: [...createCoachTools(this.store, request.userId), proposePracticePlan],
        messages: [
          {
            role: 'user',
            content: `El piloto con userId "${request.userId}" acaba de terminar la sesión "${request.sessionId}" en el circuito "${request.trackId}". Propón su plan de práctica.`,
          },
        ],
      },
      // The tool runner's request options take `signal`, not `timeout`
      // (unlike a single messages.create() call): an abort signal bounds
      // the whole multi-turn loop, not just one HTTP request.
      { signal: AbortSignal.timeout(this.timeoutMs) },
    );

    // Iterate instead of runUntilDone(): usage accumulates per turn, and
    // runUntilDone()'s final message alone would undercount a multi-turn
    // tool loop's actual cost.
    let inputTokens = 0;
    let outputTokens = 0;
    for await (const message of runner) {
      inputTokens += message.usage.input_tokens;
      outputTokens += message.usage.output_tokens;
    }

    if (!proposed) {
      throw new Error('coach agent finished without proposing a practice plan');
    }
    return { plan: proposed, usage: { inputTokens, outputTokens } };
  }
}
