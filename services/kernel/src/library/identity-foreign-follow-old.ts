import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { currentCommand, currentCommandResources, noEffect, type CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  identityEpochStore,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type {
  IdentityChange,
  IdentityJobRef,
  IdentityNativeReceipt,
} from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { lockFollowCountFollower } from './adapters/follow-count-target.ts';
import { withdrawMappedFollowPair } from './follow-identity.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import type { LiveLibrarySource } from './identity-epoch-participant.ts';
import pick from './identity-foreign-follow-old-pick.sql';
import targetReceipt from './identity-foreign-follow-old-target.sql';
import settle from './identity-foreign-follow-old-settle.sql';
import { withMappingFollowWork } from './identity-mapping-follow-work.ts';

export type ForeignFollowOldSource = Readonly<{
  unit: number;
  accountId: string;
  change: IdentityChange;
  source: IdentityNativeReceipt;
}>;

const sourceProofs = new WeakMap<ForeignFollowOldSource, { pool: Pool; job: IdentityJobRef }>();

/** Read the next committed recipient at the original's actual writer home. */
export async function readForeignFollowOldSource(
  tx: CommandTransaction,
  job: IdentityJobRef,
  unit: number,
  change: IdentityChange,
): Promise<ForeignFollowOldSource | false | null> {
  const originalRoute = routeOf(change.original);
  if (originalRoute === null) return false;
  const partition = partitionOf(originalRoute);
  if (currentCommand(tx).partition !== partition) return false;
  const [next] = (
    await tx.query<{
      account_id: string;
      source_transaction: string;
      source_epoch: number | null;
      source_position: string | null;
    }>(pick.sql, [partition, job.jobId, job.epoch.toString(), unit])
  ).rows;
  if (!next) return null;
  if (!next.source_epoch || !next.source_position) return false;
  const value = Object.freeze({
    unit,
    accountId: next.account_id,
    change: Object.freeze({ ...change }),
    source: Object.freeze({
      partition,
      transactionId: next.source_transaction,
      epoch: next.source_epoch,
      position: BigInt(next.source_position),
    }),
  });
  sourceProofs.set(value, { pool: currentCommandResources(tx).pool, job: { ...job } });
  return value;
}

type TargetResult = 'applied' | 'waiting' | IdentityNativeReceipt;

const targetApply: WorkDimensions = {
  candidateKeys: 0,
  nativeRows: 48,
  nativePoints: 30,
  statements: 30,
  bytes: 32 * 1024,
  emptySeeks: 18,
  witnessKeys: 0,
  identityMetadataRows: 0,
};
const targetObserve: WorkDimensions = {
  ...targetApply,
  nativePoints: 12,
  statements: 12,
  bytes: 8 * 1024,
  emptySeeks: 8,
};
const sourceCopy: WorkDimensions = {
  ...targetObserve,
  nativeRows: 24,
  nativePoints: 17,
  statements: 16,
};
const wake = (job: IdentityJobRef, partition: number) => ({
  type: IDENTITY_EPOCH_ADMITTED,
  data: { jobId: job.jobId, epoch: job.epoch.toString(), partition },
});

/** The OLD target applies just its withdrawn pair under native pending predecessor admission. */
export async function applyForeignFollowOldTarget(
  pool: Pool,
  job: IdentityJobRef,
  input: ForeignFollowOldSource,
  frame: LiveLibrarySource,
): Promise<boolean> {
  const provenance = sourceProofs.get(input);
  if (
    !provenance ||
    provenance.pool !== pool ||
    provenance.job.jobId !== job.jobId ||
    provenance.job.epoch !== job.epoch
  )
    return false;
  const { unit, accountId, change, source } = input;
  const { original, previousTerminal, terminal } = change;
  const originalRoute = routeOf(original);
  const targetRoute = routeOf(previousTerminal);
  if (
    originalRoute === null ||
    targetRoute === null ||
    routeOf(accountId) === null ||
    source.partition !== partitionOf(originalRoute) ||
    previousTerminal === terminal
  )
    return false;
  const target = partitionOf(targetRoute);
  const { run, context } = frame;
  const deadline = context.deadline;
  const binding = createHash('sha256')
    .update(json({ job, unit, accountId, change, source, disposition: 'OLD' }))
    .digest('hex');
  const key = [target, job.jobId, job.epoch.toString(), unit, binding];
  const dispatched = await withMappingFollowWork(
    frame,
    targetApply,
    () =>
      run<TargetResult>(pool, { maintenance: true, partition: target, deadline }, async (tx, { transactionId }) => {
        const [prior] = (
          await tx.query<{
            target_id: string;
            epoch: number | null;
            position: string | null;
            transaction_id: string | null;
          }>(targetReceipt.sql, key)
        ).rows;
        if (prior)
          return noEffect(
            prior.target_id === previousTerminal && prior.epoch && prior.position && prior.transaction_id
              ? {
                  partition: target,
                  epoch: prior.epoch,
                  position: BigInt(prior.position),
                  transactionId: prior.transaction_id,
                }
              : 'waiting',
          );
        const [owner] = (
          await tx.query<{ generation: string }>(
            `SELECT g.generation::text FROM semantic.identity_epoch_group g
         JOIN core.partition p ON p.partition_no=g.partition_no AND p.epoch=g.owner_epoch
           AND p.write_state='active' AND p.moved_to IS NULL
         WHERE (g.partition_no,g.terminal,g.pending_job,g.pending_epoch)=($1,$2,$3,$4)`,
            [target, previousTerminal, job.jobId, job.epoch.toString()],
          )
        ).rows;
        if (!owner) return noEffect('waiting');
        await identityEpochStore().admitHomeEffect(tx, {
          kind: 'structural',
          job,
          original: previousTerminal,
          controlGroup: { terminal: previousTerminal, generation: owner.generation },
        });
        await lockFollowCountFollower(tx, target, accountId);
        await withdrawMappedFollowPair(tx, original, previousTerminal, accountId);
        await tx.query(
          `INSERT INTO library.identity_epoch_foreign_follow_old_target
         (partition_no,job_id,job_epoch,unit,binding_digest,target_id,transaction_id)
         VALUES($1,$2,$3,$4,$5,$6,$7)`,
          [...key, previousTerminal, transactionId],
        );
        recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
        return { value: 'applied', events: [wake(job, target)] };
      }),
    (result) => (result.value === 'applied' || result.value === 'waiting' ? targetApply : targetObserve),
  );
  if (!dispatched || dispatched.value === 'waiting') return false;
  if (dispatched.value === 'applied') return true;
  const receipt = dispatched.value;
  const copied = await withMappingFollowWork(frame, sourceCopy, () =>
    run(pool, { maintenance: true, partition: source.partition, deadline }, async (tx, { transactionId }) => {
      const result = await tx.query(settle.sql, [
        source.partition,
        job.jobId,
        job.epoch.toString(),
        unit,
        accountId,
        source.transactionId,
        source.epoch,
        source.position.toString(),
        receipt.partition,
        receipt.epoch,
        receipt.position.toString(),
        receipt.transactionId,
        transactionId,
      ]);
      if (result.rowCount !== 1) return noEffect(false);
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      return { value: true, events: [wake(job, source.partition)] };
    }),
  );
  return copied?.value ?? false;
}
