#!/usr/bin/env tsx
/**
 * Stage 6.1 golden-set eval runner (`docs/ai-engineer/plan.md`):
 *   npx nx run ingest:eval -- --model claude-sonnet-5-5 --model claude-haiku-5-5
 *
 * Spends real money on ANTHROPIC_API_KEY — one call per case per model.
 * (Named `ingest:eval` rather than the plan's `ai-evals:run`: the harness
 * needs the coach agent and its tools, which live in this app, not a
 * separate package — see the golden-set generator PR for why.)
 */
import { runEval, type ModelReport } from './app/evals/run-eval';

const DEFAULT_MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5'];

function parseArgs(argv: string[]): { models: string[]; caseCount: number } {
  const models: string[] = [];
  let caseCount = 50;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--model' && argv[i + 1]) {
      models.push(argv[++i]);
    } else if (argv[i] === '--cases' && argv[i + 1]) {
      caseCount = Number(argv[++i]);
    }
  }
  return { models: models.length > 0 ? models : DEFAULT_MODELS, caseCount };
}

function printReport(report: ModelReport): void {
  console.log(`\n${report.model}`);
  console.log(`  recall:        ${(report.recall * 100).toFixed(1)}%`);
  console.log(`  precision:     ${(report.precision * 100).toFixed(1)}%`);
  console.log(`  avg cost:      $${report.avgCostUsd.toFixed(4)}`);
  console.log(`  avg latency:   ${report.avgLatencyMs.toFixed(0)}ms`);
  console.log(`  total cost:    $${report.totalCostUsd.toFixed(2)}`);
  const errors = report.results.filter((r) => r.error);
  if (errors.length > 0) {
    console.log(`  errors:        ${errors.length}/${report.results.length}`);
    for (const r of errors.slice(0, 3)) {
      console.log(`    ${r.trackId}: ${r.error}`);
    }
  }
}

async function main(): Promise<void> {
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is required to run the eval against the real API');
  }
  const { models, caseCount } = parseArgs(process.argv.slice(2));
  console.log(`Running ${caseCount} golden-set cases against: ${models.join(', ')}`);
  const reports = await runEval({ apiKey, models, caseCount });
  for (const report of reports) printReport(report);
}

main().catch((err: unknown) => {
  console.error('Eval run failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
