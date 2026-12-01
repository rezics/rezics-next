import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import canonicalize from 'canonicalize';
import type { Pool, PoolClient } from 'pg';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { NativeCollectionWork } from '../library/collection-native-work.ts';
import type { WorkAllowance } from '../library/contract/work-dimensions.ts';
import type { NativeSourceFrontier, NativeSourceIdentity } from '../library/native-source-custody.ts';
import {
  bindLibraryIdentityDeadline,
  bounded,
  withLibraryIdentityWork,
} from '../library/identity-native-planner-work.ts';
import { partitionOf } from '../route/route.ts';
import { identityJobPartition, serializeIdentityValue as json } from './identity-adapters/index.ts';
import { recordIdentityEpochNativeCommit } from './identity-adapters/native-commit.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from './identity-epoch-contract.ts';
import releasedPage from './identity-epoch-pending-directory-page.sql';
import { pendingLibrarySourceSQL as sql } from './identity-pending-library-source-statements.ts';
import { currentReadSnapshot, withReadTransaction } from './read.ts';

type Locator = Readonly<{
  job: IdentityJobRef;
  sourceIdentity: NativeSourceIdentity;
  scope: string;
  key: string;
  registration: string;
  captureId: string;
}>;
type Receipt = Omit<IdentityNativeReceipt, 'position'> & { position: string };
type Source = {
  exported_transaction: string;
  page_id: string;
  source_receipt: Receipt;
};
type Copy = {
  job_transaction_id: string;
  scope_digest: string;
  root_seal: Receipt;
  generation: string;
  sequence: string;
  copy_transaction_id: string;
  directory_receipt: Receipt;
  terminal: string;
  basis_version: string;
  owner_epoch: number;
  prearm_sequence: string;
  prearm_transaction_id: string;
  prearm_epoch: number;
  prearm_position: string;
};
type Page = {
  empty: boolean;
  page_id: string;
  disposition_transaction_id: string;
  disposition_epoch: number;
  disposition_position: string;
  source_receipt: Receipt;
  digest: string;
};

declare const pendingSourceClaim: unique symbol;
/** Released cross-home evidence for a private planner seed. The Source owner must hold it again before writing. */
export type PendingLibrarySourceClaim = Readonly<{ [pendingSourceClaim]: true }>;
const claims = new WeakMap<
  PendingLibrarySourceClaim,
  {
    pool: Pool;
    deadline: number;
    locator: string;
    sourceArgs: readonly unknown[];
    source: Source;
    digest: string;
    attempt: string;
  }
>();

const sourceScope = (input: Locator) => ({
  source: { kind: 'library', identity: input.sourceIdentity },
  scopeId: input.scope,
});
const digestValue = (value: object) =>
  createHash('sha256')
    .update(canonicalize(JSON.parse(json(value)))!)
    .digest('hex');
const locatorKey = ({ job, sourceIdentity, scope, key, registration, captureId }: Locator) =>
  canonicalize(JSON.parse(json({ job, sourceIdentity, scope, key, registration, captureId })))!;

export async function readPendingLibrarySourceClaim(
  pool: Pool,
  input: Locator & Readonly<{ attempt: IdentityNativeReceipt; allowance: WorkAllowance; deadline: number }>,
) {
  const { job, sourceIdentity, attempt, deadline } = input;
  const work = bindLibraryIdentityDeadline(new NativeCollectionWork(input.allowance, deadline), deadline);
  const home = partitionOf(sourceIdentity.route);
  const jobHome = identityJobPartition(job);
  const read = <T>(body: (tx: PoolClient) => Promise<T>) => withReadTransaction(pool, body, deadline);
  const result = (claim: PendingLibrarySourceClaim | null) => ({ claim, work: work.receipt() });
  if (
    home === jobHome ||
    sourceIdentity.scope !== 'private_builtin' ||
    sourceIdentity.incarnation !== `${sourceIdentity.collectionId}:everything` ||
    input.scope !== 'collection-source' ||
    currentReadSnapshot(pool)
  )
    return result(null);

  try {
    return await withLibraryIdentityWork(pool, work, () =>
      bounded(work, async () => {
        const scope = sourceScope(input);
        const sourceArgs = [
          home,
          input.key,
          input.scope,
          input.registration,
          job.jobId,
          job.epoch.toString(),
          input.captureId,
          json(scope.source),
          json(attempt),
          sourceIdentity.ownerEpoch,
        ];
        const observed = await read(async (tx) => (await tx.query<Source>(sql.source, sourceArgs)).rows[0]);
        if (!observed) return result(null);

        const copyArgs = [
          jobHome,
          job.jobId,
          job.epoch.toString(),
          attempt.partition,
          observed.page_id,
          json(observed.source_receipt),
        ];
        const jobCopy = () =>
          read(async (tx) => {
            const { rows } = await tx.query<Copy>(sql.copy, copyArgs);
            return rows.length === 1 ? rows[0] : null;
          });
        const copy = await jobCopy();
        if (!copy) return result(null);
        const page = await read(async (tx) => {
          const [p] = (
            await tx.query<Page>(releasedPage.sql, [
              attempt.partition,
              job.jobId,
              job.epoch.toString(),
              copy.scope_digest,
              jobHome,
              copy.job_transaction_id,
              json(copy.root_seal),
              copy.generation,
              copy.terminal,
              copy.basis_version,
              copy.owner_epoch,
              copy.prearm_sequence,
              copy.prearm_transaction_id,
              copy.prearm_epoch,
              copy.prearm_position,
              copy.sequence,
            ])
          ).rows;
          if (
            !p ||
            p.empty ||
            p.page_id !== observed.page_id ||
            !isDeepStrictEqual(p.source_receipt, observed.source_receipt) ||
            !isDeepStrictEqual(copy.directory_receipt, {
              partition: attempt.partition,
              transactionId: p.disposition_transaction_id,
              epoch: p.disposition_epoch,
              position: p.disposition_position,
            })
          )
            return null;
          const [ticket] = (
            await tx.query<{ exact: boolean }>(sql.ticket, [
              attempt.partition,
              job.jobId,
              copy.generation,
              copy.sequence,
              observed.page_id,
              observed.exported_transaction,
              digestValue({ source: input.key, scope: input.scope }),
              input.registration,
              input.captureId,
              home,
              sourceIdentity.ownerEpoch,
              json(scope),
              attempt.transactionId,
              attempt.epoch,
              attempt.position.toString(),
            ])
          ).rows;
          return ticket?.exact ? p : null;
        });
        if (!page || !isDeepStrictEqual(copy, await jobCopy())) return result(null);
        const locator = locatorKey(input);
        const digest = digestValue({ locator, attempt, observed, copy, page: page.digest });
        const claim = Object.freeze({}) as PendingLibrarySourceClaim;
        claims.set(claim, {
          pool,
          deadline,
          locator,
          sourceArgs,
          source: observed,
          digest,
          attempt: json(attempt),
        });
        return result(claim);
      }),
    );
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'dependency_unavailable') return result(null);
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => work.receipt(), configurable: true });
    throw error;
  }
}

export async function retainPendingLibrarySourceClaim(
  tx: CommandTransaction,
  claim: PendingLibrarySourceClaim,
  input: Locator & {
    deadline: number;
    basis: { frontier: NativeSourceFrontier; collectionFence: string; accountFence: string };
  },
): Promise<'retained' | 'current' | 'unavailable'> {
  const proof = claims.get(claim);
  const resources = currentCommandResources(tx);
  const command = currentCommand(tx);
  if (
    !proof ||
    resources.pool !== proof.pool ||
    proof.deadline !== input.deadline ||
    Date.now() >= proof.deadline ||
    command.partition !== partitionOf(input.sourceIdentity.route) ||
    proof.locator !== locatorKey(input)
  )
    return 'unavailable';
  const [source] = (await tx.query<Source>(sql.hold, [...proof.sourceArgs])).rows;
  if (!isDeepStrictEqual(source, proof.source) || input.basis.frontier.captureId !== input.captureId)
    return 'unavailable';
  const {
    rows: [retained],
  } = await tx.query<{ changed: boolean }>(sql.retain, [
    command.partition,
    input.key,
    input.scope,
    input.registration,
    input.job.jobId,
    input.job.epoch.toString(),
    input.sourceIdentity.generation,
    input.captureId,
    proof.attempt,
    digestValue({ claim: proof.digest, basis: input.basis }),
    command.transactionId,
  ]);
  if (!retained) return 'unavailable';
  if (retained.changed) recordIdentityEpochNativeCommit(tx, 'identity-scope-registration');
  return retained.changed ? 'retained' : 'current';
}
