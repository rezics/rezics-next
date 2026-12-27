import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { currentCommand, currentCommandResources, noEffect, type CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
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
import { lockCountOwner } from './adapters/follow-count-source.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import type { LiveLibrarySource } from './identity-epoch-participant.ts';
import {
  foreignFollowNewAccountCurrentArgs,
  foreignFollowNewTargetBinding,
  type ForeignFollowNewTargetSource,
} from './identity-foreign-follow-new-target.ts';
import targetReceipt from './identity-foreign-follow-new-target-receipt.sql';
import accountCurrent from './identity-foreign-follow-new-target-account-current.sql';
import pick from './identity-foreign-follow-new-ack-pick.sql';
import ackReceipt from './identity-foreign-follow-new-ack-receipt.sql';
import consume from './identity-foreign-follow-new-ack-consume.sql';
import settle from './identity-foreign-follow-new-ack-settle.sql';
import refresh from './identity-foreign-follow-new-ack-refresh.sql';
import { withMappingFollowWork as turn } from './identity-mapping-follow-work.ts';

export type ForeignFollowNewAckSource = ForeignFollowNewTargetSource &
  Readonly<{ target: IdentityNativeReceipt; targetCopy: IdentityNativeReceipt }>;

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
  new_target_partition: number;
  new_target_epoch: number;
  new_target_position: string;
  new_target_transaction_id: string;
  target_copy_tx: string | null;
  target_copy_epoch: number | null;
  target_copy_position: string | null;
};
const observed = new WeakMap<ForeignFollowNewAckSource, { pool: Pool; job: IdentityJobRef }>();

export async function readForeignFollowNewAckSource(
  tx: CommandTransaction,
  job: IdentityJobRef,
  unit: number,
  change: IdentityChange,
): Promise<ForeignFollowNewAckSource | false | null> {
  const route = routeOf(change.original);
  if (route === null) return false;
  const home = partitionOf(route);
  if (currentCommand(tx).partition !== home) return false;
  const [row] = (await tx.query<Candidate>(pick.sql, [home, job.jobId, job.epoch.toString(), unit])).rows;
  if (!row) return null;
  if (
    !row.original_epoch ||
    !row.original_position ||
    !row.copy_tx ||
    !row.copy_epoch ||
    !row.copy_position ||
    !row.target_copy_tx ||
    !row.target_copy_epoch ||
    !row.target_copy_position
  )
    return false;
  const receipt = (partition: number, transactionId: string, epoch: number, position: string) =>
    Object.freeze({ partition, transactionId, epoch, position: BigInt(position) });
  const value = Object.freeze({
    unit,
    accountId: row.account_id,
    change: Object.freeze({ ...change }),
    source: receipt(home, row.original_tx, row.original_epoch, row.original_position),
    account: receipt(
      row.new_account_partition,
      row.new_account_transaction_id,
      row.new_account_epoch,
      row.new_account_position,
    ),
    accountCopy: receipt(home, row.copy_tx, row.copy_epoch, row.copy_position),
    revision: row.new_account_revision,
    eligible: row.new_account_eligible,
    target: receipt(
      row.new_target_partition,
      row.new_target_transaction_id,
      row.new_target_epoch,
      row.new_target_position,
    ),
    targetCopy: receipt(home, row.target_copy_tx, row.target_copy_epoch, row.target_copy_position),
  });
  observed.set(value, { pool: currentCommandResources(tx).pool, job: { ...job } });
  return value;
}

const targetRead: WorkDimensions = {
  candidateKeys: 0,
  witnessKeys: 0,
  identityMetadataRows: 0,
  nativeRows: 12,
  nativePoints: 8,
  statements: 8,
  emptySeeks: 8,
  bytes: 8 * 1024,
};
const accountApply: WorkDimensions = {
  ...targetRead,
  nativeRows: 38,
  nativePoints: 25,
  statements: 27,
  emptySeeks: 16,
  bytes: 24 * 1024,
};
const accountRead: WorkDimensions = { ...accountApply, nativePoints: 12, statements: 14, emptySeeks: 9 };
const sourceCopy: WorkDimensions = { ...accountRead, nativeRows: 22, nativePoints: 15, statements: 16 };
const wake = (job: IdentityJobRef, partition: number) => ({
  type: IDENTITY_EPOCH_ADMITTED,
  data: { jobId: job.jobId, epoch: job.epoch.toString(), partition },
});
type NativeRow = { epoch: number | null; position: string | null; transaction_id: string | null };

export async function acknowledgeForeignFollowNewTarget(
  pool: Pool,
  job: IdentityJobRef,
  input: ForeignFollowNewAckSource,
  frame: LiveLibrarySource,
): Promise<boolean> {
  const proof = observed.get(input);
  if (!proof || proof.pool !== pool || proof.job.jobId !== job.jobId || proof.job.epoch !== job.epoch) return false;
  const { account, accountId, change, revision, source, target, targetCopy, unit } = input;
  const accountRoute = routeOf(accountId);
  const targetRoute = routeOf(change.terminal);
  if (
    accountRoute === null ||
    targetRoute === null ||
    account.partition !== partitionOf(accountRoute) ||
    target.partition !== partitionOf(targetRoute)
  )
    return false;

  const {
    run,
    context: { deadline },
  } = frame;
  const targetBinding = foreignFollowNewTargetBinding(job, input);
  const unitKey = [job.jobId, job.epoch.toString(), unit];
  const verified = await turn(frame, targetRead, () =>
    withReadTransaction(
      pool,
      async (tx) => {
        const [row] = (
          await tx.query<NativeRow & { target_id: string }>(targetReceipt.sql, [
            target.partition,
            ...unitKey,
            targetBinding,
          ])
        ).rows;
        return (
          row?.target_id === change.terminal &&
          row.epoch === target.epoch &&
          row.position === target.position.toString() &&
          row.transaction_id === target.transactionId
        );
      },
      deadline,
    ),
  );
  if (!verified) return false;

  const binding = createHash('sha256').update(json({ targetBinding, target, targetCopy })).digest('hex');
  const ackKey = [account.partition, ...unitKey, binding];
  const outcome = await turn(
    frame,
    accountApply,
    () =>
      run<IdentityNativeReceipt | 'applied' | 'refresh' | 'waiting'>(
        pool,
        { maintenance: true, partition: account.partition, deadline },
        async (tx, { transactionId }) => {
          const owner = await lockCountOwner(tx, accountId);
          const [prior] = (await tx.query<NativeRow & { account_id: string }>(ackReceipt.sql, ackKey)).rows;
          if (prior)
            return noEffect(
              prior.account_id === accountId && prior.epoch && prior.position && prior.transaction_id
                ? {
                    partition: account.partition,
                    epoch: prior.epoch,
                    position: BigInt(prior.position),
                    transactionId: prior.transaction_id,
                  }
                : 'waiting',
            );

          if (owner.terminal) return noEffect('waiting');
          const current = await tx.query(accountCurrent.sql, foreignFollowNewAccountCurrentArgs(job, input));
          if (current.rowCount !== 1) return noEffect('refresh');
          const recorded = await tx.query(consume.sql, [
            ...ackKey,
            accountRoute,
            accountId,
            change.original,
            revision,
            input.eligible,
            targetRoute,
            change.terminal,
            transactionId,
          ]);
          if (recorded.rowCount !== 1) return noEffect('waiting');
          recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
          return { value: 'applied', events: [wake(job, account.partition)] };
        },
      ),
    (result) => (result.value === 'applied' ? accountApply : accountRead),
  );
  if (!outcome || outcome.value === 'waiting') return false;
  if (outcome.value === 'applied') return true;
  const result = outcome.value;
  const copyKey = [
    source.partition,
    ...unitKey,
    accountId,
    source.transactionId,
    targetCopy.transactionId,
    targetCopy.epoch,
    targetCopy.position.toString(),
  ];
  const saved = await turn(frame, sourceCopy, () =>
    run(pool, { maintenance: true, partition: source.partition, deadline }, async (tx, { transactionId }) => {
      const written =
        result === 'refresh'
          ? await tx.query(refresh.sql, copyKey)
          : await tx.query(settle.sql, [
              ...copyKey,
              result.epoch,
              result.position.toString(),
              result.transactionId,
              transactionId,
            ]);
      if (written.rowCount !== 1) return noEffect(false);
      if (result !== 'refresh') recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      return { value: true, events: [wake(job, source.partition)] };
    }),
  );
  return saved?.value ?? false;
}
