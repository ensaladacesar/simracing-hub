import type { LapComparison } from '@simracing/analysis';
import {
  estimateCostUsd,
  type DebriefCornerInput,
  type DebriefRequest,
  type DebriefResult,
  type LlmProvider,
} from '@simracing/llm';
import type { LlmConfig } from '../config';
import type { TelemetryStore } from '../db/store';

/** The monthly per-user debrief quota has been used up. */
export class QuotaExceededError extends Error {}
/** The instance-wide monthly cost cap has been reached; disabled until next month. */
export class InstanceCapExceededError extends Error {}

/** Worst corners first; the model gets no more than this many. */
const TOP_CORNERS = 3;

export interface DebriefServiceOptions {
  provider: LlmProvider;
  store: TelemetryStore;
  config: Pick<LlmConfig, 'monthlyQuotaPerUser' | 'monthlyInstanceCapUsd'>;
  /** Overridable clock, for tests. */
  now?: () => number;
}

/**
 * Builds the AI debrief for a lap comparison, enforcing the per-user and
 * instance-wide quotas. No real billing: quotas are just counters, since
 * each operator pays their own Anthropic API key directly.
 */
export class DebriefService {
  private readonly provider: LlmProvider;
  private readonly store: TelemetryStore;
  private readonly config: Pick<
    LlmConfig,
    'monthlyQuotaPerUser' | 'monthlyInstanceCapUsd'
  >;
  private readonly now: () => number;

  constructor(options: DebriefServiceOptions) {
    this.provider = options.provider;
    this.store = options.store;
    this.config = options.config;
    this.now = options.now ?? Date.now;
  }

  async generateDebrief(
    userId: string,
    trackId: string | undefined,
    comparison: LapComparison,
  ): Promise<DebriefResult> {
    const yearMonth = formatYearMonth(this.now());

    const userUsage = await this.store.getUserDebriefUsage(userId, yearMonth);
    if (userUsage.count >= this.config.monthlyQuotaPerUser) {
      throw new QuotaExceededError('monthly debrief quota exceeded');
    }
    const instanceUsage = await this.store.getInstanceDebriefUsage(yearMonth);
    if (instanceUsage.estimatedCostUsd >= this.config.monthlyInstanceCapUsd) {
      throw new InstanceCapExceededError(
        'instance-wide debrief budget exceeded for this month',
      );
    }

    const request = buildDebriefRequest(trackId, comparison);
    const response = await this.provider.generateDebrief(request);
    const costUsd = estimateCostUsd(this.provider.model, response.usage);
    await this.store.recordDebriefUsage(userId, yearMonth, costUsd);
    return response.result;
  }
}

/** Picks the corners where the most time was lost and reduces them to deltas. */
export function buildDebriefRequest(
  trackId: string | undefined,
  comparison: LapComparison,
): DebriefRequest {
  const corners = [...comparison.corners]
    .sort((a, b) => b.timeDeltaS - a.timeDeltaS)
    .slice(0, TOP_CORNERS)
    .map(
      (c): DebriefCornerInput => ({
        cornerIndex: c.corner.index,
        direction: c.corner.direction,
        timeDeltaS: c.timeDeltaS,
        brakePointDeltaM:
          c.brakePointM !== null && c.refBrakePointM !== null
            ? c.brakePointM - c.refBrakePointM
            : null,
        minSpeedDeltaMps: c.minSpeedMps - c.refMinSpeedMps,
        exitSpeedDeltaMps: c.exitSpeedMps - c.refExitSpeedMps,
      }),
    );
  return { trackId, deltaTotalS: comparison.deltaTotalS, corners };
}

/** "2026-12", UTC so it matches a server running in any timezone the same way. */
function formatYearMonth(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
