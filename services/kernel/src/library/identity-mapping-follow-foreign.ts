import type { Pool } from 'pg';
import { createHash } from 'node:crypto';
import { noEffect } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { pendingLibraryMappingSQL } from '../semantic/identity-pending-library-mapping-statements.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
} from '../semantic/identity-source-consumer-maintenance.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import { applyFollowIdentityPage } from './follow-identity.ts';
import type { LiveLibrarySource } from './identity-epoch-participant.ts';
import pick from './identity-mapping-follow-foreign-pick.sql';
import localCursor from './identity-mapping-follow-foreign-cursor.sql';
import copyEof from './identity-mapping-follow-foreign-eof.sql';
import verifyPage from './identity-foreign-follow-verify-page.sql';
import {
  applyForeignFollowOldTarget,
  readForeignFollowOldSource,
  type ForeignFollowOldSource,
} from './identity-foreign-follow-old.ts';
import {
  readForeignFollowNewAccountSource,
  retainForeignFollowNewAccount,
  type ForeignFollowNewSource,
} from './identity-foreign-follow-new-account.ts';
import {
  applyForeignFollowNewTarget,
  readForeignFollowNewTargetSource,
  type ForeignFollowNewTargetSource,
} from './identity-foreign-follow-new-target.ts';
import {
  acknowledgeForeignFollowNewTarget,
  readForeignFollowNewAckSource,
  type ForeignFollowNewAckSource,
} from './identity-foreign-follow-new-ack.ts';
import readTerminal from './identity-foreign-follow-terminal-read.sql';
import createTerminal from './identity-foreign-follow-terminal-create.sql';
import { withMappingFollowWork as turn } from './identity-mapping-follow-work.ts';

type Picked = {
  dispatch_after_unit: number;
  scope_digest: string;
  unit: number;
  original: string;
  previous_terminal: string;
  terminal: string;
  mapping_partition: number;
  mapping_epoch: number;
  mapping_position: string;
  mapping_transaction_id: string;
  transaction_id: string;
  verified: boolean;
};
type Delivery = {
  binding_digest: string;
  disposition: 'OLD' | 'NEW';
  after_partition: number | null;
  after_account: string | null;
  exhausted: boolean;
  epoch: number | null;
  position: string | null;
  transaction_id: string | null;
};
type OwnerTurn =
  | 'progress'
  | 'waiting'
  | { eof: IdentityNativeReceipt; terminal: IdentityNativeReceipt }
  | { old: ForeignFollowOldSource }
  | { nextAccount: ForeignFollowNewSource }
  | { nextTarget: ForeignFollowNewTargetSource }
  | { nextAck: ForeignFollowNewAckSource };

// One real command per boundary, including Core checkout, callbacks and cleanup.
// The owner stage reserves one recipient. Reading its current Mapping identity is a point.
const selectionWork: WorkDimensions = {
  candidateKeys: 0,
  nativeRows: 24,
  nativePoints: 22,
  statements: 16,
  bytes: 16 * 1024,
  emptySeeks: 13,
  witnessKeys: 0,
  identityMetadataRows: 0,
};
const ownerWork: WorkDimensions = {
  ...selectionWork,
  candidateKeys: 1,
  nativeRows: 72,
  nativePoints: 66,
  statements: 39,
  bytes: 48 * 1024,
  emptySeeks: 26,
};
const observedOwnerWork: WorkDimensions = {
  ...selectionWork,
  nativeRows: 44,
  nativePoints: 39,
  statements: 22,
  emptySeeks: 18,
};
const eofWork: WorkDimensions = {
  ...selectionWork,
  nativeRows: 21,
  nativePoints: 18,
  statements: 14,
};

const effect = (job: IdentityJobRef, partition: number) => ({
  type: IDENTITY_EPOCH_ADMITTED,
  data: { jobId: job.jobId, epoch: job.epoch.toString(), partition },
});

/** Advance an original-home cursor after releasing the job-home selection.
 * Split recipients remain native obligations even after the original inventory reaches EOF.
 */
export async function advanceForeignLibraryMappingFollows(
  pool: Pool,
  job: IdentityJobRef,
  source: LiveLibrarySource,
): Promise<boolean> {
  const { context, work, run } = source;
  const { deadline } = context;
  if (
    Date.now() >= deadline ||
    isPrepaidIdentitySourceConsumerMaintenance(pool) ||
    identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, deadline) !== work
  )
    return false;
  const home = identityJobPartition(job);
  const key = [home, job.jobId, job.epoch.toString()];
  const dispatch = await turn(source, selectionWork, () =>
    run(pool, { maintenance: true, partition: home, deadline }, async (tx, { transactionId }) => {
      const rows = await tx.query<Picked>(pick.sql, key);
      const [next] = rows.rows;
      if (rows.rows.length !== 1 || !next) return noEffect(null);
      if (next.dispatch_after_unit === next.unit) return noEffect(next);
      const rotated = await tx.query(
        `UPDATE library.identity_epoch_mapping_follow_cursor
         SET dispatch_after_unit=$4,transaction_id=$5
         WHERE (partition_no,job_id,job_epoch)=($1,$2,$3) AND exhausted`,
        [...key, next.unit, transactionId],
      );
      if (rotated.rowCount !== 1) throw new Error('Foreign Library follow rotation lost its job home');
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      return { value: next, events: [effect(job, home)] };
    }),
  );
  if (!dispatch) return false;
  const selected = dispatch.value;
  if (!selected) {
    // Enrollment has reached EOF and no delivery remains. Verify one original
    // in unit order, then persist the exact prefix in the same native cursor.
    const proof = await turn(source, selectionWork, () =>
      run(pool, { maintenance: true, partition: home, deadline }, async (tx, { transactionId }) => {
        const updated = await tx.query(verifyPage.sql, [...key, transactionId]);
        if (updated.rowCount !== 1) return noEffect(false);
        recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
        return { value: true, events: [effect(job, home)] };
      }),
    );
    return proof?.value === true;
  }
  if (!selected.verified) return false;
  const route = routeOf(selected.original);
  const owner = selected.mapping_partition;
  if (route === null || partitionOf(route) !== owner || owner === home) return false;
  const ownerKey = [owner, job.jobId, job.epoch.toString(), selected.unit];
  const change = {
    original: selected.original,
    previousTerminal: selected.previous_terminal,
    terminal: selected.terminal,
  };
  const binding = createHash('sha256')
    .update(
      json([
        job,
        selected.unit,
        selected.scope_digest,
        selected.transaction_id,
        change,
        owner,
        selected.mapping_epoch,
        selected.mapping_position,
        selected.mapping_transaction_id,
      ]),
    )
    .digest('hex');

  const applied = await turn(
    source,
    ownerWork,
    () =>
      run<OwnerTurn>(pool, { maintenance: true, partition: owner, deadline }, async (tx, { transactionId }) => {
        const { rows } = await tx.query<{
          terminal: string;
          ownerEpoch: number;
          position: string;
          transactionId: string;
          unit: number;
        }>(pendingLibraryMappingSQL.affected + '\nFOR SHARE OF m,f', [
          route,
          change.original,
          job.jobId,
          job.epoch.toString(),
          selected.scope_digest,
        ]);
        const [mapping] = rows;
        if (
          rows.length !== 1 ||
          !mapping ||
          mapping.terminal !== change.terminal ||
          mapping.unit !== selected.unit ||
          mapping.ownerEpoch !== selected.mapping_epoch ||
          mapping.position !== selected.mapping_position ||
          mapping.transactionId !== selected.mapping_transaction_id
        )
          return noEffect('waiting');
        const [saved] = (await tx.query<Delivery>(localCursor.sql, ownerKey)).rows;
        if (saved && (saved.binding_digest !== binding || !saved.transaction_id || !saved.epoch || !saved.position))
          return noEffect('waiting');
        if (saved?.exhausted) {
          const pending = await readForeignFollowOldSource(tx, job, selected.unit, change);
          if (pending === false) return noEffect('waiting');
          if (pending) return noEffect({ old: pending });
          const account = await readForeignFollowNewAccountSource(tx, job, selected.unit, change);
          if (account === false) return noEffect('waiting');
          if (account) return noEffect({ nextAccount: account });
          const target = await readForeignFollowNewTargetSource(tx, job, selected.unit, change);
          if (target === false) return noEffect('waiting');
          if (target) return noEffect({ nextTarget: target });
          const ack = await readForeignFollowNewAckSource(tx, job, selected.unit, change);
          if (ack === false) return noEffect('waiting');
          if (ack) return noEffect({ nextAck: ack });

          const deliveryKey = [...ownerKey, saved.transaction_id];
          const [terminal] = (
            await tx.query<{
              delivery_transaction_id: string;
              epoch: number | null;
              position: string | null;
              transaction_id: string | null;
            }>(readTerminal.sql, deliveryKey)
          ).rows;
          if (!terminal) {
            const recorded = await tx.query(createTerminal.sql, [...deliveryKey, transactionId]);
            if (recorded.rowCount !== 1) return noEffect('waiting');
            recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
            return { value: 'progress', events: [effect(job, owner)] };
          }
          if (
            terminal.delivery_transaction_id !== saved.transaction_id ||
            !terminal.epoch ||
            !terminal.position ||
            !terminal.transaction_id
          )
            return noEffect('waiting');
          return noEffect({
            eof: {
              partition: owner,
              epoch: saved.epoch!,
              position: BigInt(saved.position!),
              transactionId: saved.transaction_id!,
            },
            terminal: {
              partition: owner,
              epoch: terminal.epoch,
              position: BigInt(terminal.position),
              transactionId: terminal.transaction_id,
            },
          });
        }

        const action = saved?.disposition ?? 'OLD';
        const page = await applyFollowIdentityPage(tx, {
          partition: owner,
          ...change,
          disposition: action,
          after:
            saved?.after_account && saved.after_partition !== null
              ? { partition: saved.after_partition, accountId: saved.after_account }
              : null,
          limit: 1,
          mappingCursor: true,
        });
        const nextAction = page.exhausted ? 'NEW' : action;
        const nextKey = page.exhausted ? null : page.after;
        const done = page.exhausted && action === 'NEW';
        const progress = await tx.query(
          `INSERT INTO library.identity_epoch_foreign_follow_delivery AS f
         (partition_no,job_id,job_epoch,unit,original,binding_digest,disposition,
          after_partition,after_account,exhausted,transaction_id)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (partition_no,job_id,job_epoch,unit) DO UPDATE
          SET disposition=excluded.disposition,after_partition=excluded.after_partition,
           after_account=excluded.after_account,exhausted=excluded.exhausted,transaction_id=excluded.transaction_id
         WHERE f.binding_digest=excluded.binding_digest AND f.transaction_id=$12 AND NOT f.exhausted
         RETURNING unit`,
          [
            ...ownerKey,
            change.original,
            binding,
            nextAction,
            nextKey?.partition ?? null,
            nextKey?.accountId ?? null,
            done,
            transactionId,
            saved?.transaction_id ?? null,
          ],
        );
        if (progress.rowCount !== 1) throw new Error('Foreign Library follow cursor lost its original owner');
        for (const handoff of page.handoffs) {
          await tx.query(
            `INSERT INTO library.identity_epoch_foreign_follow_recipient
            (partition_no,job_id,job_epoch,unit,disposition,account_id,blocked_home,reason,transaction_id)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [...ownerKey, action, handoff.accountId, handoff.ownerPartition, handoff.reason, transactionId],
          );
        }
        recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
        return { value: 'progress', events: [effect(job, owner)] };
      }),
    (result) => (result.value === 'progress' ? ownerWork : observedOwnerWork),
  );
  if (!applied || applied.value === 'waiting') return false;
  if (applied.value === 'progress') return true;
  if ('old' in applied.value) return applyForeignFollowOldTarget(pool, job, applied.value.old, source);
  if ('nextAccount' in applied.value)
    return retainForeignFollowNewAccount(pool, job, applied.value.nextAccount, source);
  if ('nextTarget' in applied.value) return applyForeignFollowNewTarget(pool, job, applied.value.nextTarget, source);

  if ('nextAck' in applied.value) return acknowledgeForeignFollowNewTarget(pool, job, applied.value.nextAck, source);

  // The exact owner EOF and later terminal disposition were independently committed.
  const { eof, terminal } = applied.value;
  const observed = await turn(source, eofWork, () =>
    run(pool, { maintenance: true, partition: home, deadline }, async (tx, { transactionId }) => {
      const saved = await tx.query(copyEof.sql, [
        ...key,
        selected.unit,
        selected.transaction_id,
        owner,
        eof.epoch,
        eof.position.toString(),
        eof.transactionId,
        terminal.epoch,
        terminal.position.toString(),
        terminal.transactionId,
        transactionId,
      ]);
      if (saved.rowCount !== 1) return noEffect(false);
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      return { value: true, events: [effect(job, home)] };
    }),
  );
  return observed?.value ?? false;
}
