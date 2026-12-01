import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { noEffect } from '../command/command.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { identityJobPartition } from '../semantic/identity-adapters/index.ts';
import type { IdentityJobRef } from '../semantic/identity-epoch-contract.ts';
import { isPrepaidIdentitySourceConsumerMaintenance } from '../semantic/identity-source-consumer-maintenance.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { NativeCollectionWork } from './collection-source-work.ts';
import { newestEntryState, type EntryStateCandidate } from './entry-clear-state.ts';
import {
  currentLibraryIdentityPlan,
  libraryIdentityCommand,
  libraryIdentityPlanKey,
  readLibraryIdentityPlan,
} from './identity-native-planner.ts';
import { libraryIdentitySQL } from './identity-native-planner-statements.ts';
import sealSql from './identity-scope-effects-seal.sql';
import type { NativeSourceIdentity } from './native-source-custody.ts';

type Locator = Readonly<{ original: string; sequence: string; kind: 'entry' | 'clear' }>;
type Frontier = Readonly<{ canonical: string; original: string }>;
type Fold = Readonly<{ generation: string; frontier: Frontier; winner: Locator | null; digest: string | null }>;
type Readback =
  | Readonly<{ state: 'scanning'; fold?: Fold }>
  | Readonly<{ state: 'folded'; generation: string; digest: string }>
  | Readonly<{ state: 'empty'; generation: string }>;
type ReadbackProgress = 'idle' | 'progress' | 'blocked';

function stateCandidate(locator: Locator): EntryStateCandidate & { locator: Locator } {
  return {
    subjectId: locator.original,
    state: locator.kind === 'clear' ? null : locator.kind,
    ownerWriteSeq: BigInt(locator.sequence),
    locator,
  };
}

function finishGroup(fold: Fold): string {
  const winner = fold.winner ? [fold.winner.original, fold.winner.sequence, fold.winner.kind] : null;
  return createHash('sha256')
    .update(JSON.stringify([fold.digest, fold.frontier.canonical, winner]))
    .digest('hex');
}

/** One ordinary receiving turn on the exact exhausted manifest. The raw Source seal supplies
 * every original, including unchanged originals and clear-only evidence. A folded digest is a retained
 * comparison operand. Canonical publication and the fixed participant still require independent proof.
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
    if (target.owner_readback.state !== 'scanning' || work.available('candidateKeys') < 1) return noEffect('blocked');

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
    const previous = target.owner_readback.fold;
    const plan = await readLibraryIdentityPlan(tx, key, true);
    if (
      !plan ||
      plan.state !== 'sealed' ||
      (previous && previous.generation !== plan.generation) ||
      !(await currentLibraryIdentityPlan(tx, key, plan, work)) ||
      (await tx.query(sealSql.sql, [source.route, source.collectionId, plan.plan_key])).rowCount !== 1
    )
      return noEffect('blocked');

    const row = (
      await tx.query<{
        canonical: string;
        original: string;
        live: boolean;
        sequence: string | null;
        pinned: boolean;
        clear_sequence: string | null;
      }>(libraryIdentitySQL.ownerStatePage, [
        source.route,
        source.collectionId,
        plan.generation,
        previous?.frontier.canonical ?? null,
        previous?.frontier.original ?? null,
        source.accountId,
      ])
    ).rows[0];
    let next: Readback;
    if (!row) {
      next = previous
        ? { state: 'folded', generation: plan.generation, digest: finishGroup(previous) }
        : { state: 'empty', generation: plan.generation };
    } else {
      const candidates: (EntryStateCandidate & { locator?: Locator })[] = [];
      if (row.live)
        candidates.push({
          subjectId: row.original,
          state: 'entry',
          ownerWriteSeq: row.sequence === null ? null : BigInt(row.sequence),
          ...(row.sequence !== null && row.pinned
            ? { locator: { original: row.original, sequence: row.sequence, kind: 'entry' } }
            : {}),
        });
      if (row.clear_sequence !== null)
        candidates.push(stateCandidate({ original: row.original, sequence: row.clear_sequence, kind: 'clear' }));
      const current = newestEntryState(candidates);
      if (current === 'not_proven' || (current && !current.locator)) return noEffect('blocked');

      const groupChanged = previous && previous.frontier.canonical !== row.canonical;
      const retained = !groupChanged ? previous?.winner : null;
      const winner = newestEntryState([
        ...(retained ? [stateCandidate(retained)] : []),
        ...(current?.locator ? [stateCandidate(current.locator)] : []),
      ]);
      if (winner === 'not_proven') return noEffect('blocked');

      next = {
        state: 'scanning',
        fold: {
          generation: plan.generation,
          frontier: { canonical: row.canonical, original: row.original },
          winner: winner?.locator ?? null,
          digest: groupChanged ? finishGroup(previous) : (previous?.digest ?? null),
        },
      };
    }

    const saved = await tx.query(libraryIdentitySQL.advanceOwnerReadback, [
      ...jobArgs,
      source.route,
      source.collectionId,
      target.plan_key,
      JSON.stringify(next),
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
