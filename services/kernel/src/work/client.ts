import { DBOSClient } from '@dbos-inc/dbos-sdk';
import type { Pool, PoolClient } from 'pg';
import type { KernelExecutionContract } from '../command/execution-contract.ts';
import { DBOS_SCHEMA, WORK_APPLICATION, type WorkIntent as ContractIntent } from './contract/vocabulary.ts';
import {
  assertSelectedWorkClient as assertBoundSelectedWorkClient,
  bindSelectedWorkClient,
  unbindSelectedWorkClient,
} from './adapters/client-binding.ts';
import { ensureNativeWorkApplication } from './adapters/index.ts';

export { DBOS_SCHEMA, WORK_APPLICATION };
export type WorkIntent = ContractIntent;
export type WorkClient = DBOSClient & {
  close(): Promise<void>;
  readonly executionContract?: KernelExecutionContract;
};

/** Private service composition binding. Matching URLs or a structural client do not enroll. */
export function assertSelectedWorkClient(client: WorkClient, pool: Pool): void {
  if (!(client instanceof DBOSClient))
    throw new TypeError('Selected runtime requires the original shared WorkClient/Pool');
  assertBoundSelectedWorkClient(client, pool);
}

/** Executor internals. The SDK uses this very connection; no pool checkout or relay. */
export async function enqueueWorkIntent(
  work: WorkClient,
  client: PoolClient,
  intent: WorkIntent,
  capture?: (created: boolean) => void,
): Promise<void> {
  return ensureNativeWorkApplication().enqueue(work, client, intent, capture);
}

/** Exact existence probes for the supported durable family. Pre-mapping orphan copies are
 * legacy too; a newly inserted SDK status row cannot retroactively cover their creation. */
export async function hasRetainedWorkCopies(client: PoolClient, workflowId: string): Promise<boolean> {
  return ensureNativeWorkApplication().hasRetainedCopies(client, workflowId);
}

/** Enqueue without launching an executor. A supplied pool remains the caller's responsibility. */
export async function createWorkClient(
  databaseUrl: string,
  pool?: Pool,
  options?: { preserveSchedules?: boolean },
): Promise<WorkClient> {
  const client = await DBOSClient.create({
    systemDatabaseUrl: databaseUrl,
    systemDatabaseSchemaName: DBOS_SCHEMA,
    applicationName: WORK_APPLICATION,
    systemDatabasePoolSize: 10,
    ...(options?.preserveSchedules ? { preserveSchedules: true } : {}),
    ...(pool === undefined ? {} : { systemDatabasePool: pool }),
    logger: { info() {}, debug() {}, warn: console.warn, error: console.error },
  });
  if (options?.preserveSchedules && client.preserveSchedules !== true) {
    await client.destroy();
    throw new Error('Historical worker requires the SDK with schedule-preserving registration');
  }
  if (pool) bindSelectedWorkClient(client, pool);
  let closing: Promise<void> | undefined;
  return Object.assign(client, {
    close: () =>
      (closing ??= (async () => {
        unbindSelectedWorkClient(client);
        await client.destroy();
      })()),
  });
}
