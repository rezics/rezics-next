import type { MessagePort } from 'node:worker_threads';
import pg from 'pg';
import { systemClock } from './clock.ts';
import { configureReceiptKeys } from './command/receipt-key.ts';
import { installNativeHistory } from './composition/history.ts';
import { accountPoolQueries } from './database/pool.ts';
import { initializeEventTypes } from './events/catalogue.ts';
import { observeRelayHealth } from './events/relays.ts';
import { publishWorkerHealth } from './composition/worker-health.ts';
import { startRelationRelays } from './semantic/relation-relays.ts';
import type { RelationRuntime } from './worker-relations.ts';

/** The parent owns workflow registration, bootstrap, Review, Discovery,
 * generation inventory and effects. This executor owns only native projections. */
export async function runRelations(port: MessagePort, config: RelationRuntime): Promise<void> {
  installNativeHistory();
  initializeEventTypes();
  const pool = accountPoolQueries(
    new pg.Pool({
      connectionString: config.databaseUrl,
      max: config.sessions,
      application_name: 'rezics-relations',
    }),
  );
  pool.on('error', () => {});
  const health = config.status && publishWorkerHealth(config.status, 'relations', observeRelayHealth(pool));
  try {
    configureReceiptKeys(pool, config.receiptKeys);
    await pool.query('SELECT 1');

    const stopped = Promise.withResolvers<void>();
    let failure: Error | undefined;
    const fail = () => {
      failure ??= new Error('Projection control lost');
      stopped.resolve();
    };
    const subject = config.subject
      ? (await import('./composition/subject-projection-worker.ts')).createSubjectWorker(
          port,
          pool,
          config.subject,
          config.routeKey,
          config.receiptKeys,
          fail,
        )
      : undefined;
    const lost = () => {
      subject?.abort();
      fail();
    };
    port.on('message', (message: unknown) => {
      if (message === 'stop') stopped.resolve();
      else if (!subject?.accept(message)) lost();
    });
    port.once('messageerror', lost);
    port.once('close', lost);
    const relays = startRelationRelays(pool, systemClock, config.routeKey);
    try {
      health?.start();
      port.postMessage('ready');
      await stopped.promise;
    } finally {
      try {
        await subject?.finish();
      } finally {
        await relays.stop();
      }
    }
    if (failure) throw failure;
  } finally {
    health?.stop();
    await pool.end();
  }
}
