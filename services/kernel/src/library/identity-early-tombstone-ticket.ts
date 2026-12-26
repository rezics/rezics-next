import { memoizedValue } from '../memoized.ts';
import type { Pool, PoolClient } from 'pg';
import { classifyUnavailability } from '../access/unavailable.ts';
import { currentCommand, noEffect, registerCommandCallback } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type {
  IdentityFrontier,
  IdentityJobRef,
  IdentityNativeReceipt,
} from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED, IDENTITY_SCOPE_RETIREMENT } from '../semantic/events.ts';
import { identityScopeAddress } from '../semantic/identity-scoped-observations.ts';
import withdrawBeforeDispatch from '../semantic/identity-scope-withdraw-before-dispatch.sql';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
} from '../semantic/identity-source-consumer-maintenance.ts';
import { builtinCollectionId } from './builtin-identity.ts';
import type { NativeCollectionWork } from './collection-native-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import type { ForeignLibraryAdmissionTicket } from './identity-foreign-consumed-ticket.ts';
import copy from './identity-epoch-foreign-consumed-copy.sql';
import source from './identity-early-tombstone-source.sql';
import find from './identity-early-tombstone-ticket-find.sql';
import insert from './identity-early-tombstone-ticket-insert.sql';
import readWithdrawal from './identity-early-tombstone-withdrawal-read.sql';
import readAdoption from './identity-early-tombstone-adoption-read.sql';
import insertAdoption from './identity-early-tombstone-adoption-insert.sql';
import { librarySourceWithdrawalFootprint } from './identity-native-bounds.ts';
import {
  digestLibraryIdentityValue,
  equalLibraryIdentityValue,
  libraryIdentityCommand,
  libraryIdentityPlanKey,
} from './identity-native-planner.ts';

type Disposition = 'tombstone-wins' | 'seal-wins';
type NativeJSON = Omit<IdentityNativeReceipt, 'position'> & { position: string };
type Source = Readonly<{
  disposition: Disposition;
  receipt_id: string;
  tombstone_transaction: string;
  authn_epoch: string;
  plan: Readonly<{
    generation: string;
    version: string;
    phase: string;
    frontier: IdentityFrontier;
    oldHead: string | null;
    hasOldState: boolean;
  }> | null;
  seal: NativeJSON | null;
}>;
type Proof = Readonly<{
  pageId: string;
  directoryTransactionId: string;
  preparation: NativeJSON;
  captureId: string;
  registration: string;
  planKey: string;
  old: 'retained';
  otherHomes: 'retained';
  source: Source;
}>;
type Stored = {
  copy_transaction_id: string;
  disposition: Disposition;
  proof: Proof;
  transaction_id: string | null;
  epoch: number | null;
  position: string | null;
  proven: boolean;
};
const lock = `SELECT 1 FROM semantic.identity_epoch_job
  WHERE (partition_no,job_id,epoch)=($1,$2,$3) AND state='pending' AND prearm_phase='claiming' FOR UPDATE`;
function costs() {
  return memoizedValue(
    costs,
    () =>
      new Map<string, readonly [number, number]>([
        [lock, [1, 128]],
        [copy.sql, [4, 256]],
        [source.sql, [17, 3072]],
        [withdrawBeforeDispatch.sql, [11, 128]],
        [readWithdrawal.sql, [5, 256]],
        [readAdoption.sql, [3, 256]],
        [insertAdoption.sql, [12, 256]],
        [find.sql, [3, 4608]],
        [insert.sql, [9, 256]],
      ]),
  );
}

export function libraryEarlyTombstoneFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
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

/** A native handoff for an unfinished Source. The receiving owners still owe their dispositions. */
export async function readLibraryEarlyTombstoneTicket(
  tx: Pick<PoolClient, 'query'>,
  job: IdentityJobRef,
  generation: string,
  sequence: string,
) {
  const partition = identityJobPartition(job);
  const [row] = (await tx.query<Stored>(find.sql, [partition, job.jobId, job.epoch.toString(), generation, sequence]))
    .rows;
  if (!row?.proven || !row.transaction_id || !row.epoch || !row.position) return null;
  return {
    disposition: row.disposition,
    proof: row.proof,
    copyTransactionId: row.copy_transaction_id,
    native: { partition, transactionId: row.transaction_id, epoch: row.epoch, position: BigInt(row.position) },
  };
}

/** Retain an exact prepared ticket's account tombstone and surviving Source frontier.
 * A later turn can withdraw a never-dispatched Source attempt. An existing plan
 * or seal still requires native OLD and receiving disposition. */
export async function retainLibraryEarlyTombstoneTicket(
  pool: Pool,
  input: ForeignLibraryAdmissionTicket,
  original: string,
  work: NativeCollectionWork,
): Promise<boolean> {
  const {
    job,
    sourceIdentity,
    scope,
    captureId,
    registration,
    preparation,
    directoryTransactionId,
    directoryDisposition,
    generation,
    sequence,
    context,
  } = input;
  if (scope !== 'collection-source' || sourceIdentity.scope !== 'private_builtin') return false;
  const home = identityJobPartition(job);
  const accountRoute = routeOf(sourceIdentity.accountId);
  const collectionRoute = routeOf(sourceIdentity.collectionId);
  if (
    sourceIdentity.incarnation !== `${sourceIdentity.collectionId}:everything` ||
    sourceIdentity.collectionId !== builtinCollectionId(sourceIdentity.accountId, { kind: 'everything' }) ||
    accountRoute === null ||
    collectionRoute !== sourceIdentity.route ||
    partitionOf(accountRoute) !== partitionOf(sourceIdentity.route) ||
    preparation.native.partition !== partitionOf(sourceIdentity.route) ||
    preparation.native.epoch !== sourceIdentity.ownerEpoch ||
    preparation.native.position <= 0n ||
    preparation.native.partition === home ||
    routeOf(original) === null ||
    isPrepaidIdentitySourceConsumerMaintenance(pool) ||
    identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, context.deadline) !== work
  )
    return false;
  const key = [home, job.jobId, job.epoch.toString()];
  const ticketKey = [...key, generation, sequence];
  const copyKey = [
    home,
    job.jobId,
    generation,
    sequence,
    preparation.pageId,
    json(directoryDisposition),
    json(preparation.native),
  ];
  const local = <T>(body: Parameters<typeof libraryIdentityCommand<T>>[3]) =>
    libraryIdentityCommand(pool, work, home, body, libraryEarlyTombstoneFootprint);
  try {
    const custody = await local<{
      copyTransactionId: string;
      prior: Stored | undefined;
      receiptKey: string[] | null;
    } | null>(async (tx) => {
      if (!(await tx.query(lock, key)).rowCount) return noEffect(null);
      const [admitted] = (await tx.query<{ transaction_id: string }>(copy.sql, copyKey)).rows;
      if (!admitted) return noEffect(null);
      const [prior] = (await tx.query<Stored>(find.sql, ticketKey)).rows;
      const receiptKey =
        prior?.proven && prior.transaction_id
          ? [
              ...ticketKey.map(String),
              prior.transaction_id,
              admitted.transaction_id,
              digestLibraryIdentityValue([prior.proof, original, directoryDisposition]),
            ]
          : null;
      if (receiptKey && (await tx.query(readAdoption.sql, receiptKey)).rowCount) return noEffect(null);
      return noEffect({ copyTransactionId: admitted.transaction_id, prior, receiptKey });
    });
    if (!custody) return false;
    const { copyTransactionId, prior, receiptKey } = custody;
    const sourceKey = identityScopeAddress({
      source: { kind: 'library', identity: sourceIdentity },
      scopeId: scope,
    }).source;
    const planKey = libraryIdentityPlanKey(input);
    if (
      prior &&
      (!receiptKey ||
        prior.copy_transaction_id !== copyTransactionId ||
        prior.disposition !== 'tombstone-wins' ||
        prior.proof.source.plan !== null ||
        prior.proof.source.seal !== null ||
        prior.proof.pageId !== preparation.pageId ||
        prior.proof.directoryTransactionId !== directoryTransactionId ||
        !equalLibraryIdentityValue(prior.proof.preparation, preparation.native) ||
        prior.proof.captureId !== captureId ||
        prior.proof.registration !== registration ||
        prior.proof.planKey !== planKey)
    )
      return false;
    const result = await libraryIdentityCommand<Source | 'withdrawn' | { withdrawal: NativeJSON } | null>(
      pool,
      work,
      preparation.native.partition,
      async (tx) => {
        if (receiptKey) {
          const [withdrawal] = (
            await tx.query<NativeJSON>(readWithdrawal.sql, [
              preparation.native.partition,
              ...receiptKey.slice(1),
              sourceKey,
              registration,
              captureId,
              preparation.native.epoch,
              preparation.native.position.toString(),
            ])
          ).rows;
          if (withdrawal) return noEffect({ withdrawal });
        }
        const { rows } = await tx.query<Source>(source.sql, [
          preparation.native.partition,
          sourceIdentity.route,
          sourceIdentity.collectionId,
          accountRoute,
          sourceIdentity.accountId,
          sourceIdentity.ownerEpoch,
          sourceKey,
          registration,
          job.jobId,
          job.epoch.toString(),
          captureId,
          json(sourceIdentity),
          planKey,
          directoryTransactionId,
          preparation.pageId,
          preparation.native.transactionId,
          preparation.native.position.toString(),
        ]);
        const observed = rows.length === 1 ? rows[0]! : null;
        if (!prior || !receiptKey || !observed) return noEffect(observed);
        // Observe the identical fence under the Source lock after the job-home receipt commits.
        if (!equalLibraryIdentityValue(prior.proof.source, observed)) return noEffect(null);
        const withdrawn = await tx.query(withdrawBeforeDispatch.sql, [
          preparation.native.partition,
          sourceKey,
          registration,
          captureId,
          job.jobId,
          job.epoch.toString(),
          sourceIdentity.route,
          sourceIdentity.collectionId,
          planKey,
          original,
          directoryDisposition.partition,
          generation,
          currentCommand(tx).transactionId,
          sequence,
          ...receiptKey.slice(-3),
        ]);
        if (withdrawn.rowCount !== 1) return noEffect(null);
        recordIdentityEpochNativeCommit(tx, 'identity-scope-cancellation');
        return {
          value: 'withdrawn',
          events: [
            {
              type: IDENTITY_SCOPE_RETIREMENT,
              data: { sourceKey, scope, registration, captureId, phase: 'retiring' },
            },
          ],
        };
      },
      (sql, values) => libraryEarlyTombstoneFootprint(sql, values) ?? librarySourceWithdrawalFootprint(sql, values),
    );
    if (result === 'withdrawn') return true;
    if (result && 'withdrawal' in result && prior && receiptKey) {
      const { withdrawal } = result;
      return local<boolean>(async (tx) => {
        if (!(await tx.query(lock, key)).rowCount) return noEffect(false);
        const [admitted] = (await tx.query<{ transaction_id: string }>(copy.sql, copyKey)).rows;
        const [current] = (await tx.query<Stored>(find.sql, ticketKey)).rows;
        if (
          admitted?.transaction_id !== copyTransactionId ||
          !current?.proven ||
          !equalLibraryIdentityValue(current, prior) ||
          (await tx.query(readAdoption.sql, receiptKey)).rowCount
        )
          return noEffect(false);
        recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
        registerCommandCallback(tx, async (id) => {
          const adopted = await tx.query(insertAdoption.sql, [
            ...receiptKey,
            withdrawal.partition,
            withdrawal.epoch,
            withdrawal.position,
            withdrawal.transactionId,
            id,
          ]);
          if (adopted.rowCount !== 1) throw new Error('Early Library withdrawal lost exact job-home custody');
        });
        return {
          value: true,
          events: [
            { type: IDENTITY_EPOCH_ADMITTED, data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home } },
          ],
        };
      });
    }
    if (!result || 'withdrawal' in result || prior) return false;
    const observed = result;
    const proof: Proof = {
      pageId: preparation.pageId,
      directoryTransactionId,
      preparation: { ...preparation.native, position: preparation.native.position.toString() },
      captureId,
      registration,
      planKey,
      old: 'retained',
      otherHomes: 'retained',
      source: observed,
    };
    return local<boolean>(async (tx) => {
      if (!(await tx.query(lock, key)).rowCount) return noEffect(false);
      const [admitted] = (await tx.query<{ transaction_id: string }>(copy.sql, copyKey)).rows;
      if (admitted?.transaction_id !== copyTransactionId || (await tx.query(find.sql, ticketKey)).rowCount)
        return noEffect(false);
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      registerCommandCallback(tx, async (id) => {
        const retained = await tx.query(insert.sql, [
          ...ticketKey,
          copyTransactionId,
          observed.disposition,
          json(proof),
          id,
        ]);
        if (retained.rowCount !== 1) throw new Error('Early Library tombstone handoff lost exact ticket custody');
      });
      return {
        value: true,
        events: [
          { type: IDENTITY_EPOCH_ADMITTED, data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home } },
        ],
      };
    });
  } catch (error) {
    if (work.failure || classifyUnavailability(error)) return false;
    throw error;
  }
}
