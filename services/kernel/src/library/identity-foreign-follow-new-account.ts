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
import { reconcileFollowCountSourceAt } from './adapters/follow-count-source.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import type { LiveLibrarySource } from './identity-epoch-participant.ts';
import pick from './identity-foreign-follow-new-account-pick.sql';
import currentAccount from './identity-foreign-follow-new-account-current.sql';
import accountReceipt from './identity-foreign-follow-new-account-receipt.sql';
import copy from './identity-foreign-follow-new-account-copy.sql';
import { withMappingFollowWork } from './identity-mapping-follow-work.ts';

export type ForeignFollowNewSource = Readonly<{
  unit: number;
  accountId: string;
  change: IdentityChange;
  source: IdentityNativeReceipt;
}>;

export function foreignFollowNewAccountBinding(job: IdentityJobRef, input: ForeignFollowNewSource): string {
  const { unit, accountId, change, source } = input;
  return createHash('sha256')
    .update(json({ job, unit, accountId, change, source, disposition: 'NEW' }))
    .digest('hex');
}

const observed = new WeakMap<ForeignFollowNewSource, { pool: Pool; job: IdentityJobRef }>();
type Replacement = Pick<IdentityNativeReceipt, 'epoch' | 'position' | 'transactionId'> & {
  revision: string;
  eligible: boolean;
};

export async function readForeignFollowNewAccountSource(
  tx: CommandTransaction,
  job: IdentityJobRef,
  unit: number,
  change: IdentityChange,
): Promise<ForeignFollowNewSource | false | null> {
  const route = routeOf(change.original);
  if (route === null) return false;
  const home = partitionOf(route);
  if (currentCommand(tx).partition !== home) return false;
  const [row] = (
    await tx.query<{
      account_id: string;
      source_transaction: string;
      source_epoch: number | null;
      source_position: string | null;
    }>(pick.sql, [home, job.jobId, job.epoch.toString(), unit])
  ).rows;
  if (!row) return null;
  if (!row.source_epoch || !row.source_position) return false;
  const value = Object.freeze({
    unit,
    accountId: row.account_id,
    change: Object.freeze({ ...change }),
    source: Object.freeze({
      partition: home,
      transactionId: row.source_transaction,
      epoch: row.source_epoch,
      position: BigInt(row.source_position),
    }),
  });
  observed.set(value, { pool: currentCommandResources(tx).pool, job: { ...job } });
  return value;
}

const accountWork: WorkDimensions = {
  candidateKeys: 0,
  nativeRows: 48,
  nativePoints: 31,
  statements: 30,
  bytes: 32 * 1024,
  emptySeeks: 18,
  witnessKeys: 0,
  identityMetadataRows: 0,
};
const accountRead: WorkDimensions = {
  ...accountWork,
  nativePoints: 20,
  statements: 18,
  bytes: 16 * 1024,
  emptySeeks: 13,
};
const sourceCopy: WorkDimensions = {
  ...accountRead,
  nativeRows: 24,
  nativePoints: 15,
  statements: 16,
};
const wake = (job: IdentityJobRef, partition: number) => ({
  type: IDENTITY_EPOCH_ADMITTED,
  data: { jobId: job.jobId, epoch: job.epoch.toString(), partition },
});

/** Establish the account's current replacement and destination locator before any NEW target write. */
export async function retainForeignFollowNewAccount(
  pool: Pool,
  job: IdentityJobRef,
  input: ForeignFollowNewSource,
  frame: LiveLibrarySource,
): Promise<boolean> {
  const proof = observed.get(input);
  if (!proof || proof.pool !== pool || proof.job.jobId !== job.jobId || proof.job.epoch !== job.epoch) return false;
  const { unit, accountId, change, source } = input;
  const { original, previousTerminal, terminal } = change;
  const accountRoute = routeOf(accountId);
  const terminalRoute = routeOf(terminal);
  if (accountRoute === null || terminalRoute === null || previousTerminal === terminal) return false;
  const accountHome = partitionOf(accountRoute);
  const { run, context } = frame;
  const deadline = context.deadline;
  const binding = foreignFollowNewAccountBinding(job, input);
  const key = [accountHome, job.jobId, job.epoch.toString(), unit, binding];
  const staged = await withMappingFollowWork(
    frame,
    accountWork,
    () =>
      run<Replacement | 'staged' | 'waiting'>(
        pool,
        { maintenance: true, partition: accountHome, deadline },
        async (tx, { transactionId }) => {
          const [current] = (
            await tx.query<{ revision: string; eligible: boolean; current: boolean }>(currentAccount.sql, [
              accountRoute,
              accountId,
              original,
            ])
          ).rows;
          if (!current) return noEffect('waiting');
          const [prior] = (
            await tx.query<{
              target_id: string;
              revision: string;
              eligible: boolean;
              epoch: number | null;
              position: string | null;
              transaction_id: string | null;
            }>(accountReceipt.sql, [...key, accountRoute, accountId, original, terminalRoute])
          ).rows;
          if (
            prior?.target_id === terminal &&
            current.current &&
            prior.revision === current.revision &&
            prior.eligible === current.eligible &&
            prior.epoch &&
            prior.position &&
            prior.transaction_id
          ) {
            return noEffect({
              revision: prior.revision,
              eligible: prior.eligible,
              epoch: prior.epoch,
              position: BigInt(prior.position),
              transactionId: prior.transaction_id,
            });
          }
          const replacement = await reconcileFollowCountSourceAt(tx, {
            accountId,
            targetType: 'subject',
            targetId: original,
          });
          if (!replacement) throw new Error('Locked NEW follow replacement lost its native source');
          await tx.query(
            `INSERT INTO library.follow_count_destination
           (route,account_id,target_type,original_id,destination_route,destination_id)
           VALUES($1,$2,'subject',$3,$4,$5) ON CONFLICT DO NOTHING`,
            [accountRoute, accountId, original, terminalRoute, terminal],
          );
          const saved = await tx.query(
            `INSERT INTO library.identity_epoch_foreign_follow_new_account AS r
           (partition_no,job_id,job_epoch,unit,binding_digest,target_id,revision,eligible,transaction_id)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (partition_no,job_id,job_epoch,unit,binding_digest) DO UPDATE
             SET revision=excluded.revision,eligible=excluded.eligible,transaction_id=excluded.transaction_id
             WHERE r.target_id=excluded.target_id AND r.revision<=excluded.revision
           RETURNING r.revision`,
            [...key, terminal, replacement.revision, replacement.eligible, transactionId],
          );
          if (saved.rowCount !== 1) throw new Error('NEW follow replacement lost its native account owner');
          recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
          return { value: 'staged', events: [wake(job, accountHome)] };
        },
      ),
    (result) => (typeof result.value === 'object' ? accountRead : accountWork),
  );
  if (!staged || staged.value === 'waiting') return false;
  if (staged.value === 'staged') return true;
  const receipt = staged.value;
  const saved = await withMappingFollowWork(frame, sourceCopy, () =>
    run(pool, { maintenance: true, partition: source.partition, deadline }, async (tx, { transactionId }) => {
      const result = await tx.query(copy.sql, [
        source.partition,
        job.jobId,
        job.epoch.toString(),
        unit,
        accountId,
        source.transactionId,
        source.epoch,
        source.position.toString(),
        accountHome,
        receipt.epoch,
        receipt.position.toString(),
        receipt.transactionId,
        receipt.revision,
        receipt.eligible,
        transactionId,
      ]);
      if (result.rowCount !== 1) return noEffect(false);
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      return { value: true, events: [wake(job, source.partition)] };
    }),
  );
  return saved?.value ?? false;
}
