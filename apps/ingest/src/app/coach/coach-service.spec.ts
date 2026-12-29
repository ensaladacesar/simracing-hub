import { beforeEach, describe, expect, it } from 'vitest';
import { InstanceCapExceededError, QuotaExceededError } from '../llm-usage';
import { MemoryStore } from '../testing/memory-store';
import type { CoachAgent, CoachRequest, CoachResponse } from './coach-agent';
import { CoachService } from './coach-service';

const FIXED_NOW = Date.parse('2026-12-15T00:00:00Z');

class FakeAgent implements CoachAgent {
  readonly model = 'claude-sonnet-5-5';
  calls: CoachRequest[] = [];

  async proposePlan(request: CoachRequest): Promise<CoachResponse> {
    this.calls.push(request);
    return {
      plan: {
        summary: 'Buena vuelta, enfócate en la curva 3.',
        focus: [{ cornerIndex: 3, action: 'Frena 10 metros antes.' }],
      },
      usage: { inputTokens: 2000, outputTokens: 400 },
    };
  }
}

describe('CoachService', () => {
  let store: MemoryStore;
  let agent: FakeAgent;
  let service: CoachService;

  beforeEach(() => {
    store = new MemoryStore();
    agent = new FakeAgent();
    service = new CoachService({
      agent,
      store,
      config: { monthlyQuotaPerUser: 2, monthlyInstanceCapUsd: 1 },
      now: () => FIXED_NOW,
    });
  });

  it('proposes a plan, persists it as proposed, and records its estimated cost', async () => {
    const plan = await service.proposePlan('user-1', 'monza', 'session-1');

    expect(plan.status).toBe('proposed');
    expect(plan.summary).toBe('Buena vuelta, enfócate en la curva 3.');
    expect(plan.focus).toEqual([
      { cornerIndex: 3, action: 'Frena 10 metros antes.' },
    ]);
    expect(await store.getPracticePlan(plan.id)).toEqual(plan);

    const usage = await store.getUserDebriefUsage('user-1', '2026-12');
    expect(usage.count).toBe(1);
    expect(usage.estimatedCostUsd).toBeCloseTo(0.008, 6);
  });

  it('rejects once the per-user monthly quota is used up', async () => {
    await service.proposePlan('user-1', 'monza', 'session-1');
    await service.proposePlan('user-1', 'monza', 'session-2');
    await expect(
      service.proposePlan('user-1', 'monza', 'session-3'),
    ).rejects.toBeInstanceOf(QuotaExceededError);
  });

  it('rejects once the instance-wide monthly cost cap is reached', async () => {
    await store.recordDebriefUsage('someone-else', '2026-12', 1.5);
    await expect(
      service.proposePlan('user-1', 'monza', 'session-1'),
    ).rejects.toBeInstanceOf(InstanceCapExceededError);
    expect(agent.calls).toHaveLength(0);
  });
});
