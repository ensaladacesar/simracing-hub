/**
 * Shared AI-spend budget: the debrief and coach features both call out to
 * the same operator's Anthropic API key, so they're capped against one
 * monthly quota/cap rather than each tracking its own.
 */

/** The monthly per-user AI quota has been used up. */
export class QuotaExceededError extends Error {}
/** The instance-wide monthly cost cap has been reached; disabled until next month. */
export class InstanceCapExceededError extends Error {}

/** "2026-12", UTC so it matches a server running in any timezone the same way. */
export function formatYearMonth(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
