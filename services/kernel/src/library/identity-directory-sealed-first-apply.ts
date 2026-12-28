import { memoizedValue } from '../memoized.ts';
import type { Pool, PoolClient } from 'pg';
import { noEffect, registerCommandCallback } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { partitionOf } from '../route/route.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import { readForeignLibraryRoleClosure } from '../semantic/identity-scoped-observations.ts';
import roleReceipt from '../semantic/identity-scope-foreign-role-receipt.sql';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
} from '../semantic/identity-source-consumer-maintenance.ts';
import { instrumentNativeCollectionWork, type NativeCollectionWork } from './collection-native-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import {
  digestLibraryIdentityValue,
  equalLibraryIdentityValue,
  libraryIdentityCommand,
} from './identity-native-planner.ts';
import { deadlineOf, libraryIdentityFootprint } from './identity-native-planner-work.ts';
import type { ForeignLibraryAdmissionTicket } from './identity-foreign-consumed-ticket.ts';
import type { OwnerWinnerSeal } from './identity-owner-winner-seal.ts';
import copy from './identity-epoch-foreign-consumed-copy.sql';
import positiveTicket from './identity-epoch-foreign-consumed-ticket-find.sql';
import prefix from './identity-directory-sealed-first-apply-prefix.sql';
import advance from './identity-directory-sealed-first-apply-advance.sql';

type Prefix = Readonly<{
  sequence: string;
  digest: string;
  owner_winner_digest: string | null;
  positive_ticket_transaction_id: string;
  transaction_id: string | null;
  epoch: number | null;
  position: string | null;
  proven: boolean;
}>;
type Positive = Readonly<{
  copy_transaction_id: string;
  source_finish: Omit<IdentityNativeReceipt, 'position'> & { position: string };
  source_ready: Omit<IdentityNativeReceipt, 'position'> & { position: string };
  seal_digest: string;
  driver_manifest_digest: string;
  owner_winner: OwnerWinnerSeal | null;
  epoch: number | null;
  position: string | null;
  transaction_id: string | null;
  proven: boolean;
}>;
const lock = `SELECT 1 FROM semantic.identity_epoch_job
  WHERE (partition_no,job_id,epoch)=($1,$2,$3) AND state='pending' FOR UPDATE`;

function costs() {
  return memoizedValue(costs, () =>
    new Map<string, readonly [number, number]>([
      [lock, [1, 128]],
      [copy.sql, [4, 256]],
      [positiveTicket.sql, [5, 1280]],
      [roleReceipt.sql, [8, 7168]],
      [prefix.sql, [3, 640]],
      [advance.sql, [11, 256]],
    ]),
  );
}
export function librarySealedFirstApplyFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  const cost = costs().get(sql);
  if (!cost) return undefined;
  const [points, output] = cost;
  return {
    candidateKeys: 0,
    nativeRows: points,
    nativePoints: points,
    witnessKeys: 0,
    identityMetadataRows: sql === copy.sql ? points : 0,
    statements: 1,
    emptySeeks: points,
    bytes: statementBytes(sql) + Buffer.byteLength(json(values)) + output,
  };
}

export async function readLibrarySealedFirstApplyPrefix(
  tx: Pick<PoolClient, 'query'>,
  job: IdentityJobRef,
  generation: string,
  directoryTransactionId: string,
): Promise<Prefix | undefined> {
  const [row] = (
    await tx.query<Prefix>(prefix.sql, [
      identityJobPartition(job),
      job.jobId,
      job.epoch.toString(),
      generation,
      directoryTransactionId,
    ])
  ).rows;
  return row;
}

/** Reopen one Source's settled first-apply effects at its sealed EOF, then extend
 * the matching job-home positive prefix. Late writer enrollment remains independent. */
export async function retainLibrarySealedFirstApplyTicket(
  pool: Pool,
  input: ForeignLibraryAdmissionTicket,
  directory: IdentityNativeReceipt,
  work: NativeCollectionWork,
): Promise<boolean> {
  const { job, generation, sequence, preparation, directoryDisposition, context } = input;
  const home = identityJobPartition(job);
  const deadline = deadlineOf(work);
  if (
    home !== directory.partition ||
    home === partitionOf(input.sourceIdentity.route) ||
    directory.position <= 0n ||
    !/^[1-9][0-9]{0,18}$/.test(sequence) ||
    isPrepaidIdentitySourceConsumerMaintenance(pool) ||
    identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, deadline) !== work
  )
    return false;
  const closure = await instrumentNativeCollectionWork(
    pool,
    work,
    (sql, values) => librarySealedFirstApplyFootprint(sql, values) ?? libraryIdentityFootprint(sql, values, work),
    () => readForeignLibraryRoleClosure(pool, { ...input, deadline }),
  );
  if (
    !closure ||
    closure.finish.partition !== preparation.native.partition ||
    closure.finish.epoch !== preparation.native.epoch ||
    closure.finish.position <= preparation.native.position
  )
    return false;

  return libraryIdentityCommand(
    pool,
    work,
    home,
    async (tx) => {
      const key = [home, job.jobId, job.epoch.toString()];
      if (!(await tx.query(lock, key)).rowCount) return noEffect(false);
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
      if (!actualCopy) return noEffect(false);
      const [positive] = (await tx.query<Positive>(positiveTicket.sql, [...key, generation, sequence])).rows;
      if (
        !positive?.proven ||
        !positive.transaction_id ||
        positive.epoch === null ||
        !positive.position ||
        positive.copy_transaction_id !== actualCopy.transaction_id ||
        positive.seal_digest !== closure.manifest.seal ||
        positive.driver_manifest_digest !== digestLibraryIdentityValue(closure.manifest) ||
        !equalLibraryIdentityValue(positive.source_finish, closure.finish)
      )
        return noEffect(false);
      const prior = await readLibrarySealedFirstApplyPrefix(tx, job, generation, directory.transactionId);
      if ((prior && !prior.proven) || BigInt(sequence) !== BigInt(prior?.sequence ?? '0') + 1n) return noEffect(false);
      const digest = digestLibraryIdentityValue({
        previous: prior?.digest ?? null,
        directory,
        generation,
        sequence,
        copy: actualCopy.transaction_id,
        positive: positive.transaction_id,
        source: closure.finish,
        seal: closure.manifest.seal,
        firstApply: closure.manifest.drivers.map(({ driver, applicable, firstApplyEffects, firstApplyDigest }) => ({
          driver,
          applicable,
          effects: firstApplyEffects,
          digest: firstApplyDigest,
        })),
      });
      // This separate chain preserves the earlier sealed first-apply digest. A legacy
      // ticket can still advance it, but no later v1 ticket can qualify that prefix.
      const previousWinner = prior?.owner_winner_digest ?? null;
      const ownerWinner =
        positive.owner_winner && (!prior || previousWinner)
          ? digestLibraryIdentityValue({
              previous: previousWinner,
              firstApply: digest,
              sourceReady: positive.source_ready,
              ticket: {
                partition: home,
                transactionId: positive.transaction_id,
                epoch: positive.epoch,
                position: positive.position,
              },
              winner: positive.owner_winner,
            })
          : null;
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      registerCommandCallback(tx, async (id) => {
        const recorded = await tx.query(advance.sql, [
          ...key,
          generation,
          sequence,
          directory.transactionId,
          positive.transaction_id,
          prior?.digest ?? null,
          digest,
          id,
          previousWinner,
          ownerWinner,
        ]);
        if (recorded.rowCount !== 1) throw new Error('Sealed Library first-apply prefix changed before commit');
      });
      return {
        value: true,
        events: [
          { type: IDENTITY_EPOCH_ADMITTED, data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home } },
        ],
      };
    },
    librarySealedFirstApplyFootprint,
  );
}
