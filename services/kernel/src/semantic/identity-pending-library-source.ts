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
import { identityJobPartition } from './identity-adapters/identity-epoch-contract.ts';
import { serializeIdentityValue as json } from './identity-core/index.ts';
import { recordIdentityEpochNativeCommit } from './identity-adapters/native-commit.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from './identity-adapters/identity-epoch-contract.ts';
import pendingSource from './identity-scoped-pending-library-plan.sql';
import releasedPage from './identity-epoch-pending-directory-page.sql';
import { pendingLibrarySourceSQL as sql } from './identity-pending-library-source-statements.ts';
import { currentReadSnapshot, withReadTransaction } from './read.ts';

export type PendingLibrarySourceLocator = Readonly<{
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
export type PendingLibraryMappingInput = Readonly<{
  home: number;
  terminal: string;
  generation: string;
  version: string;
  ownerEpoch: number;
}>;
type Copy = {
  job_transaction_id: string;
  scope_digest: string;
  root_seal: Receipt;
  inputs: readonly PendingLibraryMappingInput[];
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
    copy: Copy;
    copyArgs: unknown[];
  }
>();

const sourceScope = (input: PendingLibrarySourceLocator) => ({
  source: { kind: 'library', identity: input.sourceIdentity },
  scopeId: input.scope,
});
const digestValue = (value: object) =>
  createHash('sha256')
    .update(canonicalize(JSON.parse(json(value)))!)
    .digest('hex');
const locatorKey = ({ job, sourceIdentity, scope, key, registration, captureId }: PendingLibrarySourceLocator) =>
  canonicalize(JSON.parse(json({ job, sourceIdentity, scope, key, registration, captureId })))!;

/** Same-home planning verifies the copied pre-arm receipt under the registration lock in
 * the caller's command. Cross-home planning requires a released claim instead.
 */
export async function holdLocalPendingLibrarySource(tx: CommandTransaction, locator: PendingLibrarySourceLocator) {
  const { job, sourceIdentity } = locator;
  const held = await tx.query(pendingSource.sql, [
    identityJobPartition(job),
    locator.key,
    locator.scope,
    locator.registration,
    job.jobId,
    job.epoch.toString(),
    locator.captureId,
    json({ kind: 'library', identity: sourceIdentity }),
  ]);
  return held.rowCount === 1;
}

export async function readPendingLibrarySourceClaim(
  pool: Pool,
  input: PendingLibrarySourceLocator &
    Readonly<{ attempt: IdentityNativeReceipt; allowance: WorkAllowance; deadline: number }>,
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
        const { inputs: _inputs, ...copiedTicket } = copy;
        const digest = digestValue({ locator, attempt, observed, copy: copiedTicket, page: page.digest });
        const claim = Object.freeze({}) as PendingLibrarySourceClaim;
        claims.set(claim, {
          pool,
          deadline,
          locator,
          sourceArgs,
          source: observed,
          digest,
          attempt: json(attempt),
          copy,
          copyArgs,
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

export function pendingLibraryMappingInputs(
  pool: Pool,
  claim: PendingLibrarySourceClaim,
  input: PendingLibrarySourceLocator & { deadline: number },
) {
  const proof = claims.get(claim);
  if (
    !proof ||
    proof.pool !== pool ||
    input.deadline !== proof.deadline ||
    Date.now() >= proof.deadline ||
    proof.locator !== locatorKey(input)
  )
    return null;
  return { scopeDigest: proof.copy.scope_digest, inputs: proof.copy.inputs };
}

export async function recheckPendingLibrarySourceClaim(
  pool: Pool,
  claim: PendingLibrarySourceClaim,
  input: PendingLibrarySourceLocator & { deadline: number },
) {
  const proof = claims.get(claim);
  if (!proof || !pendingLibraryMappingInputs(pool, claim, input) || currentReadSnapshot(pool)) return false;
  return withReadTransaction(
    pool,
    async (tx) => {
      const { rows } = await tx.query<Copy>(sql.copy, proof.copyArgs);
      return rows.length === 1 && isDeepStrictEqual(rows[0], proof.copy);
    },
    input.deadline,
  );
}

export async function recheckPendingLibrarySourceWithWork(
  pool: Pool,
  claim: PendingLibrarySourceClaim,
  input: PendingLibrarySourceLocator & { deadline: number; allowance: WorkAllowance },
) {
  const work = bindLibraryIdentityDeadline(new NativeCollectionWork(input.allowance, input.deadline), input.deadline);
  try {
    const current = await withLibraryIdentityWork(pool, work, () =>
      bounded(work, () => recheckPendingLibrarySourceClaim(pool, claim, input)),
    );
    return { current, work: work.receipt() };
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'dependency_unavailable')
      return { current: false, work: work.receipt() };
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => work.receipt(), configurable: true });
    throw error;
  }
}

export async function retainPendingLibrarySourceClaim(
  tx: CommandTransaction,
  claim: PendingLibrarySourceClaim,
  input: PendingLibrarySourceLocator & {
    deadline: number;
    basis: { frontier: NativeSourceFrontier; collectionFence: string; accountFence: string };
    canRetain: boolean;
  },
): Promise<
  | { status: 'retained' | 'unavailable' }
  | { status: 'current'; transaction_id: string; scope_digest: string; writer_fence: unknown }
> {
  const proof = claims.get(claim);
  const resources = currentCommandResources(tx);
  const command = currentCommand(tx);
  if (
    !proof ||
    resources.pool !== proof.pool ||
    resources.deadline !== proof.deadline ||
    proof.deadline !== input.deadline ||
    Date.now() >= proof.deadline ||
    command.partition !== partitionOf(input.sourceIdentity.route) ||
    proof.locator !== locatorKey(input)
  )
    return { status: 'unavailable' };
  const [source] = (await tx.query<Source>(sql.hold, [...proof.sourceArgs])).rows;
  if (!isDeepStrictEqual(source, proof.source) || input.basis.frontier.captureId !== input.captureId)
    return { status: 'unavailable' };
  const digest = digestValue({ claim: proof.digest, basis: input.basis });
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
    digest,
    command.transactionId,
    input.canRetain,
  ]);
  if (!retained) return { status: 'unavailable' };
  if (retained.changed) {
    recordIdentityEpochNativeCommit(tx, 'identity-scope-registration');
    return { status: 'retained' };
  }
  return {
    status: 'current',
    transaction_id: proof.copy.job_transaction_id,
    scope_digest: proof.copy.scope_digest,
    writer_fence: {
      claim: digest,
      sourceKey: input.key,
      registration: input.registration,
      inputDigest: digestValue(proof.copy.inputs),
    },
  };
}
