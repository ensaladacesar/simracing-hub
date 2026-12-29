import type { PracticePlanFocus } from '@simracing/telemetry-core';
import { z } from 'zod';

// Mirrors telemetry-core's `PracticePlanFocus`; `satisfies` keeps them in
// sync — a shape change to one that the other doesn't match fails the build.
export const practicePlanFocusSchema = z.object({
  cornerIndex: z.number().int(),
  /** Short, actionable, in Spanish — same tone as the debrief tips. */
  action: z.string().min(1).max(240),
}) satisfies z.ZodType<PracticePlanFocus>;

export const proposedPlanSchema = z.object({
  /** One or two sentences, in Spanish. */
  summary: z.string().min(1).max(600),
  /** Worst corners first; at most a handful. */
  focus: z.array(practicePlanFocusSchema).min(1).max(5),
});

export type ProposedPlan = z.infer<typeof proposedPlanSchema>;

export interface CoachRequest {
  userId: string;
  trackId: string;
  sessionId: string;
}

export interface CoachUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface CoachResponse {
  plan: ProposedPlan;
  usage: CoachUsage;
}

/**
 * Common interface for any LLM backend that can explore a driver's sessions
 * and memory through tools, then propose a practice plan.
 */
export interface CoachAgent {
  readonly model: string;
  proposePlan(request: CoachRequest): Promise<CoachResponse>;
}
