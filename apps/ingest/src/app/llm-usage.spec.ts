import { describe, expect, it } from 'vitest';
import { formatYearMonth } from './llm-usage';

describe('formatYearMonth', () => {
  it('formats as UTC year-month regardless of local timezone', () => {
    expect(formatYearMonth(Date.parse('2026-01-05T00:00:00Z'))).toBe('2026-01');
  });

  it('pads single-digit months', () => {
    expect(formatYearMonth(Date.parse('2026-03-15T12:00:00Z'))).toBe('2026-03');
  });
});
