import type { TelemetryStore } from '../db/store';
import type { CoachAgent, CoachRequest, CoachResponse } from '../coach/coach-agent';
import { buildGoldenSet } from './golden-set';
import { runEval } from './run-eval';

/** Always proposes `cornerIndex` from `nextCorner` (or 1), plus one extra
 * wrong corner, so precision and recall can diverge in tests. */
class FakeAgent implements CoachAgent {
  readonly model: string;
  constructor(
    model: string,
    private readonly nextCorner: (request: CoachRequest) => number,
  ) {
    this.model = model;
  }

  async proposePlan(request: CoachRequest): Promise<CoachResponse> {
    const corner = this.nextCorner(request);
    return {
      plan: {
        summary: 'Enfócate en estas curvas.',
        focus: [
          { cornerIndex: corner, action: 'Frená más temprano.' },
          { cornerIndex: corner === 1 ? 2 : 1, action: 'Suelta antes el volante.' },
        ],
      },
      usage: { inputTokens: 1000, outputTokens: 200 },
    };
  }
}

describe('runEval', () => {
  it('reports perfect recall when the agent always flags the real fault corner', async () => {
    const cases = buildGoldenSet(4);
    const faultByTrack = new Map(cases.map((c) => [c.trackId, c.faultCorner]));
    const [report] = await runEval({
      models: ['claude-sonnet-5-5'],
      cases,
      buildAgent: (model) =>
        new FakeAgent(model, (req) => faultByTrack.get(req.trackId) ?? 1),
    });

    expect(report.recall).toBe(1);
    // Each case flags 2 corners, only 1 of which is the real fault.
    expect(report.precision).toBeCloseTo(0.5, 5);
    expect(report.avgCostUsd).toBeCloseTo(1000 / 1e6 * 2 + 200 / 1e6 * 10, 6);
    expect(report.results).toHaveLength(4);
  });

  it('reports zero recall when the agent never flags the real fault corner', async () => {
    const cases = buildGoldenSet(3);
    class WrongAgent implements CoachAgent {
      readonly model = 'claude-sonnet-5-5';
      async proposePlan(): Promise<CoachResponse> {
        return {
          plan: {
            summary: 'Enfócate en estas curvas.',
            // Never a real corner (the default track only has 4).
            focus: [{ cornerIndex: 97, action: 'x' }],
          },
          usage: { inputTokens: 500, outputTokens: 100 },
        };
      }
    }
    const [report] = await runEval({
      models: ['claude-sonnet-5-5'],
      cases,
      buildAgent: () => new WrongAgent(),
    });

    expect(report.recall).toBe(0);
    expect(report.precision).toBe(0);
  });

  it('records a failed case instead of throwing, and excludes it from cost', async () => {
    const cases = buildGoldenSet(2);
    class ThrowingAgent implements CoachAgent {
      readonly model = 'claude-sonnet-5-5';
      async proposePlan(): Promise<CoachResponse> {
        throw new Error('rate limited');
      }
    }
    const [report] = await runEval({
      models: ['claude-sonnet-5-5'],
      cases,
      buildAgent: () => new ThrowingAgent(),
    });

    expect(report.results.every((r) => r.error === 'rate limited')).toBe(true);
    expect(report.totalCostUsd).toBe(0);
    expect(report.recall).toBe(0);
  });

  it('runs every requested model independently, in order', async () => {
    const cases = buildGoldenSet(2);
    const seenModels: string[] = [];
    const reports = await runEval({
      models: ['claude-sonnet-5-5', 'claude-haiku-5-5'],
      cases,
      buildAgent: (model) => {
        seenModels.push(model);
        return new FakeAgent(model, () => 1);
      },
    });

    expect(reports.map((r) => r.model)).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5']);
    expect(seenModels).toEqual([
      'claude-sonnet-5-5',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
      'claude-haiku-5-5',
    ]);
  });

  it('records a per-case error instead of crashing the whole run when a model has no configured pricing', async () => {
    const cases = buildGoldenSet(1);
    const [report] = await runEval({
      models: ['some-unpriced-model'],
      cases,
      buildAgent: () => new FakeAgent('some-unpriced-model', () => 1),
    });

    expect(report.results[0].error).toMatch(/no pricing configured/);
    expect(report.totalCostUsd).toBe(0);
  });
});
