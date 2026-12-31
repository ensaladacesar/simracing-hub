import type { TelemetryStore } from '../db/store';
import type { CoachAgent, CoachUsage } from '../coach/coach-agent';
import { ClaudeCoachAgent } from '../coach/claude-coach-agent';
import { buildGoldenSet, type GoldenCase } from './golden-set';

/** $ per million tokens. Keep in sync with `docs/ai-engineer/plan.md`'s model choices. */
const MODEL_PRICING_PER_MTOK: Record<string, { input: number; output: number }> = {
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};

function costUsd(model: string, usage: CoachUsage): number {
  const pricing = MODEL_PRICING_PER_MTOK[model];
  if (!pricing) {
    throw new Error(
      `no pricing configured for model "${model}" — add it to MODEL_PRICING_PER_MTOK`,
    );
  }
  return (
    (usage.inputTokens / 1_000_000) * pricing.input +
    (usage.outputTokens / 1_000_000) * pricing.output
  );
}

export interface CaseResult {
  trackId: string;
  faultCorner: number;
  proposedCorners: number[];
  /** The agent's focus list included the corner with the known fault. */
  hit: boolean;
  costUsd: number;
  latencyMs: number;
  error?: string;
}

export interface ModelReport {
  model: string;
  results: CaseResult[];
  /** Fraction of cases where the known fault's corner was flagged. */
  recall: number;
  /** Fraction of all flagged corners, across every case, that were the real fault. */
  precision: number;
  avgCostUsd: number;
  avgLatencyMs: number;
  totalCostUsd: number;
}

export interface RunEvalOptions {
  models: string[];
  /** Required unless every model resolves through `buildAgent`. */
  apiKey?: string;
  caseCount?: number;
  /** Override agent construction — tests inject a fake agent here instead of calling the real API. */
  buildAgent?: (model: string, store: TelemetryStore) => CoachAgent;
  cases?: GoldenCase[];
}

async function runCase(
  model: string,
  c: GoldenCase,
  buildAgent: (model: string, store: TelemetryStore) => CoachAgent,
): Promise<CaseResult> {
  const agent = buildAgent(model, c.store);
  const start = Date.now();
  try {
    const response = await agent.proposePlan({
      userId: c.userId,
      trackId: c.trackId,
      sessionId: c.sessionId,
    });
    const proposedCorners = response.plan.focus.map((f) => f.cornerIndex);
    return {
      trackId: c.trackId,
      faultCorner: c.faultCorner,
      proposedCorners,
      hit: proposedCorners.includes(c.faultCorner),
      costUsd: costUsd(model, response.usage),
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      trackId: c.trackId,
      faultCorner: c.faultCorner,
      proposedCorners: [],
      hit: false,
      costUsd: 0,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function summarize(model: string, results: CaseResult[]): ModelReport {
  const totalFlagged = results.reduce((sum, r) => sum + r.proposedCorners.length, 0);
  const truePositives = results.filter((r) => r.hit).length;
  const totalCostUsd = results.reduce((sum, r) => sum + r.costUsd, 0);
  const totalLatencyMs = results.reduce((sum, r) => sum + r.latencyMs, 0);
  return {
    model,
    results,
    recall: truePositives / results.length,
    precision: totalFlagged === 0 ? 0 : truePositives / totalFlagged,
    avgCostUsd: totalCostUsd / results.length,
    avgLatencyMs: totalLatencyMs / results.length,
    totalCostUsd,
  };
}

/**
 * Runs the golden set (6.1) against one or more models, sequentially (to
 * keep cost and rate predictable, not for speed) and reports precision,
 * recall, cost and latency per model.
 */
export async function runEval(options: RunEvalOptions): Promise<ModelReport[]> {
  const cases = options.cases ?? buildGoldenSet(options.caseCount ?? 50);
  const buildAgent =
    options.buildAgent ??
    ((model: string, store: TelemetryStore) => {
      if (!options.apiKey) {
        throw new Error('runEval needs an apiKey unless buildAgent is provided');
      }
      return new ClaudeCoachAgent({ apiKey: options.apiKey, model, store });
    });

  const reports: ModelReport[] = [];
  for (const model of options.models) {
    const results: CaseResult[] = [];
    for (const c of cases) {
      results.push(await runCase(model, c, buildAgent));
    }
    reports.push(summarize(model, results));
  }
  return reports;
}
