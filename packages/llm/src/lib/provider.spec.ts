import { describe, expect, it } from 'vitest';
import { debriefResultSchema, estimateCostUsd } from './provider';

describe('debriefResultSchema', () => {
  it('accepts a well-formed debrief', () => {
    const parsed = debriefResultSchema.parse({
      summary: 'Perdiste la mayor parte del tiempo en la curva 3.',
      tips: [
        {
          cornerIndex: 3,
          metric: 'brakePoint',
          ownValue: 120,
          referenceValue: 108,
          action: 'Frena 12 metros antes.',
        },
      ],
    });
    expect(parsed.tips).toHaveLength(1);
  });

  it('rejects more than three tips', () => {
    const tip = {
      cornerIndex: 1,
      metric: 'minSpeed',
      ownValue: 1,
      referenceValue: 2,
      action: 'x',
    };
    expect(() =>
      debriefResultSchema.parse({
        summary: 'x',
        tips: [tip, tip, tip, tip],
      }),
    ).toThrow();
  });

  it('rejects an unknown metric', () => {
    expect(() =>
      debriefResultSchema.parse({
        summary: 'x',
        tips: [
          {
            cornerIndex: 1,
            metric: 'topSpeed',
            ownValue: 1,
            referenceValue: 2,
            action: 'x',
          },
        ],
      }),
    ).toThrow();
  });
});

describe('estimateCostUsd', () => {
  it('computes cost from per-MTok input/output pricing', () => {
    const cost = estimateCostUsd('claude-sonnet-5-5', {
      inputTokens: 1000,
      outputTokens: 600,
    });
    // 1000 * 2 / 1e6 + 600 * 10 / 1e6
    expect(cost).toBeCloseTo(0.008, 6);
  });

  it('falls back to Sonnet 5.5 pricing for an unknown model', () => {
    const known = estimateCostUsd('claude-sonnet-5-5', {
      inputTokens: 500,
      outputTokens: 500,
    });
    const unknown = estimateCostUsd('some-future-model', {
      inputTokens: 500,
      outputTokens: 500,
    });
    expect(unknown).toBe(known);
  });
});
