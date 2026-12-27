import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { classifyUnavailability } from '../access/unavailable.ts';
import { currentCommand, noEffect } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  identityJobPartition,
  recordIdentityEpochNativeCommit,
  serializeIdentityValue as json,
} from '../semantic/identity-adapters/index.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import {
  holdCommittedIdentityScopeReceipt,
  identityScopeCommittedReceiptFootprint,
  resolveCommittedIdentityScopeReceipt,
  type IdentityScopeCommittedLocator,
} from '../semantic/identity-scope-committed-receipt.ts';
import { identityScopeAddress } from '../semantic/identity-scoped-observations.ts';
import {
  identitySourceConsumerLibraryWork,
  withIdentitySourceConsumerMaintenance,
  type IdentitySourceConsumerMaintenanceContext,
} from '../semantic/identity-source-consumer-maintenance.ts';
import { IDENTITY_EPOCH_ADMITTED } from '../semantic/events.ts';
import type { WorkContext } from '../work/registry.ts';
import type { NativeCollectionWork } from './collection-source-work.ts';
import {
  currentLibraryIdentityPlan,
  digestLibraryIdentityValue,
  libraryIdentityCommand,
  libraryIdentityPlanKey,
  readLibraryIdentityPlan,
} from './identity-native-planner.ts';
import { libraryIdentitySQL } from './identity-native-planner-statements.ts';
import { bindLibraryIdentityPrepaidWork } from './identity-native-planner-work.ts';
import { readNativeLibraryScopeSealReceipt } from './identity-scope-effects.ts';
import type { NativeSourceIdentity } from './native-source-custody.ts';

type PublicationBasis = Readonly<{
  captureId: string;
  captureRevision: string;
  registration: string;
  readyTransactionId: string;
  completionRevision: string;
  completionVersion: string;
  sealDigest: string;
  copiedTicket: Readonly<{ generation: string; sequence: string; transactionId: string }>;
}>;
type Publication = Readonly<{ basis: PublicationBasis }> &
  (
    | Readonly<{ state: 'staged'; transactionId: string }>
    | Readonly<{ state: 'readback'; transactionId: string; stagingTransactionId: string }>
  );
type VerifiedOwnerReadback = Readonly<{
  state: 'folded';
  generation: string;
  digest: string;
  verification: { state: 'matched'; sealTransactionId: string };
  publication?: Publication;
}>;
type Source = Readonly<{ route: number; collectionId: string; accountId: string }>;

/** The normal Source sweep already rotates Collections. One held Source can spend only its own turn. */
export function advanceScheduledLibraryIdentityOwnerPublication(
  { pool, env }: Pick<WorkContext, 'pool' | 'env'>,
  source: Source,
): Promise<boolean> {
  if (routeOf(source.collectionId) !== source.route || routeOf(source.accountId) !== source.route)
    return Promise.resolve(false);
  const deadline = Date.now() + 5_000;
  return withIdentitySourceConsumerMaintenance(
    { pool, env, independentLibraryReceiver: true },
    { deadline },
    async (context) => {
      const work = identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, deadline);
      if (!work) return false;
      bindLibraryIdentityPrepaidWork(pool, work, deadline);
      try {
        return await advanceLibraryIdentityOwnerPublication(pool, source, context, work);
      } catch (error) {
        if ((error instanceof ProblemError && error.code === 'dependency_unavailable') || classifyUnavailability(error))
          return false;
        throw error;
      }
    },
  );
}

/** Stage a private canonical generation basis, then independently reread its committed native receipt.
 * The serving head is still held. The local readback is one operand of the all-Library closure.
 */
async function advanceLibraryIdentityOwnerPublication(
  pool: Pool,
  ref: Source,
  context: IdentitySourceConsumerMaintenanceContext,
  work: NativeCollectionWork,
): Promise<boolean> {
  const home = partitionOf(ref.route);
  const candidate = await libraryIdentityCommand(pool, work, home, async (tx) => {
    const [row] = (
      await tx.query<{
        plan_key: string;
        job_id: string;
        job_epoch: string;
        owner_readback: VerifiedOwnerReadback;
        source_identity: NativeSourceIdentity;
        scope: string;
        capture_id: string;
      }>(libraryIdentitySQL.nextOwnerPublication, [ref.route, ref.collectionId, ref.accountId])
    ).rows;
    if (!row) return noEffect(null);
    const { source_identity: identity, scope, owner_readback: readback } = row;
    const job: IdentityJobRef = { jobId: row.job_id, epoch: BigInt(row.job_epoch) };
    const key = { job, sourceIdentity: identity, scope };
    if (
      identity.scope !== 'private_builtin' ||
      identity.incarnation !== `${identity.collectionId}:everything` ||
      scope !== 'collection-source' ||
      identity.route !== ref.route ||
      identity.collectionId !== ref.collectionId ||
      identity.accountId !== ref.accountId ||
      identityJobPartition(job) !== home ||
      libraryIdentityPlanKey(key) !== row.plan_key ||
      readback.verification.state !== 'matched'
    )
      return noEffect(null);
    const scopeKey = { scopeId: scope, source: { kind: 'library' as const, identity } };
    const address = identityScopeAddress(scopeKey);
    const [ready] = (
      await tx.query<{
        registration: string;
        revision: string;
        attempt: Omit<IdentityNativeReceipt, 'position'> & { position: string };
        directory_transaction: string;
        page_id: string;
        ordinal: number;
      }>(libraryIdentitySQL.ownerPublicationLocator, [
        address.partition,
        address.source,
        address.scope,
        row.capture_id,
        json(scopeKey.source),
        job.jobId,
        job.epoch.toString(),
      ])
    ).rows;
    if (!ready || typeof ready.attempt?.position !== 'string' || !/^[1-9][0-9]{0,18}$/.test(ready.attempt.position))
      return noEffect(null);
    const locator: IdentityScopeCommittedLocator = {
      expected: { key: scopeKey, captureId: row.capture_id, committedRevision: BigInt(ready.revision) },
      registration: ready.registration,
      completion: {
        kind: 'repair',
        attempt: { ...ready.attempt, position: BigInt(ready.attempt.position) },
        receiving: {
          job,
          directoryTransactionId: ready.directory_transaction,
          pageId: ready.page_id,
          ordinal: ready.ordinal,
        },
      },
    };
    return noEffect({ key, locator, readback });
  });
  if (!candidate) return false;
  const { key, locator, readback } = candidate;
  const { job } = key;
  const observed = await resolveCommittedIdentityScopeReceipt(pool, { locator, context });
  if (observed.status !== 'observed') return false;

  return libraryIdentityCommand(
    pool,
    work,
    home,
    async (tx) => {
      const source = key.sourceIdentity;
      const plan = await readLibraryIdentityPlan(tx, key, true);
      if (
        !plan ||
        plan.state !== 'sealed' ||
        plan.generation !== readback.generation ||
        plan.capture_id !== locator.expected.captureId ||
        !(await currentLibraryIdentityPlan(tx, key, plan, work))
      )
        return noEffect(false);
      const seal = await readNativeLibraryScopeSealReceipt(tx, plan);
      if (
        !seal ||
        seal.transactionId !== readback.verification.sealTransactionId ||
        observed.evidence.sealDigest !==
          digestLibraryIdentityValue({
            key,
            generation: plan.generation,
            version: plan.version,
            frontier: plan.frontier,
            receipt: seal,
          })
      )
        return noEffect(false);
      const held = await holdCommittedIdentityScopeReceipt(tx, pool, { evidence: observed.evidence, context });
      if (held.status !== 'held') return noEffect(false);
      const { completion } = locator;
      if (completion.kind !== 'repair') return noEffect(false);
      const address = identityScopeAddress(locator.expected.key);
      const [copied] = (
        await tx.query<{ generation: string; sequence: string; transaction_id: string }>(
          libraryIdentitySQL.ownerPublicationCopiedTicket,
          [
            address.partition,
            address.source,
            address.scope,
            locator.registration,
            plan.capture_id,
            json(locator.expected.key.source),
            job.jobId,
            job.epoch.toString(),
            completion.receiving.directoryTransactionId,
            completion.receiving.pageId,
            completion.receiving.ordinal,
          ],
        )
      ).rows;
      if (!copied) return noEffect(false);

      const basis: PublicationBasis = {
        captureId: plan.capture_id,
        captureRevision: locator.expected.committedRevision.toString(),
        registration: locator.registration,
        readyTransactionId: held.evidence.native.transactionId,
        completionRevision: held.evidence.completionRevision.toString(),
        completionVersion: held.evidence.completionVersion.toString(),
        sealDigest: held.evidence.sealDigest,
        copiedTicket: {
          generation: copied.generation,
          sequence: copied.sequence,
          transactionId: copied.transaction_id,
        },
      };
      const args = [home, job.jobId, job.epoch.toString(), source.route, source.collectionId, plan.plan_key];
      const prior = readback.publication;
      const transactionId = currentCommand(tx).transactionId;
      let publication: Publication = { basis, state: 'staged', transactionId };
      if (prior?.state === 'staged' && isDeepStrictEqual(prior.basis, basis)) {
        const committed = await tx.query(libraryIdentitySQL.ownerPublicationReceipt, [
          ...args,
          json(readback),
          prior.transactionId,
        ]);
        if (committed.rowCount !== 1) return noEffect(false);
        publication = { basis, state: 'readback', transactionId, stagingTransactionId: prior.transactionId };
      }
      const saved = await tx.query(libraryIdentitySQL.advanceOwnerReadback, [
        ...args,
        json({ ...readback, publication }),
        json(readback),
      ]);
      if (saved.rowCount !== 1) return noEffect(false);
      recordIdentityEpochNativeCommit(tx, 'library-private-follow-counts');
      return {
        value: true,
        events: [
          { type: IDENTITY_EPOCH_ADMITTED, data: { jobId: job.jobId, epoch: job.epoch.toString(), partition: home } },
        ],
      };
    },
    identityScopeCommittedReceiptFootprint,
  );
}
