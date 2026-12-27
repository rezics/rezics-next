import type { Pool } from 'pg';
import { noEffect } from '../command/command.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { identityJobPartition } from '../semantic/identity-adapters/index.ts';
import type { IdentityJobRef } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { isPrepaidIdentitySourceConsumerMaintenance } from '../semantic/identity-source-consumer-maintenance.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { NativeCollectionWork } from './collection-source-work.ts';
import {
  currentLibraryIdentityPlan,
  libraryIdentityCommand,
  libraryIdentityPlanKey,
  readLibraryIdentityPlan,
} from './identity-native-planner.ts';
import { libraryIdentitySQL } from './identity-native-planner-statements.ts';
import sealSql from './identity-scope-effects-seal.sql';
import type { NativeSourceIdentity } from './native-source-custody.ts';
import { finishOwnerWinnerGroup, readOwnerWinnerFoldPage, type OwnerWinnerFold } from './identity-owner-winner-fold.ts';

type Verification =
  | Readonly<{ state: 'scanning'; sealTransactionId: string; fold: OwnerWinnerFold }>
  | Readonly<{ state: 'matched'; sealTransactionId: string }>;
type Readback =
  | Readonly<{ state: 'scanning'; fold?: OwnerWinnerFold }>
  | Readonly<{ state: 'folded'; generation: string; digest: string; verification?: Verification }>
  | Readonly<{ state: 'empty'; generation: string }>;
type ReadbackProgress = 'idle' | 'progress' | 'blocked';

/** One ordinary receiving turn on the exact exhausted manifest, including unchanged and clear-only
 * originals. A second pass checks the fold against the authoritative owner reader. Both the scan
 * and its comparison keep the generation private while the remaining publication predicates are open.
 */
export async function advanceLibraryIdentityOwnerReadback(
  pool: Pool,
  job: IdentityJobRef,
  work: NativeCollectionWork,
): Promise<ReadbackProgress> {
  if (isPrepaidIdentitySourceConsumerMaintenance(pool)) return 'idle';
  const home = identityJobPartition(job);
  const jobArgs = [home, job.jobId, job.epoch.toString()];
  return libraryIdentityCommand<ReadbackProgress>(pool, work, home, async (tx) => {
    const target = (
      await tx.query<{
        plan_key: string;
        owner_readback: Readback;
        source_identity: NativeSourceIdentity;
        scope: string;
      }>(libraryIdentitySQL.nextOwnerReadback, jobArgs)
    ).rows[0];
    if (!target) return noEffect('idle');
    const readback = target.owner_readback;
    if (readback.state === 'empty' || work.available('candidateKeys') < 1) return noEffect('blocked');

    const source = target.source_identity;
    const key = { job, sourceIdentity: source, scope: target.scope };
    if (
      source.scope !== 'private_builtin' ||
      source.incarnation !== `${source.collectionId}:everything` ||
      target.scope !== 'collection-source' ||
      partitionOf(source.route) !== home ||
      routeOf(source.accountId) !== source.route ||
      libraryIdentityPlanKey(key) !== target.plan_key
    )
      return noEffect('blocked');
    const verification = readback.state === 'folded' ? readback.verification : undefined;
    if (verification?.state === 'matched') return noEffect('idle');
    const previous = readback.state === 'scanning' ? readback.fold : verification?.fold;
    const generation = readback.state === 'folded' ? readback.generation : previous?.generation;
    const plan = await readLibraryIdentityPlan(tx, key, true);
    if (
      !plan ||
      plan.state !== 'sealed' ||
      (generation && generation !== plan.generation) ||
      (previous && previous.generation !== plan.generation) ||
      !(await currentLibraryIdentityPlan(tx, key, plan, work))
    )
      return noEffect('blocked');
    const [seal] = (
      await tx.query<{ transactionId: string }>(sealSql.sql, [source.route, source.collectionId, plan.plan_key])
    ).rows;
    if (!seal || (verification && verification.sealTransactionId !== seal.transactionId)) return noEffect('blocked');

    const page = await readOwnerWinnerFoldPage(tx, {
      route: source.route,
      collectionId: source.collectionId,
      generation: plan.generation,
      accountId: source.accountId,
      previous,
      verify: readback.state === 'folded',
    });
    if (page === 'unavailable') return noEffect('blocked');
    let next: Readback;
    if (readback.state === 'folded') {
      const sealTransactionId = seal.transactionId;
      if (page === 'eof') {
        if (!previous || finishOwnerWinnerGroup(previous) !== readback.digest) return noEffect('blocked');
        next = { ...readback, verification: { state: 'matched', sealTransactionId } };
      } else {
        next = { ...readback, verification: { state: 'scanning', sealTransactionId, fold: page } };
      }
    } else {
      next =
        page === 'eof'
          ? previous
            ? { state: 'folded', generation: plan.generation, digest: finishOwnerWinnerGroup(previous) }
            : { state: 'empty', generation: plan.generation }
          : { state: 'scanning', fold: page };
    }

    const saved = await tx.query(libraryIdentitySQL.advanceOwnerReadback, [
      ...jobArgs,
      source.route,
      source.collectionId,
      target.plan_key,
      JSON.stringify(next),
      JSON.stringify(readback),
    ]);
    if (saved.rowCount !== 1) return noEffect('blocked');
    return {
      value: 'progress',
      events: [
        {
          type: IDENTITY_EPOCH_ADMITTED,
          data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home },
        },
      ],
    };
  });
}
