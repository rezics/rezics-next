import type { Pool } from 'pg';
import { noEffect, withSingleCommandAttempt } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import { IdentityEpochStoreError } from '../semantic/contract/identity-errors.ts';
import type { IdentityJobRef } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { readIdentityMappingFollowPageAt } from '../semantic/identity-epoch-mapping-follow.ts';
import { pendingLibraryMappingSQL } from '../semantic/identity-pending-library-mapping-statements.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
} from '../semantic/identity-source-consumer-maintenance.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import { applyFollowIdentityPage, type FollowIdentityCursor } from './follow-identity.ts';
import type { LiveLibrarySource } from './identity-epoch-participant.ts';
import lockCursor from './identity-mapping-follow-cursor-lock.sql';
import saveCursor from './identity-mapping-follow-cursor-save.sql';

type Cursor = {
  scope_digest: string;
  after_unit: number | null;
  active_unit: number | null;
  disposition: 'OLD' | 'NEW' | null;
  after_partition: number | null;
  after_account: string | null;
  exhausted: boolean | null;
  final_unit: number | null;
  completion_epoch: number | null;
  completion_position: string | null;
  completion_transaction_id: string | null;
  foreign_pending: boolean;
};

type State = 'progress' | 'idle' | 'foreign-original';

// One nonretrying command, one Mapping point and one recipient with lookahead from
// each index. Both destination changes and each owner/support/fence query are points.
// Checkout, control locks, native callbacks, outbox and commit/rollback are included.
const turn: WorkDimensions = {
  nativeRows: 96,
  nativePoints: 96,
  candidateKeys: 1,
  witnessKeys: 0,
  identityMetadataRows: 0,
  statements: 48,
  emptySeeks: 24,
  bytes: 64 * 1024,
};
const lockWork: WorkDimensions = {
  ...turn,
  nativeRows: 24,
  nativePoints: 24,
  candidateKeys: 0,
  statements: 16,
  emptySeeks: 12,
  bytes: 16 * 1024,
};
const streamWork: WorkDimensions = {
  ...lockWork,
  nativeRows: 40,
  nativePoints: 40,
  statements: 20,
  emptySeeks: 16,
  bytes: 24 * 1024,
};
const stale = () =>
  new IdentityEpochStoreError('identity_effect_stale', 'Mapping follow custody changed during recipient application');

/** Ordinary maintenance only. A whole-original handoff is retained separately from
 * known follower handoffs. EOF of this cursor alone cannot close follows or fixed ACK.
 */
export async function advanceLibraryMappingFollows(
  pool: Pool,
  job: IdentityJobRef,
  { context, work, run }: LiveLibrarySource,
): Promise<State> {
  if (
    isPrepaidIdentitySourceConsumerMaintenance(pool) ||
    identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, context.deadline) !== work ||
    Date.now() >= context.deadline ||
    Object.entries(turn).some(([axis, count]) => work.available(axis as keyof WorkDimensions) < count)
  )
    return 'idle';
  const home = identityJobPartition(job);
  const key = [home, job.jobId, job.epoch.toString()];
  const funded = work.reserve(turn);
  funded.dispatch();
  let cost = lockWork;
  try {
    const result = await withSingleCommandAttempt(() =>
      run<State>(
        pool,
        { maintenance: true, partition: home, deadline: context.deadline },
        async (tx, { transactionId }) => {
          const [saved] = (await tx.query<Cursor>(lockCursor.sql, key)).rows;
          if (!saved) return noEffect('idle');
          if (saved.exhausted) return noEffect(saved.foreign_pending ? 'foreign-original' : 'idle');

          let afterUnit = saved.after_unit ?? 0;
          cost = streamWork;
          const next = await readIdentityMappingFollowPageAt(tx, job, afterUnit);
          if (!next) return noEffect('idle');
          const { finalUnit, completion } = next;
          if (
            saved.final_unit !== null &&
            (saved.final_unit !== finalUnit ||
              saved.completion_epoch !== completion.epoch ||
              saved.completion_position !== completion.position.toString() ||
              saved.completion_transaction_id !== completion.transactionId)
          )
            throw stale();
          if (saved.active_unit !== null && (next.state !== 'original' || saved.active_unit !== next.unit))
            throw stale();

          let active: number | null = null;
          let disposition: 'OLD' | 'NEW' = 'OLD';
          let after: FollowIdentityCursor = null;
          if (next.state === 'original') {
            const { unit, change, mapping } = next;
            if (mapping.partition !== home && saved.active_unit !== null) throw stale();
            if (change.previousTerminal === change.terminal) {
              // OLD and NEW never touch Follow counts when the exact terminal is unchanged.
              afterUnit = unit;
            } else if (mapping.partition !== home) {
              cost = turn;
              await tx.query(
                `INSERT INTO library.identity_epoch_mapping_follow_original_handoff
               (partition_no,job_id,job_epoch,unit,original,previous_terminal,terminal,
                mapping_partition,mapping_epoch,mapping_position,mapping_transaction_id,transaction_id)
               VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
                [
                  ...key,
                  unit,
                  change.original,
                  change.previousTerminal,
                  change.terminal,
                  mapping.partition,
                  mapping.epoch,
                  mapping.position.toString(),
                  mapping.transactionId,
                  transactionId,
                ],
              );
              afterUnit = unit;
            } else if (saved.active_unit === null) {
              active = unit;
            } else {
              cost = turn;
              const route = routeOf(change.original);
              if (route === null || partitionOf(route) !== home) throw stale();
              const current = await tx.query<{
                terminal: string;
                ownerEpoch: number;
                position: string;
                transactionId: string;
              }>(pendingLibraryMappingSQL.affected + '\nFOR SHARE OF m,f', [
                route,
                change.original,
                job.jobId,
                job.epoch.toString(),
                saved.scope_digest,
              ]);
              const [exact] = current.rows;
              if (
                current.rows.length !== 1 ||
                exact?.terminal !== change.terminal ||
                exact.ownerEpoch !== mapping.epoch ||
                exact.position !== mapping.position.toString() ||
                exact.transactionId !== mapping.transactionId
              )
                return noEffect('idle');

              const action = saved.disposition ?? 'OLD';
              const page = await applyFollowIdentityPage(tx, {
                partition: home,
                ...change,
                disposition: action,
                after:
                  saved.after_partition !== null && saved.after_account
                    ? { partition: saved.after_partition, accountId: saved.after_account }
                    : null,
                limit: 1,
                mappingCursor: true,
              });
              for (const handoff of page.handoffs) {
                const accountRoute = routeOf(handoff.accountId);
                if (accountRoute === null) throw stale();
                await tx.query(
                  `INSERT INTO library.identity_epoch_participant_handoff
                 (partition_no,job_id,job_epoch,effect_key,owner_id,owner_partition,role,reason,locator)
                 VALUES($1,$2,$3,$4,$5,$6,'follow','foreign-owner',$7::jsonb)`,
                  [
                    ...key,
                    `mapping-follow:${unit}:${action}`,
                    handoff.accountId,
                    partitionOf(accountRoute),
                    json({
                      kind: handoff.reason,
                      home: handoff.ownerPartition,
                      change,
                      mapping,
                      unit,
                      disposition: action,
                    }),
                  ],
                );
              }
              if (page.exhausted && action === 'NEW') {
                afterUnit = unit;
              } else {
                active = unit;
                disposition = page.exhausted ? 'NEW' : action;
                after = page.exhausted ? null : page.after;
                if (!page.exhausted && after === null) throw stale();
              }
            }
          }

          cost = turn;
          const checkpoint = await tx.query(saveCursor.sql, [
            ...key,
            finalUnit,
            completion.epoch,
            completion.position.toString(),
            completion.transactionId,
            afterUnit,
            active,
            disposition,
            after?.partition ?? null,
            after?.accountId ?? null,
            next.state === 'exhausted',
            transactionId,
          ]);
          if (checkpoint.rowCount !== 1) throw stale();
          recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
          return {
            value: 'progress',
            events: [
              {
                type: IDENTITY_EPOCH_ADMITTED,
                data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home },
              },
            ],
          };
        },
      ),
    );
    return result.value;
  } finally {
    funded.settle({ ...cost, nativeRows: turn.nativeRows });
  }
}
