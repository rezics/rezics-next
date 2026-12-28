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
import { identitySourceConsumerLibraryWork } from '../semantic/identity-source-consumer-maintenance.ts';
import type { NativeCollectionWork } from './collection-native-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import copiedTicket from './identity-epoch-foreign-consumed-copy.sql';
import prefix from './identity-epoch-foreign-consumed-prefix.sql';
import find from './identity-epoch-tombstone-ticket-find.sql';
import insert from './identity-epoch-tombstone-ticket-insert.sql';
import type { ConsumedTicketPrefix, ForeignLibraryAdmissionTicket } from './identity-foreign-consumed-ticket.ts';
import {
  readForeignLibraryTombstoneDisposition,
  type ForeignLibraryTombstoneDisposition,
} from './identity-foreign-tombstone-disposition.ts';
import {
  digestLibraryIdentityValue,
  equalLibraryIdentityValue,
  libraryIdentityCommand,
} from './identity-native-planner.ts';

type Stored = {
  copy_transaction_id: string;
  source_finish: Omit<IdentityNativeReceipt, 'position'> & { position: string };
  tombstone_fence: ForeignLibraryTombstoneDisposition['tombstone'];
  scope_version: string;
  seal_digest: string;
  driver_manifest_digest: string;
  proof_digest: string;
  epoch: number | null;
  position: string | null;
  transaction_id: string | null;
  proven: boolean;
};
type Copy = Readonly<{ generation: string; sequence: string; transactionId: string }>;
type Result = Readonly<{ disposition: 'tombstone'; copy: Copy }> &
  ({ state: 'retained' } | { state: 'observed'; native: IdentityNativeReceipt });

const lock = `SELECT 1 FROM semantic.identity_epoch_job
  WHERE (partition_no,job_id,epoch)=($1,$2,$3) AND state='pending' FOR UPDATE`;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function costs() {
  return memoizedValue(costs, () =>
    new Map<string, readonly [number, number]>([
      [lock, [1, 128]],
      [copiedTicket.sql, [4, 256]],
      [prefix.sql, [3, 256]],
      [find.sql, [3, 1280]],
      [insert.sql, [7, 256]],
    ]),
  );
}
function footprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  const cost = costs().get(sql);
  if (!cost) return undefined;
  const [points, output] = cost;
  return {
    candidateKeys: 0,
    nativeRows: points,
    nativePoints: points,
    identityMetadataRows: sql === copiedTicket.sql ? points : 0,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(sql) + Buffer.byteLength(json(values)) + output,
    emptySeeks: points,
  };
}

/** Copy one already settled negative disposition to the exact next admitted slot.
 * A caller must resolve real Source evidence. The ordinary Source prefix cannot
 * count this receipt, and no phase or publication decision changes here.
 */
export async function retainForeignLibraryTombstoneTicket(
  pool: Pool,
  input: ForeignLibraryAdmissionTicket,
  work: NativeCollectionWork,
): Promise<Result | null> {
  const { context, ...operands } = input;
  const ticket = { ...structuredClone(operands), context };
  const { job, sourceIdentity, generation, sequence, preparation, directoryDisposition } = ticket;
  const home = identityJobPartition(job);
  if (
    home === partitionOf(sourceIdentity.route) ||
    !uuid.test(generation) ||
    !/^[1-9][0-9]{0,18}$/.test(sequence) ||
    BigInt(sequence) > 9223372036854775807n ||
    identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, context.deadline) !== work
  )
    return null;
  const proof = await readForeignLibraryTombstoneDisposition(pool, ticket, work);
  if (!proof) return null;
  const proofDigest = digestLibraryIdentityValue(proof);
  const jobKey = [home, job.jobId, job.epoch.toString()];
  const key = [...jobKey, generation, sequence];

  return libraryIdentityCommand<Result | null>(
    pool,
    work,
    home,
    async (tx) => {
      if (!(await tx.query(lock, jobKey)).rowCount) return noEffect(null);
      const copied = await tx.query<{ transaction_id: string }>(copiedTicket.sql, [
        home,
        job.jobId,
        generation,
        sequence,
        preparation.pageId,
        json(directoryDisposition),
        json(proof.preparation),
      ]);
      if (copied.rows.length !== 1) return noEffect(null);
      const copy = { generation, sequence, transactionId: copied.rows[0]!.transaction_id };
      const stored = await tx.query<Stored>(find.sql, key);
      const [prior] = stored.rows;
      if (prior) {
        if (
          stored.rows.length !== 1 ||
          !prior.proven ||
          prior.epoch === null ||
          prior.position === null ||
          !prior.transaction_id ||
          prior.copy_transaction_id !== copy.transactionId ||
          prior.scope_version !== proof.scopeVersion ||
          prior.seal_digest !== proof.sealDigest ||
          prior.driver_manifest_digest !== proof.driverManifestDigest ||
          prior.proof_digest !== proofDigest ||
          !equalLibraryIdentityValue(prior.source_finish, proof.finish) ||
          !equalLibraryIdentityValue(prior.tombstone_fence, proof.tombstone)
        )
          return noEffect(null);
        return noEffect({
          state: 'observed',
          disposition: 'tombstone',
          copy,
          native: {
            partition: home,
            epoch: prior.epoch,
            position: BigInt(prior.position),
            transactionId: prior.transaction_id,
          },
        });
      }
      const [latest] = (await tx.query<ConsumedTicketPrefix>(prefix.sql, key.slice(0, 4))).rows;
      if ((latest && !latest.proven) || BigInt(sequence) !== BigInt(latest?.sequence ?? '0') + 1n)
        return noEffect(null);
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      registerCommandCallback(tx, async (id) => {
        const written = await tx.query(insert.sql, [
          ...key,
          copy.transactionId,
          json(proof.finish),
          json(proof.tombstone),
          proof.scopeVersion,
          proof.sealDigest,
          proof.driverManifestDigest,
          proofDigest,
          id,
        ]);
        if (written.rowCount !== 1) throw new Error('Library tombstone ticket lost its native job-home custody');
      });
      return {
        value: { state: 'retained', disposition: 'tombstone', copy },
        events: [
          { type: IDENTITY_EPOCH_ADMITTED, data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home } },
        ],
      };
    },
    footprint,
  );
}
