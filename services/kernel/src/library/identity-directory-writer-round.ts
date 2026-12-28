import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import { classifyUnavailability } from '../access/unavailable.ts';
import { noEffect, registerCommandCallback, type CommandTransaction } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import type { IdentityScopeCommittedEvidence } from '../semantic/identity-scope-committed-receipt.ts';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
} from '../semantic/identity-source-consumer-maintenance.ts';
import type { NativeCollectionWork } from './collection-native-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import { readLibraryAdmittedDirectorySealedFirstApply } from './identity-admitted-directory.ts';
import type { ForeignLibraryAdmissionTicket } from './identity-foreign-consumed-ticket.ts';
import { readForeignLibraryCanonicalReadiness } from './identity-foreign-canonical-readiness.ts';
import {
  digestLibraryIdentityValue,
  equalLibraryIdentityValue,
  libraryIdentityCommand,
} from './identity-native-planner.ts';
import { bindLibraryIdentityPrepaidWork } from './identity-native-planner-work.ts';
import { librarySealedFirstApplyFootprint } from './identity-directory-sealed-first-apply.ts';
import copiedTicket from './identity-epoch-foreign-consumed-copy.sql';
import positiveTicket from './identity-epoch-foreign-consumed-ticket-find.sql';
import positiveDirectory from './identity-admitted-directory-positive-find.sql';
import readRound from './identity-scope-writer-round-read.sql';
import openRound from './identity-scope-writer-round-open.sql';
import withdrawRound from './identity-scope-writer-round-withdraw.sql';
import closeRound from './identity-scope-writer-round-finish.sql';
import sourceRead from './identity-scope-writer-round-source-read.sql';
import sourceClose from './identity-scope-writer-round-source-close.sql';

/** One Source ticket's qualification. A job-wide round can use the same ID for other ticket keys. */
export type LibraryWriterRoundLocator = Readonly<{
  job: IdentityJobRef;
  roundId: string;
  generation: string;
  sequence: string;
  ticketDigest: string;
}>;
type NativeJSON = Omit<IdentityNativeReceipt, 'position'> & { position: string };
type Round = NativeJSON & {
  state: 'active' | 'withdrawing' | 'closed';
  ticketDigest: string;
  sourceProof: string;
};
type Positive = {
  proven: boolean;
  transaction_id: string | null;
  copy_transaction_id: string;
  source_ready: NativeJSON;
  source_finish: NativeJSON;
  owner_winner: unknown;
  seal_digest: string;
};

const controlLock = `SELECT 1 FROM semantic.identity_epoch_control
  WHERE (partition_no,pending_job,pending_epoch)=($1,$2,$3) FOR UPDATE`;
const jobLock = `SELECT 1 FROM semantic.identity_epoch_job
  WHERE (partition_no,job_id,epoch)=($1,$2,$3) AND state='pending' FOR UPDATE`;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
class RoundTransitionUnavailable extends Error {}
function costs() {
  return memoizedValue(costs, () =>
    new Map<string, readonly [number, number]>([
      [controlLock, [1, 64]],
      [jobLock, [1, 64]],
      [readRound.sql, [5, 512]],
      [positiveDirectory.sql, [5, 4608]],
      [openRound.sql, [4, 96]],
      [withdrawRound.sql, [7, 96]],
      [closeRound.sql, [3, 96]],
      [sourceRead.sql, [3, 384]],
      [sourceClose.sql, [13, 96]],
    ]),
  );
}
function footprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  const cost = costs().get(sql);
  if (!cost) return librarySealedFirstApplyFootprint(sql, values);
  const [points, output] = cost;
  return {
    candidateKeys: 0,
    identityMetadataRows: 0,
    nativeRows: points,
    nativePoints: points,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(sql) + Buffer.byteLength(json(values)) + output,
    emptySeeks: points,
  };
}

function keys(ref: LibraryWriterRoundLocator) {
  return [
    identityJobPartition(ref.job),
    ref.job.jobId,
    ref.job.epoch.toString(),
    ref.roundId,
    ref.generation,
    ref.sequence,
  ];
}

function locator(input: ForeignLibraryAdmissionTicket, roundId: string): LibraryWriterRoundLocator {
  const {
    job,
    sourceIdentity,
    scope,
    captureId,
    registration,
    preparation,
    directoryDisposition,
    directoryTransactionId,
    generation,
    sequence,
  } = input;
  const ticketDigest = digestLibraryIdentityValue({
    job,
    sourceIdentity,
    scope,
    captureId,
    registration,
    preparation,
    directoryDisposition,
    directoryTransactionId,
    generation,
    sequence,
  });
  return { job, roundId, generation, sequence, ticketDigest };
}

async function read(tx: CommandTransaction, ref: LibraryWriterRoundLocator) {
  const [round] = (await tx.query<Round>(readRound.sql, keys(ref))).rows;
  return round?.ticketDigest === ref.ticketDigest ? round : null;
}

async function lockJob(tx: CommandTransaction, ref: LibraryWriterRoundLocator) {
  const key = keys(ref).slice(0, 3);
  return Boolean((await tx.query(controlLock, key)).rowCount && (await tx.query(jobLock, key)).rowCount);
}

function progress(tx: CommandTransaction, ref: LibraryWriterRoundLocator, sql: string, values: unknown[]) {
  recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
  registerCommandCallback(tx, async (id) => {
    if ((await tx.query(sql, [...values, id])).rowCount !== 1) throw new RoundTransitionUnavailable();
  });
  return {
    value: 'progress' as const,
    events: [
      {
        type: IDENTITY_EPOCH_ADMITTED,
        data: {
          jobId: ref.job.jobId,
          epoch: ref.job.epoch.toString(),
          partition: identityJobPartition(ref.job),
        },
      },
    ],
  };
}

function bind(pool: Pool, input: ForeignLibraryAdmissionTicket, work: NativeCollectionWork): boolean {
  const { context } = input;
  if (
    isPrepaidIdentitySourceConsumerMaintenance(pool) ||
    identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, context.deadline) !== work
  )
    return false;
  bindLibraryIdentityPrepaidWork(pool, work, context.deadline);
  return true;
}

export async function readLibraryWriterRound(pool: Pool, ref: LibraryWriterRoundLocator, work: NativeCollectionWork) {
  if (!uuid.test(ref.roundId) || !uuid.test(ref.generation) || !/^[1-9][0-9]{0,18}$/.test(ref.sequence)) return null;
  return libraryIdentityCommand(
    pool,
    work,
    identityJobPartition(ref.job),
    async (tx) => noEffect(await read(tx, ref)),
    footprint,
  );
}

/** Record authorization before any cross-home guard dispatch. This does not acquire a writer hold. */
export async function openLibraryDirectoryWriterRound(
  pool: Pool,
  input: ForeignLibraryAdmissionTicket,
  roundId: string,
  work: NativeCollectionWork,
): Promise<{ locator: LibraryWriterRoundLocator; ready: IdentityScopeCommittedEvidence } | null> {
  if (!uuid.test(roundId) || !bind(pool, input, work)) return null;
  const ref = locator(input, roundId);
  const home = identityJobPartition(ref.job);
  try {
    const positive = await libraryIdentityCommand(
      pool,
      work,
      home,
      async (tx) =>
        noEffect(
          (
            await tx.query<Positive>(positiveTicket.sql, [
              home,
              ref.job.jobId,
              ref.job.epoch.toString(),
              ref.generation,
              ref.sequence,
            ])
          ).rows[0] ?? null,
        ),
      footprint,
    );
    if (!positive?.proven || !positive.owner_winner || !positive.transaction_id) return null;
    const { preparation, directoryTransactionId, directoryDisposition } = input;
    const ready = await readForeignLibraryCanonicalReadiness(pool, {
      ...input,
      sealDigest: positive.seal_digest,
      directory: { directoryTransactionId, pageId: preparation.pageId, ordinal: 0 },
    });
    if (
      !ready?.ownerWinner ||
      !equalLibraryIdentityValue(ready.ownerWinner, positive.owner_winner) ||
      !equalLibraryIdentityValue(ready.ready, positive.source_ready) ||
      !equalLibraryIdentityValue(ready.finish, positive.source_finish) ||
      !equalLibraryIdentityValue(ready.preparation, preparation.native) ||
      ready.directoryAttempt.partition !== directoryDisposition.partition
    )
      return null;
    const started = await libraryIdentityCommand(
      pool,
      work,
      home,
      async (tx) => {
        if (!(await lockJob(tx, ref))) return noEffect(false);
        const firstApply = await readLibraryAdmittedDirectorySealedFirstApply(tx, ref.job);
        const selected = firstApply?.prefixes.find((prefix) => prefix.generation === ref.generation);
        if (!firstApply?.ownerWinnerQualified || !selected || BigInt(selected.sequence) < BigInt(ref.sequence))
          return noEffect(false);
        const [copy] = (
          await tx.query<{ transaction_id: string }>(copiedTicket.sql, [
            home,
            ref.job.jobId,
            ref.generation,
            ref.sequence,
            preparation.pageId,
            json(directoryDisposition),
            json(preparation.native),
          ])
        ).rows;
        const [current] = (
          await tx.query<Positive>(positiveTicket.sql, [
            home,
            ref.job.jobId,
            ref.job.epoch.toString(),
            ref.generation,
            ref.sequence,
          ])
        ).rows;
        if (
          copy?.transaction_id !== positive.copy_transaction_id ||
          !current?.proven ||
          !equalLibraryIdentityValue(current, positive)
        )
          return noEffect(false);
        const prior = await read(tx, ref);
        if (prior) return noEffect(prior.state === 'active');
        const started = progress(tx, ref, openRound.sql, [
          ...keys(ref),
          ref.ticketDigest,
          digestLibraryIdentityValue(ready.readyEvidence),
          firstApply.directory.native.transactionId,
          selected.native.transactionId,
        ]);
        return { ...started, value: true };
      },
      footprint,
    );
    return started ? { locator: ref, ready: ready.readyEvidence } : null;
  } catch (error) {
    if (work.failure || error instanceof RoundTransitionUnavailable || classifyUnavailability(error)) return null;
    throw error;
  }
}

/** Revoke acquisition before any Source closure. The native completion check runs under
 * the same two job locks as fixed completion, including completion not yet reconciled. */
export async function withdrawLibraryDirectoryWriterRound(
  pool: Pool,
  input: ForeignLibraryAdmissionTicket,
  roundId: string,
  work: NativeCollectionWork,
) {
  if (!uuid.test(roundId) || !bind(pool, input, work)) return false;
  const ref = locator(input, roundId);
  try {
    return await libraryIdentityCommand(
      pool,
      work,
      identityJobPartition(ref.job),
      async (tx) => {
        if (!(await lockJob(tx, ref))) return noEffect(false);
        const prior = await read(tx, ref);
        if (!prior || prior.state !== 'active')
          return noEffect(prior?.state === 'withdrawing' || prior?.state === 'closed');
        const started = progress(tx, ref, withdrawRound.sql, [...keys(ref), prior.transactionId]);
        return { ...started, value: true };
      },
      footprint,
    );
  } catch (error) {
    if (work.failure || error instanceof RoundTransitionUnavailable || classifyUnavailability(error)) return false;
    throw error;
  }
}

/** Close the exact Source qualification, then adopt its independently committed release at job home. */
export async function advanceLibraryDirectoryWriterRoundWithdrawal(
  pool: Pool,
  input: ForeignLibraryAdmissionTicket,
  roundId: string,
  work: NativeCollectionWork,
): Promise<'progress' | 'waiting' | 'closed'> {
  if (!uuid.test(roundId) || !bind(pool, input, work) || input.sourceIdentity.scope !== 'private_builtin')
    return 'waiting';
  const ref = locator(input, roundId);
  const { sourceIdentity: source } = input;
  const accountRoute = routeOf(source.accountId);
  const sourceHome = partitionOf(source.route);
  if (accountRoute === null || partitionOf(accountRoute) !== sourceHome || sourceHome === identityJobPartition(ref.job))
    return 'waiting';
  try {
    const withdrawal = await readLibraryWriterRound(pool, ref, work);
    if (!withdrawal || withdrawal.state === 'active') return 'waiting';
    if (withdrawal.state === 'closed') return 'closed';
    const release = await libraryIdentityCommand<NativeJSON | 'progress'>(
      pool,
      work,
      sourceHome,
      async (tx) => {
        const [prior] = (
          await tx.query<NativeJSON>(sourceRead.sql, [
            source.route,
            source.collectionId,
            ref.roundId,
            ref.ticketDigest,
            withdrawal.transactionId,
          ])
        ).rows;
        if (prior) return noEffect(prior);
        return progress(tx, ref, sourceClose.sql, [
          source.route,
          source.collectionId,
          accountRoute,
          source.accountId,
          ref.roundId,
          ref.ticketDigest,
          withdrawal.transactionId,
        ]);
      },
      footprint,
    );
    if (release === 'progress') return release;
    return libraryIdentityCommand(
      pool,
      work,
      identityJobPartition(ref.job),
      async (tx) => {
        const current = await read(tx, ref);
        if (current?.state === 'closed') return noEffect('closed' as const);
        if (current?.state !== 'withdrawing' || current.transactionId !== withdrawal.transactionId)
          return noEffect('waiting' as const);
        return progress(tx, ref, closeRound.sql, [...keys(ref), withdrawal.transactionId, json(release)]);
      },
      footprint,
    );
  } catch (error) {
    if (work.failure || error instanceof RoundTransitionUnavailable || classifyUnavailability(error)) return 'waiting';
    throw error;
  }
}
