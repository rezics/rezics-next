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
import { withReadTransaction } from '../semantic/read.ts';
import { lockFollowCountFollower } from './adapters/follow-count-target.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import { applyMappedFollowPair } from './follow-identity.ts';
import type { LiveLibrarySource } from './identity-epoch-participant.ts';
import { foreignFollowNewAccountBinding, type ForeignFollowNewSource } from './identity-foreign-follow-new-account.ts';
import pick from './identity-foreign-follow-new-target-pick.sql';
import accountCurrent from './identity-foreign-follow-new-target-account-current.sql';
import targetReceipt from './identity-foreign-follow-new-target-receipt.sql';
import copy from './identity-foreign-follow-new-target-copy.sql';
import refresh from './identity-foreign-follow-new-target-refresh.sql';
import { withMappingFollowWork } from './identity-mapping-follow-work.ts';

export type ForeignFollowNewTargetSource = ForeignFollowNewSource &
  Readonly<{
    account: IdentityNativeReceipt;
    accountCopy: IdentityNativeReceipt;
    revision: string;
    eligible: boolean;
  }>;
type Candidate = {
  account_id: string;
  original_tx: string;
  original_epoch: number | null;
  original_position: string | null;
  new_account_partition: number;
  new_account_epoch: number;
  new_account_position: string;
  new_account_transaction_id: string;
  new_account_revision: string;
  new_account_eligible: boolean;
  copy_tx: string | null;
  copy_epoch: number | null;
  copy_position: string | null;
};
export function foreignFollowNewTargetBinding(job: IdentityJobRef, input: ForeignFollowNewTargetSource): string {
  const { account, accountCopy, revision, eligible } = input;
  const accountBinding = foreignFollowNewAccountBinding(job, input);
  return createHash('sha256').update(json({ accountBinding, account, accountCopy, revision, eligible })).digest('hex');
}

export function foreignFollowNewAccountCurrentArgs(job: IdentityJobRef, input: ForeignFollowNewTargetSource) {
  const { account, accountId, unit, revision, eligible } = input;
  const { original, terminal } = input.change;
  return [
    account.partition,
    job.jobId,
    job.epoch.toString(),
    unit,
    foreignFollowNewAccountBinding(job, input),
    routeOf(accountId),
    accountId,
    original,
    routeOf(terminal),
    terminal,
    account.epoch,
    account.position.toString(),
    account.transactionId,
    revision,
    eligible,
  ];
}

const observed = new WeakMap<ForeignFollowNewTargetSource, { pool: Pool; job: IdentityJobRef }>();

/** Bind the original's committed account-copy transaction, without relying on the job-home cursor alone. */
export async function readForeignFollowNewTargetSource(
  tx: CommandTransaction,
  job: IdentityJobRef,
  unit: number,
  change: IdentityChange,
): Promise<ForeignFollowNewTargetSource | false | null> {
  const route = routeOf(change.original);
  if (route === null) return false;
  const partition = partitionOf(route);
  if (currentCommand(tx).partition !== partition) return false;
  const [row] = (await tx.query<Candidate>(pick.sql, [partition, job.jobId, job.epoch.toString(), unit])).rows;
  if (!row) return null;
  if (!row.original_epoch || !row.original_position || !row.copy_tx || !row.copy_epoch || !row.copy_position)
    return false;
  const value = Object.freeze({
    unit,
    accountId: row.account_id,
    change: Object.freeze({ ...change }),
    source: Object.freeze({
      partition,
      transactionId: row.original_tx,
      epoch: row.original_epoch,
      position: BigInt(row.original_position),
    }),
    account: Object.freeze({
      partition: row.new_account_partition,
      transactionId: row.new_account_transaction_id,
      epoch: row.new_account_epoch,
      position: BigInt(row.new_account_position),
    }),
    accountCopy: Object.freeze({
      partition,
      transactionId: row.copy_tx,
      epoch: row.copy_epoch,
      position: BigInt(row.copy_position),
    }),
    revision: row.new_account_revision,
    eligible: row.new_account_eligible,
  });
  observed.set(value, { pool: currentCommandResources(tx).pool, job: { ...job } });
  return value;
}

const accountWork: WorkDimensions = {
  candidateKeys: 0,
  witnessKeys: 0,
  identityMetadataRows: 0,
  nativeRows: 16,
  nativePoints: 10,
  statements: 8,
  emptySeeks: 8,
  bytes: 8 * 1024,
};
const targetApply: WorkDimensions = {
  ...accountWork,
  nativeRows: 48,
  nativePoints: 28,
  statements: 32,
  emptySeeks: 18,
  bytes: 32 * 1024,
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
  nativePoints: 16,
  statements: 16,
};
const wake = (job: IdentityJobRef, partition: number) => ({
  type: IDENTITY_EPOCH_ADMITTED,
  data: { jobId: job.jobId, epoch: job.epoch.toString(), partition },
});

/** Apply only a currently evidenced account replacement. Outgoing acknowledgement belongs to its account owner. */
export async function applyForeignFollowNewTarget(
  pool: Pool,
  job: IdentityJobRef,
  input: ForeignFollowNewTargetSource,
  frame: LiveLibrarySource,
): Promise<boolean> {
  const proof = observed.get(input);
  if (!proof || proof.pool !== pool || proof.job.jobId !== job.jobId || proof.job.epoch !== job.epoch) return false;
  const { accountId, account, accountCopy, change, eligible, revision, source, unit } = input;
  const { original, previousTerminal, terminal } = change;
  const accountRoute = routeOf(accountId);
  const targetRoute = routeOf(terminal);
  if (
    accountRoute === null ||
    targetRoute === null ||
    account.partition !== partitionOf(accountRoute) ||
    previousTerminal === terminal
  )
    return false;
  const { run, context } = frame;
  const deadline = context.deadline;
  const current = await withMappingFollowWork(frame, accountWork, () =>
    withReadTransaction(
      pool,
      async (tx) => (await tx.query(accountCurrent.sql, foreignFollowNewAccountCurrentArgs(job, input))).rowCount === 1,
      deadline,
    ),
  );
  if (current === null) return false;
  if (!current) {
    const reopened = await withMappingFollowWork(frame, sourceCopy, () =>
      run(pool, { maintenance: true, partition: source.partition, deadline }, async (tx) => {
        const result = await tx.query(refresh.sql, [
          source.partition,
          job.jobId,
          job.epoch.toString(),
          unit,
          accountId,
          accountCopy.transactionId,
          accountCopy.epoch,
          accountCopy.position.toString(),
        ]);
        if (result.rowCount !== 1) return noEffect(false);
        return { value: true, events: [wake(job, source.partition)] };
      }),
    );
    return reopened?.value ?? false;
  }
  const target = partitionOf(targetRoute);
  const binding = foreignFollowNewTargetBinding(job, input);
  const key = [target, job.jobId, job.epoch.toString(), unit, binding];
  const outcome = await withMappingFollowWork(
    frame,
    targetApply,
    () =>
      run<IdentityNativeReceipt | 'applied' | 'waiting'>(
        pool,
        { maintenance: true, partition: target, deadline },
        async (tx, { transactionId }) => {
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
              prior.target_id === terminal && prior.epoch && prior.position && prior.transaction_id
                ? {
                    partition: target,
                    epoch: prior.epoch,
                    position: BigInt(prior.position),
                    transactionId: prior.transaction_id,
                  }
                : 'waiting',
            );
          const [group] = (
            await tx.query<{ generation: string }>(
              `SELECT g.generation::text FROM semantic.identity_epoch_group g
         JOIN core.partition p ON p.partition_no=g.partition_no AND p.epoch=g.owner_epoch
          AND p.write_state='active' AND p.moved_to IS NULL
         WHERE (g.partition_no,g.terminal,g.pending_job,g.pending_epoch)=($1,$2,$3,$4)`,
              [target, terminal, job.jobId, job.epoch.toString()],
            )
          ).rows;
          if (!group) return noEffect('waiting');
          await identityEpochStore().admitHomeEffect(tx, {
            kind: 'structural',
            job,
            original: terminal,
            controlGroup: { terminal, generation: group.generation },
          });
          await lockFollowCountFollower(tx, target, accountId);
          const fence = await tx.query(
            'SELECT 1 FROM library.follow_count_terminal_follower WHERE partition_no=$1 AND account_id=$2',
            [target, accountId],
          );
          if (
            fence.rowCount ||
            !(await applyMappedFollowPair(tx, {
              original,
              targetId: terminal,
              accountId,
              revision: BigInt(revision),
              eligible,
            }))
          )
            return noEffect('waiting');
          await tx.query(
            `INSERT INTO library.identity_epoch_foreign_follow_new_target
          (partition_no,job_id,job_epoch,unit,binding_digest,target_id,transaction_id)
         VALUES($1,$2,$3,$4,$5,$6,$7)`,
            [...key, terminal, transactionId],
          );
          recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
          return { value: 'applied', events: [wake(job, target)] };
        },
      ),
    (result) => (typeof result.value === 'object' ? targetObserve : targetApply),
  );
  if (!outcome || outcome.value === 'waiting') return false;
  if (outcome.value === 'applied') return true;
  const receipt = outcome.value;
  const saved = await withMappingFollowWork(frame, sourceCopy, () =>
    run(pool, { maintenance: true, partition: source.partition, deadline }, async (tx, { transactionId }) => {
      const result = await tx.query(copy.sql, [
        source.partition,
        job.jobId,
        job.epoch.toString(),
        unit,
        accountId,
        source.transactionId,
        accountCopy.transactionId,
        accountCopy.epoch,
        accountCopy.position.toString(),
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
  return saved?.value ?? false;
}
