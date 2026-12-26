import type { Pool } from 'pg';
import { classifyUnavailability } from '../access/unavailable.ts';
import { noEffect } from '../command/command.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf } from '../route/route.ts';
import { identityJobPartition } from '../semantic/identity-adapters/index.ts';
import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import {
  resolveCommittedIdentityScopeReceipt,
  type IdentityScopeCommittedEvidence,
  type IdentityScopeCommittedLocator,
} from '../semantic/identity-scope-committed-receipt.ts';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
  type IdentitySourceConsumerMaintenanceContext,
} from '../semantic/identity-source-consumer-maintenance.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import readiness from './identity-foreign-canonical-readiness.sql';
import {
  digestLibraryIdentityValue,
  libraryIdentityCommand,
  readLibraryIdentityPlan,
  validateLibraryIdentityPlanKey,
} from './identity-native-planner.ts';
import { libraryIdentityLabelReferenceEncoding } from './identity-native-planner-types.ts';
import { bindLibraryIdentityPrepaidWork } from './identity-native-planner-work.ts';
import { readOwnerWinnerSeal, type OwnerWinnerSeal } from './identity-owner-winner-seal.ts';
import { readNativeLibraryScopeSealReceipt, type LibraryScopeEffectsKey } from './identity-scope-effects.ts';

type Directory = Extract<IdentityScopeCommittedLocator['completion'], { kind: 'repair' }>['receiving'];
type NativeTuple = Omit<IdentityNativeReceipt, 'position'> & { position: string };

export type ForeignLibraryCanonicalReadiness = Readonly<{
  key: LibraryScopeEffectsKey;
  planKey: string;
  canonicalGeneration: string;
  sourceFence: string;
  captureId: string;
  captureRevision: string;
  registration: string;
  sealDigest: string;
  directory: Directory;
  directoryAttempt: IdentityNativeReceipt;
  preparation: IdentityNativeReceipt;
  finish: IdentityNativeReceipt;
  ready: IdentityNativeReceipt;
  readyEvidence: IdentityScopeCommittedEvidence;
  completionRevision: string;
  completionVersion: string;
  ownerWinner: OwnerWinnerSeal | null;
}>;

type Candidate = {
  revision: string;
  attempt: NativeTuple;
  owner_winner: unknown;
  prepared_transaction: string;
  prepared_epoch: number;
  prepared_position: string;
  finish_transaction: string;
  finish_epoch: number;
  finish_position: string;
};

const positiveDecimal = /^[1-9][0-9]{0,18}$/;
const digest = /^[0-9a-f]{64}$/;
function readinessFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  if (sql !== readiness.sql) return undefined;
  return {
    nativeRows: 16,
    nativePoints: 16,
    statements: 1,
    emptySeeks: 1,
    bytes: statementBytes(readiness) + Buffer.byteLength(JSON.stringify(values)) + 2048,
    candidateKeys: 0,
    witnessKeys: 0,
    identityMetadataRows: 0,
  };
}

/** Reuses the ordinary Source capture's committed ready association as the prepublication
 * preparation. The sealed generation is still working; this receipt carries no serving or ACK authority.
 */
export async function readForeignLibraryCanonicalReadiness(
  pool: Pool,
  input: LibraryScopeEffectsKey &
    Readonly<{
      registration: string;
      captureId: string;
      sealDigest: string;
      directory: Omit<Directory, 'job'>;
      context: IdentitySourceConsumerMaintenanceContext;
    }>,
): Promise<ForeignLibraryCanonicalReadiness | null> {
  const key: LibraryScopeEffectsKey = structuredClone({
    job: input.job,
    sourceIdentity: input.sourceIdentity,
    scope: input.scope,
  });
  const { sourceIdentity: source, job, scope } = key;
  const { registration, captureId, sealDigest, context } = input;
  const directory = { ...input.directory, job };
  const home = partitionOf(source.route);
  const sourceFence = source.effectKey.startsWith('collection-source:')
    ? source.effectKey.slice('collection-source:'.length)
    : '';
  if (
    scope !== 'collection-source' ||
    source.scope !== 'private_builtin' ||
    source.incarnation !== `${source.collectionId}:everything` ||
    identityJobPartition(job) === home ||
    !digest.test(sourceFence) ||
    !digest.test(sealDigest) ||
    directory.pageId.length === 0 ||
    Buffer.byteLength(directory.pageId) > 256 ||
    !Number.isSafeInteger(directory.ordinal) ||
    directory.ordinal < 0 ||
    directory.ordinal > 2147483647 ||
    isPrepaidIdentitySourceConsumerMaintenance(pool)
  )
    return null;
  validateLibraryIdentityPlanKey(key);
  const work = identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, context.deadline);
  if (!work) return null;
  bindLibraryIdentityPrepaidWork(pool, work, context.deadline);
  try {
    const snapshot = await libraryIdentityCommand(
      pool,
      work,
      home,
      async (tx) => {
        const plan = await readLibraryIdentityPlan(tx, key);
        if (!plan || plan.state !== 'sealed' || plan.capture_id !== captureId) return noEffect(null);
        const seal = await readNativeLibraryScopeSealReceipt(tx, plan);
        if (
          !seal ||
          digestLibraryIdentityValue({
            key,
            generation: plan.generation,
            version: plan.version,
            frontier: plan.frontier,
            receipt: seal,
          }) !== sealDigest
        )
          return noEffect(null);
        const { rows } = await tx.query<Candidate>(readiness.sql, [
          source.route,
          source.collectionId,
          plan.generation,
          sourceFence,
          libraryIdentityLabelReferenceEncoding,
          plan.plan_key,
          captureId,
          registration,
          directory.directoryTransactionId,
          directory.pageId,
          directory.ordinal,
        ]);
        const [candidate] = rows;
        if (
          rows.length !== 1 ||
          !candidate ||
          !positiveDecimal.test(candidate.revision) ||
          !positiveDecimal.test(candidate.attempt?.position)
        )
          return noEffect(null);
        const ownerWinner = readOwnerWinnerSeal(candidate.owner_winner, plan.frontier.after);
        if (candidate.owner_winner != null && !ownerWinner) return noEffect(null);
        return noEffect({ planKey: plan.plan_key, canonicalGeneration: plan.generation, candidate, ownerWinner });
      },
      readinessFootprint,
    );
    if (!snapshot) return null;
    const { planKey, canonicalGeneration, candidate, ownerWinner } = snapshot;
    const directoryAttempt = { ...candidate.attempt, position: BigInt(candidate.attempt.position) };
    const locator: IdentityScopeCommittedLocator = {
      registration,
      expected: {
        key: { scopeId: scope, source: { kind: 'library', identity: source } },
        captureId,
        committedRevision: BigInt(candidate.revision),
      },
      completion: {
        kind: 'repair',
        receiving: directory,
        attempt: directoryAttempt,
      },
    };
    const committed = await resolveCommittedIdentityScopeReceipt(pool, { locator, context });
    if (
      committed.status !== 'observed' ||
      committed.evidence.sealDigest !== sealDigest ||
      committed.evidence.sourceGeneration !== source.generation ||
      committed.evidence.native.partition !== home ||
      committed.evidence.native.epoch !== candidate.finish_epoch ||
      committed.evidence.native.position <= BigInt(candidate.finish_position)
    )
      return null;
    return {
      key,
      planKey,
      canonicalGeneration,
      sourceFence,
      captureId,
      captureRevision: candidate.revision,
      registration,
      sealDigest,
      directory,
      directoryAttempt,
      preparation: {
        partition: home,
        transactionId: candidate.prepared_transaction,
        epoch: candidate.prepared_epoch,
        position: BigInt(candidate.prepared_position),
      },
      finish: {
        partition: home,
        transactionId: candidate.finish_transaction,
        epoch: candidate.finish_epoch,
        position: BigInt(candidate.finish_position),
      },
      ready: committed.evidence.native,
      readyEvidence: committed.evidence,
      completionRevision: committed.evidence.completionRevision.toString(),
      completionVersion: committed.evidence.completionVersion.toString(),
      ownerWinner,
    };
  } catch (error) {
    if (
      work.failure ||
      (error instanceof ProblemError && error.code === 'dependency_unavailable') ||
      classifyUnavailability(error)
    )
      return null;
    throw error;
  }
}
