import type { Pool } from 'pg';
import {
  createPlatformErasureAccess,
  openPlatformErasureClient,
  type PlatformAuthorities,
} from '../access/platform-erasure.ts';
import { createPlatformEffectsStep } from '../events/platform-effects.ts';
import { createPlatformHistoryPages, installPlatformHistory } from '../history/adapters/platform-erasure.ts';
import type { HistoryRegistry } from '../history/contract/index.ts';
import { assertSelectedWorkClient, type WorkClient } from '../work/client.ts';

export type { PlatformAuthorities };

type PlatformContext = {
  pool: Pool;
  env: Readonly<Record<string, string | undefined>>;
};
function pages(
  { pool, env }: PlatformContext,
  registry: () => Promise<HistoryRegistry>,
  client: () => Promise<WorkClient>,
  authorities?: PlatformAuthorities,
) {
  const history = createPlatformHistoryPages(pool, env, registry, client);
  const access = createPlatformErasureAccess(pool, history.admitSharedHistory, authorities);
  return [
    createPlatformEffectsStep(pool, access),
    access.native,
    access.coordinator,
    history.coverage,
    history.accountCopy,
    history.original,
    history.acknowledge,
  ];
}

/** Isolated mutable recovery supplies its own installed registry, command
 * context and client. It has no live Auth authority and starts no executor. */
export function createPlatformErasureStep(
  context: PlatformContext & { registry: HistoryRegistry; client: WorkClient },
) {
  const { pool, client, registry } = context;
  assertSelectedWorkClient(client, pool);
  if (!client.executionContract || !client.preserveSchedules)
    throw new Error('Expected the isolated Platform operational client');
  if (registry.requiredFamilies.length !== 1 || registry.requiredFamilies[0] !== 'access')
    throw new Error('Expected the Platform history registry');
  const steps = pages(
    context,
    async () => registry,
    async () => client,
  );
  return (turn: bigint): Promise<boolean> => steps[Number(turn % BigInt(steps.length))]!();
}

/** The issuer owns Auth's executor. Only History needs a Kernel SDK client.
 * Failed setup of that client or a registry leaves the native pages runnable. */
export function openPlatformErasure(context: PlatformContext & PlatformAuthorities) {
  const { pool } = context;
  let installed: HistoryRegistry | undefined;
  let client: WorkClient | undefined;
  async function registry() {
    if (!installed) {
      const { installSharedHistory } = await import('./native-history.ts');
      installSharedHistory();
      installed = await installPlatformHistory(pool);
    }
    return installed;
  }
  const steps = pages(context, registry, async () => (client ??= await openPlatformErasureClient(pool)), context);
  let index = 0;
  let active = false;
  return {
    async step() {
      const next = steps[index]!;
      index = (index + 1) % steps.length;
      // Rotate before a failure and sleep only after an entire idle pass.
      // Concurrent batches never compete with the Account HTTP pool.
      const busy = await next();
      active ||= busy;
      if (index !== 0) return true;
      const again = active;
      active = false;
      return again;
    },
    async close() {
      await client?.close();
    },
  };
}
