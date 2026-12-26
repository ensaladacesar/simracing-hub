import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import {
  debriefResultSchema,
  type DebriefRequest,
  type DebriefResponse,
  type LlmProvider,
} from './provider';

export interface ClaudeProviderOptions {
  apiKey: string;
  model?: string;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export const DEFAULT_CLAUDE_MODEL = 'claude-sonnet-5-5';
const DEFAULT_MAX_OUTPUT_TOKENS = 800;
const DEFAULT_TIMEOUT_MS = 20_000;

const SYSTEM_PROMPT = `Eres un ingeniero de carreras. Recibes, en JSON, las diferencias por curva
entre una vuelta y una vuelta de referencia en el mismo circuito (tiempos en segundos,
distancias en metros, velocidades en m/s; un valor positivo en timeDeltaS significa que
se perdió tiempo en esa curva). Responde solo con el resumen y hasta 3 consejos accionables,
en español, para las curvas donde más tiempo se perdió. Sé concreto y breve.`;

/** Claude API implementation of `LlmProvider`. */
export class ClaudeProvider implements LlmProvider {
  readonly model: string;
  private readonly client: Anthropic;
  private readonly maxOutputTokens: number;
  private readonly timeoutMs: number;

  constructor(options: ClaudeProviderOptions) {
    this.model = options.model ?? DEFAULT_CLAUDE_MODEL;
    this.maxOutputTokens = options.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.client = new Anthropic({ apiKey: options.apiKey });
  }

  async generateDebrief(request: DebriefRequest): Promise<DebriefResponse> {
    const response = await this.client.messages.parse(
      {
        model: this.model,
        max_tokens: this.maxOutputTokens,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: JSON.stringify(request) }],
        output_config: { format: zodOutputFormat(debriefResultSchema) },
      },
      { timeout: this.timeoutMs },
    );
    return {
      result: debriefResultSchema.parse(response.parsed_output),
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
    };
  }
}
