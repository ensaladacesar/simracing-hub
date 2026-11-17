#!/usr/bin/env tsx
// @nx-target-name: serve
import { startIngest } from './app/app';
import { isCliCommand, runCli } from './app/cli';
import { loadConfig } from './app/config';
import { PgStore } from './app/db/pg-store';
import { consoleLogger as logger, silentLogger } from './app/logger';

async function main() {
  const args = process.argv.slice(2);
  if (isCliCommand(args[0])) {
    const { databaseUrl } = loadConfig();
    if (!databaseUrl) throw new Error('DATABASE_URL is required');
    const store = await PgStore.connect(databaseUrl, silentLogger);
    const code = await runCli(args, store, (line) => console.log(line));
    await store.close();
    process.exit(code);
  }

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
