import type { Pool } from 'pg';
import { createCommittedContinuations } from '../access/committed-continuations.ts';
import { advanceDueErasure } from '../access/erasure-dispatch.ts';
import { openErasureOperationalClient } from '../access/erasure-operational-client.ts';
import type { CommittedSessionRevocationWorkflow } from '../access/session-revocation-work.ts';
import { systemClock } from '../clock.ts';
import { advanceDueAccountCopy } from '../history/adapters/account-copy-work.ts';
import { advanceInstalledHistoryCoverage, installHistoryRegistry } from '../history/adapters/installed.ts';
import { advanceHistoryAcknowledgement } from '../history/adapters/shared-history.ts';
import { advanceSelectedHistoryOriginal } from '../history/adapters/work.ts';
import { installHistoryComposition } from '../history/application/index.ts';
import type { HistoryRegistry } from '../history/contract/index.ts';
import type { Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { assertSelectedWorkClient, type WorkClient } from '../work/client.ts';
import { createPlatformEffectsStep, type PlatformContinuations } from './platform-effects.ts';

type PlatformContext = {
  pool: Pool;
  env: Readonly<Record<string, string | undefined>>;
};
export type PlatformAuthorities = {
  access: Access;
  referenceKeys: KeyRing;
  sessions: CommittedSessionRevocationWorkflow;
};
type Page = () => Promise<boolean>;

function pages(
  { pool, env }: PlatformContext,
  registry: () => Promise<HistoryRegistry>,
  client: () => Promise<WorkClient>,
  continuations?: PlatformContinuations,
): Page[] {
  return [
    createPlatformEffectsStep(pool, continuations),
    () => advanceDueErasure(pool, 'native'),
    () => advanceDueErasure(pool, 'coordinator'),
    async () => advanceInstalledHistoryCoverage(pool, await registry()),
    async () => advanceDueAccountCopy(pool, await registry(), systemClock),
    async () => {
      const installed = await registry();
      const result = await advanceSelectedHistoryOriginal({
        pool,
        env,
        registry: installed,
        client: await client(),
        clock: systemClock,
      });
      return result !== null;
    },
    async () => advanceHistoryAcknowledgement(pool, await registry()),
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
  const { pool, access, referenceKeys, sessions } = context;
  const operators = createCommittedContinuations({ pool, access, referenceKeys, clock: systemClock });
  let installed: HistoryRegistry | undefined;
  let client: WorkClient | undefined;
  async function registry() {
    if (!installed) {
      const { nativeHistoryComposition } = await import('./history.ts');
      installHistoryComposition(nativeHistoryComposition());
      installed = await installHistoryRegistry(pool, 'platform');
    }
    return installed;
  }
  const steps = pages(
    context,
    registry,
    async () => (client ??= await openErasureOperationalClient(pool, { preserveSchedules: true })),
    { operators, sessions, referenceKeys },
  );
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
