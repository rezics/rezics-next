import type { MessagePort } from 'node:worker_threads';
import pg from 'pg';
import { systemClock } from './clock.ts';
import { configureReceiptKeys } from './command/receipt-key.ts';
import { installNativeHistory } from './composition/history.ts';
import { accountPoolQueries } from './database/pool.ts';
import { initializeEventTypes } from './events/catalogue.ts';
import { startRelationRelays } from './semantic/relation-relays.ts';
import type { RelationRuntime } from './worker-relations.ts';

/** A projection executor only. The parent owns workflow registration,
 * bootstrap, Review, publication, effects and every external producer. */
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
  try {
    configureReceiptKeys(pool, config.receiptKeys);
    await pool.query('SELECT 1');
    const stopped = new Promise<void>((resolve) => {
      port.once('message', (message) => {
        if (message === 'stop') resolve();
      });
      port.once('close', resolve);
    });
    const relays = startRelationRelays(pool, systemClock, config.routeKey);
    try {
      port.postMessage('ready');
      await stopped;
    } finally {
      await relays.stop();
    }
  } finally {
    await pool.end();
  }
}
