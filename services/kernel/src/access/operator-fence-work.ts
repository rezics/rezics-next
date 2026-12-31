import { seal, type KeyRing } from '../tokens/seal.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { installAccessClock } from './access-clock.ts';
import { COMMITTED_CONTINUATION_PURPOSE, createCommittedContinuations } from './committed-continuations.ts';
import { allow, keyOf } from './operator-fence-runner.ts';
import { createAccess } from './permission.ts';
import claim from './operator-fence-job-claim.sql';
import advance from './operator-fence-job-advance.sql';
import park from './operator-fence-job-park.sql';

/** Each lease covers one original page. Neither the lease nor the digest
 * authorizes work. The runner authenticates the immutable root, expiry,
 * parent allowlist and the current operator relationship for every page. */
export function createOperatorFenceStep(context: Pick<WorkContext, 'pool' | 'clock'>, referenceKeys: KeyRing) {
  const actions = new Map([['account:manage', { anonymous: false }]]);
  const access = createAccess({ actions, accountEvidence: () => null });
  installAccessClock(access, context.clock);
  const continuations = createCommittedContinuations({
    pool: context.pool,
    referenceKeys,
    access,
    clock: context.clock,
  });
  return async function step() {
    const now = context.clock().toISOString();
    const job = await claim.run(context.pool, { now });
    if (!job) return false;
    const { route, continuationId, digest, claimId, previous, cursor } = job;
    allow(typeof route === 'number' && continuationId && claimId && digest);
    const lease = { route, continuation_id: continuationId, claim_id: claimId };
    if (job.expired) {
      await park.run(context.pool, { ...lease, now });
      return true;
    }
    allow(previous === null ? cursor === null : cursor);
    // Read the fixed root only. The public view aggregates every derived
    // entry, which would revisit the complete fanout for each page.
    const reference = seal(referenceKeys, COMMITTED_CONTINUATION_PURPOSE, { route, continuationId, digest });
    const result = await continuations.continueCommittedPage(reference, cursor ?? undefined, previous ?? undefined);
    allow(result.pageKey === keyOf(cursor ?? undefined));
    await advance.run(context.pool, { ...lease, page_key: result.pageKey, complete: result.next === null });
    return true;
  };
}

export function registerOperatorFenceWork(context: WorkContext, referenceKeys: KeyRing): void {
  context.addService(() =>
    startPageService(
      context.pool,
      { consumer: 'operator_fence', activeMs: 10, idleMs: 500, retryMs: 100 },
      createOperatorFenceStep(context, referenceKeys),
    ),
  );
}
