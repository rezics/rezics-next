import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import { noEffect, registerCommandCallback } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { partitionOf } from '../route/route.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { readForeignLibraryRoleClosure } from '../semantic/identity-scoped-observations.ts';
import roleReceipt from '../semantic/identity-scope-foreign-role-receipt.sql';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
  type IdentitySourceConsumerMaintenanceContext,
} from '../semantic/identity-source-consumer-maintenance.ts';
import { instrumentNativeCollectionWork, type NativeCollectionWork } from './collection-native-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import {
  digestLibraryIdentityValue,
  equalLibraryIdentityValue,
  libraryIdentityCommand,
} from './identity-native-planner.ts';
import { deadlineOf, libraryIdentityFootprint } from './identity-native-planner-work.ts';
import type { LibraryScopeEffectsKey } from './identity-scope-effects.ts';
import { readForeignLibraryCanonicalReadiness } from './identity-foreign-canonical-readiness.ts';
import type { OwnerWinnerSeal } from './identity-owner-winner-seal.ts';
import prefix from './identity-epoch-foreign-consumed-prefix.sql';
import copiedTicket from './identity-epoch-foreign-consumed-copy.sql';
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
    sealDigest?: string;
    preparation: Readonly<{ pageId: string; native: IdentityNativeReceipt }>;
    generation: string;
    sequence: string;
    directoryDisposition: IdentityNativeReceipt;
    directoryTransactionId: string;
    context: IdentitySourceConsumerMaintenanceContext;
  }>;
type Copy = Readonly<{ generation: string; sequence: string; transactionId: string }>;
type Result = Readonly<{ copy: Copy }> &
  (Readonly<{ state: 'retained' }> | Readonly<{ state: 'observed'; native: IdentityNativeReceipt }>);
export type ConsumedTicketPrefix = Readonly<{ sequence: string; transaction_id: string; proven: boolean }>;

type StoredTicket = {
  copy_transaction_id: string;
  source_finish: ReceiptJSON;
  source_ready: ReceiptJSON;
  seal_digest: string;
  driver_manifest_digest: string;
  owner_winner: OwnerWinnerSeal | null;
  epoch: number | null;
  position: string | null;
  transaction_id: string | null;
  proven: boolean;
};

function ticketCosts() {
  return memoizedValue(ticketCosts, () =>
    new Map<string, readonly [number, number]>([
      [lock, [1, 256]],
      [copiedTicket.sql, [4, 256]],
      [roleReceipt.sql, [8, 7168]],
      [find.sql, [4, 1280]],
      [prefix.sql, [3, 256]],
      [insert.sql, [6, 256]],
    ]),
  );
}
function ticketFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  const cost = ticketCosts().get(sql);
  if (!cost) return undefined;
  const [points, resultBytes] = cost;
  return {
    candidateKeys: 0,
    identityMetadataRows: sql === copiedTicket.sql ? points : 0,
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
  const {
    job,
    sourceIdentity,
    generation,
    sequence,
    directoryDisposition,
    preparation,
    directoryTransactionId,
    context,
  } = input;
  const home = identityJobPartition(job);
  const sourceHome = partitionOf(sourceIdentity.route);
  if (
    home === sourceHome ||
    preparation.native.partition !== sourceHome ||
    preparation.native.epoch !== sourceIdentity.ownerEpoch ||
    preparation.native.position <= 0n ||
    !uuid.test(generation) ||
    !/^[1-9][0-9]{0,18}$/.test(sequence) ||
    BigInt(sequence) > 9223372036854775807n ||
    !uuid.test(directoryTransactionId) ||
    !uuid.test(preparation.pageId) ||
    !uuid.test(preparation.native.transactionId) ||
    isPrepaidIdentitySourceConsumerMaintenance(pool)
  )
    return null;
  const deadline = deadlineOf(work);
  if (identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, deadline) !== work) return null;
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
  const sealDigest = closure.manifest.seal;
  const readiness = await readForeignLibraryCanonicalReadiness(pool, {
    ...input,
    sealDigest,
    directory: { directoryTransactionId, pageId: preparation.pageId, ordinal: 0 },
  });
  if (
    !readiness ||
    readiness.directoryAttempt.partition !== directoryDisposition.partition ||
    String(readiness.completionVersion) !== closure.version ||
    !equalLibraryIdentityValue(readiness.preparation, preparation.native) ||
    !equalLibraryIdentityValue(readiness.finish, closure.finish)
  )
    return null;
  const manifestDigest = digestLibraryIdentityValue(closure.manifest);
  const jobKey = [home, job.jobId, job.epoch.toString()];
  const key = [...jobKey, generation, sequence];
  return libraryIdentityCommand<Result | null>(
    pool,
    work,
    home,
    async (tx) => {
      if (!(await tx.query(lock, jobKey)).rowCount) return noEffect(null);
      const actualCopy = await tx.query<{ transaction_id: string }>(copiedTicket.sql, [
        home,
        job.jobId,
        generation,
        sequence,
        preparation.pageId,
        json(directoryDisposition),
        json(preparation.native),
      ]);
      const observed = actualCopy.rows.length === 1 ? actualCopy.rows[0] : null;
      if (!observed) return noEffect(null);
      const copy = { generation, sequence, transactionId: observed.transaction_id };

      const existing = await tx.query<StoredTicket>(find.sql, key);
      const prior = existing.rows[0];
      if (prior) {
        if (
          !prior.proven ||
          prior.epoch === null ||
          prior.position === null ||
          !prior.transaction_id ||
          prior.copy_transaction_id !== copy.transactionId ||
          prior.seal_digest !== sealDigest ||
          prior.driver_manifest_digest !== manifestDigest ||
          !equalLibraryIdentityValue(prior.source_finish, closure.finish) ||
          !equalLibraryIdentityValue(prior.source_ready, readiness.ready) ||
          (prior.owner_winner !== null && !equalLibraryIdentityValue(prior.owner_winner, readiness.ownerWinner))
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

      const latest = (await tx.query<ConsumedTicketPrefix>(prefix.sql, key.slice(0, 4))).rows[0];
      if ((latest && !latest.proven) || BigInt(copy.sequence) !== BigInt(latest?.sequence ?? '0') + 1n)
        return noEffect(null);
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      registerCommandCallback(tx, async (id) => {
        const written = await tx.query(insert.sql, [
          ...key,
          copy.transactionId,
          json(closure.finish),
          json(readiness.ready),
          sealDigest,
          manifestDigest,
          id,
          readiness.ownerWinner ? json(readiness.ownerWinner) : null,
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
