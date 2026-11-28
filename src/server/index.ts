import { env, falMode, feastMode, paths } from './config/env';
import { runMigrations, sqlite } from './db/client';
import { createApp } from './app';
import { ensureStorageDirs } from './lib/storage';
import { startGenerationWorker } from './services/generation.service';
import { startSpendWorker } from './services/spend.service';
import { startTrendsWorker } from './services/trends/trends.service';

runMigrations();
ensureStorageDirs();

const app = createApp();
const stopWorker = startGenerationWorker();
const stopSpendWorker = startSpendWorker();
const stopTrendsWorker = startTrendsWorker();

const server = app.listen(env.PORT, () => {
  console.info(`[feast-lens] http://localhost:${env.PORT}  (env: ${env.NODE_ENV})`);
  console.info(`[feast-lens] data: ${paths.dataDir}`);
  console.info(`[feast-lens] fal: ${falMode}  ·  feast-api: ${feastMode}`);
  if (falMode === 'mock') console.warn('[feast-lens] FAL_KEY tanımlı değil — yer tutucu görseller üretilecek.');
});

function shutdown(signal: string): void {
  console.info(`[feast-lens] ${signal} alındı, kapanıyor...`);
  stopWorker();
  stopSpendWorker();
  stopTrendsWorker();
  server.close(() => {
    sqlite.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
