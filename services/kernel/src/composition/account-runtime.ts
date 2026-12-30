/** Native Platform commands and the issuer's isolated maintenance service. */
import { Pool, type QueryConfig } from 'pg';
import {
  assertReceiptKeyRing,
  configureReceiptKeys,
  readReceiptKeyRing,
  receiptKeysFor,
} from '../command/receipt-key.ts';
import { initializeAccountEventTypes } from '../events/catalogue.ts';
import * as commandHistory from '../history/adapters/command-history.ts';
import { installCommandHistory } from '../history/application/index.ts';
import { startPageService, type WorkService } from '../work/registry.ts';
import type { openPlatformErasure, PlatformAuthorities } from './platform-erasure.ts';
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
async function verifyPlacement(pool: Pool) {
  const markerQuery: QueryConfig & { query_timeout: number } = {
    text: 'SELECT singleton FROM platform_control.installation LIMIT 2',
    query_timeout: 5000,
  };
  const marker = await pool.query<{ singleton: boolean }>(markerQuery);
  if (marker.rows.length !== 1 || marker.rows[0]?.singleton !== true)
    throw new Error('Expected the standalone Platform installation');
}

export async function installAccountRuntime(pool: Pool, env: NodeJS.ProcessEnv = process.env) {
  await verifyPlacement(pool);
  const tokens = readTokenKeys(env);
  const routeKey = decodeKey(required(env, 'KERNEL_ROUTE_KEY'), 'KERNEL_ROUTE_KEY', 32);
  const receiptKeys = installAccountCommands(pool, env);
  assertReceiptKeyRing(receiptKeys, tokens);
  return { tokens, routeKey };
}

/** Serving only. Lazy setup and page failures retry independently of issuer
 * readiness. The maintenance pool cannot take a login or Vault checkout. */
export function startAccountMaintenance(
  commands: Pool,
  authorities: PlatformAuthorities,
  env: NodeJS.ProcessEnv = process.env,
): WorkService {
  const databaseUrl = commands.options.connectionString;
  if (!databaseUrl) throw new Error('Platform connection string unavailable');
  const pool = new Pool({
    connectionString: databaseUrl,
    application_name: 'platform-erasure',
    max: 2,
    connectionTimeoutMillis: 1000,
    statement_timeout: 5000,
    lock_timeout: 200,
    idle_in_transaction_session_timeout: 5000,
  });
  pool.on('error', () => {});
  pool.on('connect', (client) => client.on('error', () => {}));
  configureReceiptKeys(pool, receiptKeysFor(commands));
  let maintenance: ReturnType<typeof openPlatformErasure> | undefined;
  const service = startPageService(
    pool,
    { consumer: 'platform_erasure', activeMs: 10, idleMs: 1000, retryMs: 1000 },
    async () => {
      if (!maintenance) {
        await verifyPlacement(pool);
        const { openPlatformErasure } = await import('./platform-erasure.ts');
        maintenance = openPlatformErasure({ ...authorities, pool, env });
      }
      return maintenance.step();
    },
  );
  let stopping: Promise<void> | undefined;
  async function stop() {
    try {
      await service.stop();
      await maintenance?.close();
    } finally {
      if (!pool.ending && !pool.ended) await pool.end();
    }
  }
  return { stop: () => (stopping ??= stop()) };
}
