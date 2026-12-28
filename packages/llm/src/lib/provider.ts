import { z } from 'zod';

/** One corner's own-vs-reference deltas, already computed by the caller. */
export interface DebriefCornerInput {
  cornerIndex: number;
  direction: 'left' | 'right';
  /** Positive: time lost in this corner relative to the reference lap. */
  timeDeltaS: number;
  /** Own brake point minus reference's, in metres; null if either is missing. */
  brakePointDeltaM: number | null;
  minSpeedDeltaMps: number;
  exitSpeedDeltaMps: number;
}

export interface DebriefRequest {
  trackId?: string;
  deltaTotalS: number;
  /** Worst corners first; the caller decides how many to include. */
  corners: DebriefCornerInput[];
}

export const debriefTipSchema = z.object({
  cornerIndex: z.number().int(),
  metric: z.enum(['brakePoint', 'minSpeed', 'exitSpeed']),
  ownValue: z.number(),
  referenceValue: z.number(),
  /** Short, actionable, in Spanish. */
  action: z.string().min(1).max(240),
});

export const debriefResultSchema = z.object({
  /** One or two sentences in Spanish summarizing the lap. */
  summary: z.string().min(1).max(600),
  tips: z.array(debriefTipSchema).max(3),
});

export type DebriefTip = z.infer<typeof debriefTipSchema>;
export type DebriefResult = z.infer<typeof debriefResultSchema>;

export interface DebriefUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface DebriefResponse {
  result: DebriefResult;
  usage: DebriefUsage;
}

/** Common interface for any LLM backend that can turn corner deltas into coaching tips. */
export interface LlmProvider {
  readonly model: string;
  generateDebrief(request: DebriefRequest): Promise<DebriefResponse>;
}

/** $ per million tokens. Only the models this app is configured to use. */
const PRICING_USD_PER_MTOK: Record<string, { input: number; output: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-opus-5-5': { input: 4, output: 20 },
};
const DEFAULT_PRICING = PRICING_USD_PER_MTOK['claude-sonnet-5-5'];

/** Estimated $ cost of one call; falls back to Sonnet 5.5 rates for an unlisted model. */
export function estimateCostUsd(model: string, usage: DebriefUsage): number {
  const pricing = PRICING_USD_PER_MTOK[model] ?? DEFAULT_PRICING;
  return (
    (usage.inputTokens * pricing.input + usage.outputTokens * pricing.output) /
    1_000_000
  );
}
