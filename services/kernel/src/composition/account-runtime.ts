/** Native platform commands without the Knowledge HTTP host, product validators or background consumers. */
import type { Pool, QueryConfig } from 'pg';
import { assertReceiptKeyRing, configureReceiptKeys, readReceiptKeyRing } from '../command/receipt-key.ts';
import { initializeAccountEventTypes } from '../events/catalogue.ts';
import * as commandHistory from '../history/adapters/command-history.ts';
import { installCommandHistory } from '../history/application/index.ts';
import { decodeKey, readTokenKeys, required } from './runtime-keys.ts';

/** Shared by private governance commands and the Account host. The caller owns the pool. */
export function installAccountCommands(pool: Pool, env: NodeJS.ProcessEnv = process.env) {
  const receiptKeys = readReceiptKeyRing(env);
  configureReceiptKeys(pool, receiptKeys);
  installCommandHistory(commandHistory);
  initializeAccountEventTypes();
  return receiptKeys;
}

/** Verify placement before any registration, signing state or durable workflow changes. */
export async function installAccountRuntime(pool: Pool, env: NodeJS.ProcessEnv = process.env) {
  const markerQuery: QueryConfig & { query_timeout: number } = {
    text: 'SELECT singleton FROM platform_control.installation LIMIT 2',
    query_timeout: 5000,
  };
  const marker = await pool.query<{ singleton: boolean }>(markerQuery);
  if (marker.rows.length !== 1 || marker.rows[0]?.singleton !== true)
    throw new Error('Expected the standalone Platform installation');
  const tokens = readTokenKeys(env);
  const routeKey = decodeKey(required(env, 'KERNEL_ROUTE_KEY'), 'KERNEL_ROUTE_KEY', 32);
  const receiptKeys = installAccountCommands(pool, env);
  assertReceiptKeyRing(receiptKeys, tokens);
  return { tokens, routeKey };
}
