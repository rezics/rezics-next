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
import { currentOwnerState, readOwnerOriginalTruth } from './owner-index.ts';

type Locator = Readonly<{ original: string; sequence: string; kind: 'entry' | 'clear' }>;
type Frontier = Readonly<{ canonical: string; original: string }>;
type Fold = Readonly<{ generation: string; frontier: Frontier; winner: Locator | null; digest: string | null }>;
type Verification =
  | Readonly<{ state: 'scanning'; sealTransactionId: string; fold: Fold }>
  | Readonly<{ state: 'matched'; sealTransactionId: string }>;
type Readback =
  | Readonly<{ state: 'scanning'; fold?: Fold }>
  | Readonly<{ state: 'folded'; generation: string; digest: string; verification?: Verification }>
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

function advanceFold(generation: string, previous: Fold | undefined, frontier: Frontier, current: Locator | null) {
  const groupChanged = previous !== undefined && previous.frontier.canonical !== frontier.canonical;
  const retained = groupChanged ? null : previous?.winner;
  const winner = newestEntryState([
    ...(retained ? [stateCandidate(retained)] : []),
    ...(current ? [stateCandidate(current)] : []),
  ]);
  if (winner === 'not_proven') return null;
  return {
    generation,
    frontier,
    winner: winner?.locator ?? null,
    digest: groupChanged ? finishGroup(previous) : (previous?.digest ?? null),
  };
}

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

    const args = [
      source.route,
      source.collectionId,
      plan.generation,
      previous?.frontier.canonical ?? null,
      previous?.frontier.original ?? null,
    ];
    let next: Readback;
    if (readback.state === 'folded') {
      const [row] = (await tx.query<Frontier>(libraryIdentitySQL.ownerVerificationPage, args)).rows;
      const sealTransactionId = seal.transactionId;
      if (row) {
        const truth = await readOwnerOriginalTruth(tx, source.accountId, row.original, { boundedPin: true });
        const state = currentOwnerState([truth]);
        if (truth.families.label === null || state.status !== 'complete') return noEffect('blocked');
        const current = state.state ?? state.clear;
        const fold = advanceFold(
          plan.generation,
          previous,
          row,
          current
            ? {
                original: current.original,
                sequence: current.sequence.toString(),
                kind: state.state ? 'entry' : 'clear',
              }
            : null,
        );
        if (!fold) return noEffect('blocked');
        next = { ...readback, verification: { state: 'scanning', sealTransactionId, fold } };
      } else {
        if (!previous || finishGroup(previous) !== readback.digest) return noEffect('blocked');
        next = { ...readback, verification: { state: 'matched', sealTransactionId } };
      }
    } else {
      const [row] = (
        await tx.query<
          Frontier & { live: boolean; sequence: string | null; pinned: boolean; clear_sequence: string | null }
        >(libraryIdentitySQL.ownerStatePage, [...args, source.accountId])
      ).rows;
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
        const fold = advanceFold(
          plan.generation,
          previous,
          { canonical: row.canonical, original: row.original },
          current?.locator ?? null,
        );
        if (!fold) return noEffect('blocked');
        next = { state: 'scanning', fold };
      }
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
