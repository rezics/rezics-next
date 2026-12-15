import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool } from 'pg';

// A worker preload may observe the owner before the isolate has installed
// its SQL loader. Keep this dependency free of database runtime imports.
const scheduler = new AsyncLocalStorage<{ pool: Pool; consumer?: string | undefined }>();

export function withScheduledRelay<T>(pool: Pool, run: () => Promise<T>, consumer?: string): Promise<T> {
  return scheduler.run({ pool, consumer }, run);
}

/** Diagnostic label only. Nested work never acquires admission from a name. */
export function scheduledConsumer() {
  return scheduler.getStore()?.consumer;
}

export function isScheduledRelay(pool: Pool): boolean {
  return scheduler.getStore()?.pool === pool;
}
