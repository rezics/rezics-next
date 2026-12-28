import { memoizedValue } from '../memoized.ts';
import type { Pool, PoolClient } from 'pg';
import { noEffect, registerCommandCallback } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
} from '../semantic/identity-source-consumer-maintenance.ts';
import type { NativeCollectionWork } from './collection-native-work.ts';
import { readLibraryAdmittedDirectorySealedFirstApply } from './identity-admitted-directory.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import { readForeignLibraryCanonicalReadiness } from './identity-foreign-canonical-readiness.ts';
import type { ForeignLibraryAdmissionTicket } from './identity-foreign-consumed-ticket.ts';
import { readForeignLibrarySourceWriterGuard } from './identity-foreign-source-writer-guard.ts';
import {
  digestLibraryIdentityValue,
  equalLibraryIdentityValue,
  libraryIdentityCommand,
} from './identity-native-planner.ts';
import positiveTicket from './identity-epoch-foreign-consumed-ticket-find.sql';
import copy from './identity-epoch-foreign-consumed-copy.sql';
import prefix from './identity-directory-writer-custody-prefix.sql';
import adopt from './identity-directory-writer-custody-adopt.sql';

type NativeJSON = Omit<IdentityNativeReceipt, 'position'> & { position: string };
type Positive = {
  transaction_id: string | null;
  copy_transaction_id: string;
  source_finish: NativeJSON;
  source_ready: NativeJSON;
  seal_digest: string;
  proven: boolean;
};
type Prefix = {
  sequence: string;
  digest: string;
  positive_ticket_transaction_id: string;
  source_guard: NativeJSON;
  transaction_id: string | null;
  epoch: number | null;
  position: string | null;
  proven: boolean;
};
const lock = `SELECT 1 FROM semantic.identity_epoch_job
  WHERE (partition_no,job_id,epoch)=($1,$2,$3) AND state='pending' FOR UPDATE`;
function costs() {
  return memoizedValue(costs, () =>
    new Map<string, readonly [number, number]>([
      [lock, [1, 128]],
      [positiveTicket.sql, [5, 1280]],
      [copy.sql, [4, 256]],
      [prefix.sql, [3, 1024]],
      [adopt.sql, [13, 256]],
    ]),
  );
}
export function libraryWriterCustodyFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  const cost = costs().get(sql);
  if (!cost) return undefined;
  const [points, output] = cost;
  return {
    candidateKeys: 0,
    identityMetadataRows: sql === copy.sql ? points : 0,
    nativeRows: points,
    nativePoints: points,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(sql) + Buffer.byteLength(json(values)) + output,
    emptySeeks: points,
  };
}
export async function readLibraryWriterCustodyPrefix(
  tx: Pick<PoolClient, 'query'>,
  job: IdentityJobRef,
  generation: string,
  directoryTransactionId: string,
  firstApplyTransactionId: string,
): Promise<Prefix | undefined> {
  return (
    await tx.query<Prefix>(prefix.sql, [
      identityJobPartition(job),
      job.jobId,
      job.epoch.toString(),
      generation,
      directoryTransactionId,
      firstApplyTransactionId,
    ])
  ).rows[0];
}

/** Reopen the committed writer custody of the already-enrolled positive Sources. */
export async function readLibraryAdmittedDirectoryWriterCustody(tx: Pick<PoolClient, 'query'>, job: IdentityJobRef) {
  const sealed = await readLibraryAdmittedDirectorySealedFirstApply(tx, job);
  if (!sealed) return null;
  const writers = [];
  for (const firstApply of sealed.prefixes) {
    const { generation, sequence } = firstApply;
    const positive = sealed.directory.proof.consumed.find((input) => input.generation === generation);
    const saved = await readLibraryWriterCustodyPrefix(
      tx,
      job,
      generation,
      sealed.directory.native.transactionId,
      firstApply.native.transactionId,
    );
    if (
      !saved?.proven ||
      saved.sequence !== sequence ||
      saved.positive_ticket_transaction_id !== positive?.native?.transactionId ||
      !saved.transaction_id ||
      !saved.epoch ||
      !saved.position
    )
      return null;
    writers.push({
      generation,
      sequence,
      digest: saved.digest,
      sourceGuard: saved.source_guard,
      native: {
        partition: sealed.directory.native.partition,
        transactionId: saved.transaction_id,
        epoch: saved.epoch,
        position: BigInt(saved.position),
      },
    });
  }
  return { ...sealed, writers };
}

/** A guarded Source returns by its independently committed native receipt. The
 * still-pending job adopts it on a later turn against the same positive ticket.
 * Its coordinator must provide an installed publication or complete cancellation exit. */
export async function retainLibraryDirectoryWriterCustody(
  pool: Pool,
  input: ForeignLibraryAdmissionTicket,
  operand: { directory: IdentityNativeReceipt; firstApply: IdentityNativeReceipt },
  work: NativeCollectionWork,
): Promise<boolean> {
  const { job, context, preparation, generation, sequence, directoryDisposition, directoryTransactionId } = input;
  const { directory, firstApply } = operand;
  const home = identityJobPartition(job);
  if (
    home !== directory.partition ||
    home !== firstApply.partition ||
    isPrepaidIdentitySourceConsumerMaintenance(pool) ||
    identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, context.deadline) !== work
  )
    return false;
  const key = [home, job.jobId, job.epoch.toString()];
  const ticketKey = [...key, generation, sequence];
  const local = <T>(body: Parameters<typeof libraryIdentityCommand<T>>[3]) =>
    libraryIdentityCommand(pool, work, home, body, libraryWriterCustodyFootprint);
  const positive = await local<Positive | null>(async (tx) => {
    if (!(await tx.query(lock, key)).rowCount) return noEffect(null);
    const [value] = (await tx.query<Positive>(positiveTicket.sql, ticketKey)).rows;
    return noEffect(value?.proven && value.transaction_id ? value : null);
  });
  if (!positive) return false;
  const ready = await readForeignLibraryCanonicalReadiness(pool, {
    ...input,
    sealDigest: positive.seal_digest,
    directory: { directoryTransactionId, pageId: preparation.pageId, ordinal: 0 },
  });
  if (
    !ready ||
    ready.directoryAttempt.partition !== directoryDisposition.partition ||
    !equalLibraryIdentityValue(ready.preparation, preparation.native) ||
    !equalLibraryIdentityValue(ready.finish, positive.source_finish) ||
    !equalLibraryIdentityValue(ready.ready, positive.source_ready)
  )
    return false;
  const guard = await readForeignLibrarySourceWriterGuard(pool, ready.readyEvidence, context);
  if (!guard) return false;

  return local<boolean>(async (tx) => {
    if (!(await tx.query(lock, key)).rowCount) return noEffect(false);
    const [current] = (await tx.query<Positive>(positiveTicket.sql, ticketKey)).rows;
    if (!current?.proven || !current.transaction_id || !equalLibraryIdentityValue(current, positive))
      return noEffect(false);
    const [actualCopy] = (
      await tx.query<{ transaction_id: string }>(copy.sql, [
        home,
        job.jobId,
        generation,
        sequence,
        preparation.pageId,
        json(directoryDisposition),
        json(preparation.native),
      ])
    ).rows;
    if (actualCopy?.transaction_id !== current.copy_transaction_id) return noEffect(false);
    const prior = await readLibraryWriterCustodyPrefix(
      tx,
      job,
      generation,
      directory.transactionId,
      firstApply.transactionId,
    );
    if ((prior && !prior.proven) || BigInt(sequence) !== BigInt(prior?.sequence ?? '0') + 1n) return noEffect(false);
    const digest = digestLibraryIdentityValue({
      previous: prior?.digest ?? null,
      directory,
      firstApply,
      generation,
      sequence,
      copy: actualCopy.transaction_id,
      positive: current.transaction_id,
      ready: ready.readyEvidence,
      guard,
    });
    recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
    registerCommandCallback(tx, async (id) => {
      const written = await tx.query(adopt.sql, [
        ...ticketKey,
        directory.transactionId,
        current.transaction_id,
        firstApply.transactionId,
        json(guard),
        prior?.digest ?? null,
        digest,
        id,
      ]);
      if (written.rowCount !== 1) throw new Error('Library Source writer custody changed before native adoption');
    });
    return {
      value: true,
      events: [
        { type: IDENTITY_EPOCH_ADMITTED, data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home } },
      ],
    };
  });
}
