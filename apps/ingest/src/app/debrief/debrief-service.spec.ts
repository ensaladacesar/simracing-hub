import type { LapComparison } from '@simracing/analysis';
import type {
  DebriefRequest,
  DebriefResponse,
  LlmProvider,
} from '@simracing/llm';
import { beforeEach, describe, expect, it } from 'vitest';
import { InstanceCapExceededError, QuotaExceededError } from '../llm-usage';
import { MemoryStore } from '../testing/memory-store';
import { buildDebriefRequest, DebriefService } from './debrief-service';

const FIXED_NOW = Date.parse('2026-12-15T00:00:00Z');

function comparisonWithCorners(count: number): LapComparison {
  return {
    deltaTotalS: 1.2,
    deltaByDistance: [],
    corners: Array.from({ length: count }, (_, i) => ({
      corner: {
        index: i + 1,
        startM: 0,
        endM: 10,
        apexM: 5,
        apexSpeedMps: 30,
        direction: 'right' as const,
      },
      brakePointM: 100 - i,
      refBrakePointM: 90,
      minSpeedMps: 30,
      refMinSpeedMps: 32,
      exitSpeedMps: 40,
      refExitSpeedMps: 42,
      timeDeltaS: i * 0.1,
    })),
  };
}

class FakeProvider implements LlmProvider {
  readonly model = 'claude-sonnet-5-5';
  calls: DebriefRequest[] = [];

  async generateDebrief(request: DebriefRequest): Promise<DebriefResponse> {
    this.calls.push(request);
    return {
      result: { summary: 'Vuelta sólida.', tips: [] },
      usage: { inputTokens: 1000, outputTokens: 600 },
    };
  }
}

describe('buildDebriefRequest', () => {
  it('keeps the 3 corners with the most time lost, worst first', () => {
    const request = buildDebriefRequest('monza', comparisonWithCorners(5));
    expect(request.corners.map((c) => c.cornerIndex)).toEqual([5, 4, 3]);
  });

  it('computes brakePointDeltaM as own minus reference', () => {
    const request = buildDebriefRequest('monza', comparisonWithCorners(1));
    expect(request.corners[0].brakePointDeltaM).toBe(10);
  });
});

describe('DebriefService', () => {
  let store: MemoryStore;
  let provider: FakeProvider;
  let service: DebriefService;

  beforeEach(() => {
    store = new MemoryStore();
    provider = new FakeProvider();
    service = new DebriefService({
      provider,
      store,
      config: { monthlyQuotaPerUser: 2, monthlyInstanceCapUsd: 1 },
      now: () => FIXED_NOW,
    });
  });

  it('generates a debrief and records its estimated cost', async () => {
    const result = await service.generateDebrief(
      'user-1',
      'monza',
      comparisonWithCorners(3),
    );
    expect(result.summary).toBe('Vuelta sólida.');
    const usage = await store.getUserDebriefUsage('user-1', '2026-12');
    expect(usage.count).toBe(1);
    expect(usage.estimatedCostUsd).toBeCloseTo(0.008, 6);
  });

  it('rejects once the per-user monthly quota is used up', async () => {
    await service.generateDebrief('user-1', 'monza', comparisonWithCorners(1));
    await service.generateDebrief('user-1', 'monza', comparisonWithCorners(1));
    await expect(
      service.generateDebrief('user-1', 'monza', comparisonWithCorners(1)),
    ).rejects.toBeInstanceOf(QuotaExceededError);
  });

  it('rejects once the instance-wide monthly cost cap is reached', async () => {
    await store.recordDebriefUsage('someone-else', '2026-12', 1.5);
    await expect(
      service.generateDebrief('user-1', 'monza', comparisonWithCorners(1)),
    ).rejects.toBeInstanceOf(InstanceCapExceededError);
    expect(provider.calls).toHaveLength(0);
  });
});
