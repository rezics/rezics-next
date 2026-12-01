import type { Pool } from 'pg';
import { noEffect, registerCommandCallback } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { partitionOf } from '../route/route.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityNativeReceipt } from '../semantic/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { pendingLibrarySourceSQL } from '../semantic/identity-pending-library-source-statements.ts';
import { readForeignLibraryRoleClosure } from '../semantic/identity-scoped-observations.ts';
import roleReceipt from '../semantic/identity-scope-foreign-role-receipt.sql';
import { isPrepaidIdentitySourceConsumerMaintenance } from '../semantic/identity-source-consumer-maintenance.ts';
import { instrumentNativeCollectionWork, type NativeCollectionWork } from './collection-native-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import {
  digestLibraryIdentityValue,
  equalLibraryIdentityValue,
  libraryIdentityCommand,
} from './identity-native-planner.ts';
import { deadlineOf, libraryIdentityFootprint } from './identity-native-planner-work.ts';
import type { LibraryScopeEffectsKey } from './identity-scope-effects.ts';
import find from './identity-epoch-foreign-consumed-ticket-find.sql';
import insert from './identity-epoch-foreign-consumed-ticket-insert.sql';

const lock = `SELECT 1 FROM semantic.identity_epoch_job
  WHERE (partition_no,job_id,epoch)=($1,$2,$3) AND state='pending' FOR UPDATE`;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

type ReceiptJSON = Omit<IdentityNativeReceipt, 'position'> & { position: string };
export type ForeignLibraryAdmissionTicket = LibraryScopeEffectsKey &
  Readonly<{
    registration: string;
    captureId: string;
    sealDigest: string;
    preparation: Readonly<{ pageId: string; native: IdentityNativeReceipt }>;
    copy: Readonly<{ directory: number; generation: string; sequence: string; transactionId: string }>;
  }>;
type Copy = Readonly<{ generation: string; sequence: string; transactionId: string }>;
type Result = Readonly<{ copy: Copy }> &
  (Readonly<{ state: 'retained' }> | Readonly<{ state: 'observed'; native: IdentityNativeReceipt }>);
type StoredTicket = {
  copy_transaction_id: string;
  source_finish: ReceiptJSON;
  seal_digest: string;
  driver_manifest_digest: string;
  epoch: number | null;
  position: string | null;
  transaction_id: string | null;
  proven: boolean;
};

const ticketCosts = new Map<string, readonly [number, number]>([
  [lock, [1, 256]],
  [pendingLibrarySourceSQL.copy, [11, 3072]],
  [roleReceipt.sql, [8, 7168]],
  [find.sql, [3, 768]],
  [insert.sql, [4, 256]],
]);
function ticketFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  const cost = ticketCosts.get(sql);
  if (!cost) return undefined;
  const [points, resultBytes] = cost;
  return {
    candidateKeys: 0,
    identityMetadataRows: 0,
    nativeRows: points,
    nativePoints: points,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(sql) + Buffer.byteLength(json(values)) + resultBytes,
    emptySeeks: points,
  };
}

/** Take the finished Source's driver manifest against one already copied nonempty
 * pre-arm ticket. Source and job-home clients never overlap. The receipt grants no
 * serving or fixed-step completion authority.
 */
export async function consumeForeignLibraryAdmissionTicket(
  pool: Pool,
  input: ForeignLibraryAdmissionTicket,
  work: NativeCollectionWork,
): Promise<Result | null> {
  const { job, sourceIdentity, directory, preparation } = input;
  const home = identityJobPartition(job);
  const sourceHome = partitionOf(sourceIdentity.route);
  if (
    home === sourceHome ||
    preparation.native.partition !== sourceHome ||
    preparation.native.epoch !== sourceIdentity.ownerEpoch ||
    preparation.native.position <= 0n ||
    !Number.isInteger(directory) ||
    directory < 0 ||
    directory > 4095 ||
    !uuid.test(preparation.pageId) ||
    !uuid.test(preparation.native.transactionId) ||
    isPrepaidIdentitySourceConsumerMaintenance(pool)
  )
    return null;
  const deadline = deadlineOf(work);
  const closure = await instrumentNativeCollectionWork(
    pool,
    work,
    (sql, values) => ticketFootprint(sql, values) ?? libraryIdentityFootprint(sql, values, work),
    () => readForeignLibraryRoleClosure(pool, { ...input, deadline }),
  );
  if (
    !closure ||
    closure.finish.partition !== sourceHome ||
    closure.finish.epoch !== preparation.native.epoch ||
    closure.finish.position <= preparation.native.position
  )
    return null;
  const manifestDigest = digestLibraryIdentityValue(closure.manifest);
  const jobKey = [home, job.jobId, job.epoch.toString()];
  return libraryIdentityCommand<Result | null>(
    pool,
    work,
    home,
    async (tx) => {
      if (!(await tx.query(lock, jobKey)).rowCount) return noEffect(null);
      const actualCopy = await tx.query<{
        generation: string;
        sequence: string;
        copy_transaction_id: string;
      }>(pendingLibrarySourceSQL.copy, [...jobKey, directory, preparation.pageId, json(preparation.native)]);
      const observed = actualCopy.rows.length === 1 ? actualCopy.rows[0] : null;
      if (!observed) return noEffect(null);
      const copy = {
        generation: observed.generation,
        sequence: observed.sequence,
        transactionId: observed.copy_transaction_id,
      };
      const key = [...jobKey, copy.generation, copy.sequence];

      const existing = await tx.query<StoredTicket>(find.sql, key);
      const prior = existing.rows[0];
      if (prior) {
        if (
          !prior.proven ||
          prior.epoch === null ||
          prior.position === null ||
          !prior.transaction_id ||
          prior.copy_transaction_id !== copy.transactionId ||
          prior.seal_digest !== input.sealDigest ||
          prior.driver_manifest_digest !== manifestDigest ||
          !equalLibraryIdentityValue(prior.source_finish, closure.finish)
        )
          return noEffect(null);
        return noEffect({
          state: 'observed',
          copy,
          native: {
            partition: home,
            epoch: prior.epoch,
            position: BigInt(prior.position),
            transactionId: prior.transaction_id,
          },
        });
      }

      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      registerCommandCallback(tx, async (id) => {
        const written = await tx.query(insert.sql, [
          ...key,
          copy.transactionId,
          json(closure.finish),
          input.sealDigest,
          manifestDigest,
          id,
        ]);
        if (written.rowCount !== 1) throw new Error('Foreign Library ticket custody lost its native commit');
      });
      return {
        value: { state: 'retained', copy },
        events: [
          { type: IDENTITY_EPOCH_ADMITTED, data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home } },
        ],
      };
    },
    ticketFootprint,
  );
}
