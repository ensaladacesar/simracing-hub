#!/usr/bin/env tsx
// @nx-target-name: serve
import { startIngest } from './app/app';
import { loadConfig } from './app/config';
import { consoleLogger as logger } from './app/logger';

async function main() {
  const app = await startIngest(loadConfig(), logger);

  const shutdown = async (signal: string) => {
    logger.info('Shutting down', { signal });
    await app.close();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  logger.error('Failed to start', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
