import { estimateCostUsd } from '@simracing/llm';
import type { PracticePlan } from '@simracing/telemetry-core';
import type { LlmConfig } from '../config';
import type { TelemetryStore } from '../db/store';
import {
  formatYearMonth,
  InstanceCapExceededError,
  QuotaExceededError,
} from '../llm-usage';
import type { CoachAgent } from './coach-agent';

export interface CoachServiceOptions {
  agent: CoachAgent;
  store: TelemetryStore;
  config: Pick<LlmConfig, 'monthlyQuotaPerUser' | 'monthlyInstanceCapUsd'>;
  /** Overridable clock, for tests. */
  now?: () => number;
}

/**
 * Runs the coach agent and persists its proposal as a `proposed`
 * `PracticePlan`, enforcing the same per-user and instance-wide monthly
 * quotas as the debrief feature (`debrief_usage`): both features spend the
 * same operator's Anthropic API key, so they share one AI-spend budget
 * rather than each tracking its own.
 */
export class CoachService {
  private readonly agent: CoachAgent;
  private readonly store: TelemetryStore;
  private readonly config: Pick<
    LlmConfig,
    'monthlyQuotaPerUser' | 'monthlyInstanceCapUsd'
  >;
  private readonly now: () => number;

  constructor(options: CoachServiceOptions) {
    this.agent = options.agent;
    this.store = options.store;
    this.config = options.config;
    this.now = options.now ?? Date.now;
  }

  async proposePlan(
    userId: string,
    trackId: string,
    sessionId: string,
  ): Promise<PracticePlan> {
    const yearMonth = formatYearMonth(this.now());

    const userUsage = await this.store.getUserDebriefUsage(userId, yearMonth);
    if (userUsage.count >= this.config.monthlyQuotaPerUser) {
      throw new QuotaExceededError('monthly AI quota exceeded');
    }
    const instanceUsage = await this.store.getInstanceDebriefUsage(yearMonth);
    if (instanceUsage.estimatedCostUsd >= this.config.monthlyInstanceCapUsd) {
      throw new InstanceCapExceededError(
        'instance-wide AI budget exceeded for this month',
      );
    }

    const response = await this.agent.proposePlan({ userId, trackId, sessionId });
    const costUsd = estimateCostUsd(this.agent.model, response.usage);
    await this.store.recordDebriefUsage(userId, yearMonth, costUsd);

    return this.store.createPracticePlan({
      userId,
      trackId,
      sessionId,
      summary: response.plan.summary,
      focus: response.plan.focus,
    });
  }
}
