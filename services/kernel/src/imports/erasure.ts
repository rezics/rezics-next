import type { Pool, PoolClient } from 'pg';
import { acknowledgeErasure } from '../access/erasure.ts';
import type { CloudEvent } from '../events/log.ts';
import { readHistoryOwnerCoverage, verifyHistoryOwnerCoverage } from '../history/application/index.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import type { WorkModule } from '../work/registry.ts';
import admit from './erasure-admit.sql';
import claim from './erasure-claim.sql';
import verify from './erasure-verify.sql';
import settle from './erasure-settle.sql';

const tombstone = 'com.rezics.access.account-tombstoned.v1';

/** The relay has already inserted this exact consumer receipt. A queued old
 * effect can repeat admission, but cannot vouch for the copy it received. */
export async function admitImportsErasure(tx: Pick<PoolClient, 'query'>, event: CloudEvent) {
  const id = event.subject;
  const route = id && routeOf(id);
  if (
    event.type !== tombstone ||
    !id ||
    typeof route !== 'number' ||
    !event.data ||
    typeof event.data !== 'object' ||
    !('accountId' in event.data) ||
    event.data.accountId !== id ||
    !/^\d{19}$/.test(event.sequence)
  )
    throw new TypeError('Invalid account tombstone for Imports erasure');
  const epoch = Number(event.source.split('.').at(-1));
  if (!Number.isSafeInteger(epoch) || epoch < 1 || event.source !== `urn:rezics:log:${partitionOf(route)}.${epoch}`)
    throw new TypeError('Invalid Imports erasure event origin');
  const row = await admit.run(tx, { route, account_id: id, event_id: event.id, position: event.sequence, epoch });
  if (!row) throw new Error('Imports erasure requires the original native deletion and delivery receipt');
}

/** The native family job supplies the authoritative current and former source
 * inventory. A missing family, receipt or prior SDK disposition remains pending. */
export async function advanceImportsErasure(pool: Pool) {
  const job = await claim.run(pool);
  if (!job) return false;
  if (job.version !== 1 || !job.proofId || routeOf(job.accountId) !== job.accountRoute)
    throw new Error('Invalid Imports erasure obligation');
  const barrier = { accountRoute: job.accountRoute, accountId: job.accountId, version: job.version, at: job.at };
  const evidence = await readHistoryOwnerCoverage({ pool }, barrier, 'imports', { deadline: Date.now() + 5_000 });
  if (evidence.state !== 'complete') return true;
  const key = {
    account_route: job.accountRoute,
    account_id: job.accountId,
    proof_id: job.proofId,
    barrier_at: job.at,
    lease: job.lease,
  };
  const outcome = evidence.applicable ? 'erased' : 'none';
  await acknowledgeErasure(
    {
      pool,
      async verify(tx) {
        if (
          !(await verifyHistoryOwnerCoverage(tx, barrier, 'imports', evidence.coverage)) ||
          !(await verify.run(tx, key))
        )
          throw new Error('Imports erasure proof changed before acknowledgement');
      },
    },
    { accountId: job.accountId, participant: 'imports', outcome },
  );
  await settle.run(pool, { ...key, outcome });
  return true;
}

export const importsWorkModule: WorkModule = {
  name: 'imports',
  register(context) {
    if (!context.addNativeEffects) throw new Error('Imports erasure requires native delivery');
    context.addNativeEffects([
      {
        name: 'imports_erasure',
        types: [tombstone],
        delivery: 'native',
        admit: admitImportsErasure,
        run: (event) => admitImportsErasure(context.pool, event),
      },
    ]);
    context.addService(() => {
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let running: Promise<void>;
      const tick = () => {
        running = advanceImportsErasure(context.pool)
          .catch(() => {
            console.error('imports_erasure_retry');
            return false;
          })
          .then((active) => {
            if (!stopped) timer = setTimeout(tick, active ? 25 : 500);
          });
      };
      tick();
      return {
        async stop() {
          stopped = true;
          if (timer) clearTimeout(timer);
          await running;
        },
      };
    });
  },
};
