import type { Pool } from 'pg';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import {
  readForeignLibraryDriverManifest,
  type ForeignLibraryDriverManifest,
  type LibraryScopeEffectSeal,
  type LibraryScopeEffectsKey,
} from '../library/identity-scope-effects.ts';
import { partitionOf } from '../route/route.ts';
import { identityJobPartition, type IdentityNativeReceipt } from './identity-adapters/identity-epoch-contract.ts';
import { serializeIdentityValue as json } from './identity-core/index.ts';
import { digest, params, persistedSeal } from './identity-scope-address.ts';
import type * as S from './identity-scope-types.ts';
import { withReadTransaction } from './read.ts';
import { IDENTITY_SCOPE_RETIREMENT } from './events.ts';
import { recordIdentityEpochNativeCommit } from './identity-adapters/native-commit.ts';
import withdrawBeforeDispatch from './identity-scope-withdraw-before-dispatch.sql';
import foreignRoleReceipt from './identity-scope-foreign-role-receipt.sql';

export { identityScopeAddress, libraryScopeSourceKey } from './identity-scope-address.ts';
export type { IdentityScopeObservation } from './identity-scope-types.ts';

/** Released Source-local proof of the six roles at this exact verified EOF.
 * This is one operand for job-home completion, without publication authority.
 */
export async function readForeignLibraryRoleClosure(
  pool: Pool,
  input: LibraryScopeEffectsKey &
    Readonly<{
      registration: string;
      captureId: string;
      sealDigest?: string;
      preparation?: Readonly<{ pageId: string; native: IdentityNativeReceipt }>;
      deadline: number;
    }>,
): Promise<Readonly<{
  manifest: ForeignLibraryDriverManifest;
  finish: IdentityNativeReceipt;
  version: string;
}> | null> {
  const identity = input.sourceIdentity;
  if (
    identity.scope !== 'private_builtin' ||
    identity.incarnation !== `${identity.collectionId}:everything` ||
    input.scope !== 'collection-source' ||
    (input.preparation && input.preparation.native.partition !== partitionOf(identity.route)) ||
    partitionOf(identity.route) === identityJobPartition(input.job) ||
    Date.now() >= input.deadline
  )
    return null;
  const key: S.IdentityScopeKey = { source: { kind: 'library', identity }, scopeId: input.scope };
  const row = await withReadTransaction(
    pool,
    async (tx) => {
      const { rows } = await tx.query<{
        foreign_driver_manifest: unknown;
        seal: LibraryScopeEffectSeal;
        version: string;
        partition_no: number;
        transaction_id: string;
        epoch: number;
        position: string;
      }>(foreignRoleReceipt.sql, [
        ...params(key),
        input.registration,
        input.job.jobId,
        input.job.epoch.toString(),
        input.captureId,
        identity.generation,
        json(key.source),
        input.sealDigest ?? null,
        input.preparation?.pageId ?? null,
        input.preparation?.native.transactionId ?? null,
        input.preparation?.native.epoch ?? null,
        input.preparation?.native.position.toString() ?? null,
      ]);
      return rows.length === 1 ? rows[0]! : null;
    },
    input.deadline,
  );
  if (!row?.seal) return null;
  const sealDigest = digest(persistedSeal(row.seal));
  if (input.sealDigest !== undefined && sealDigest !== input.sealDigest) return null;
  const manifest = readForeignLibraryDriverManifest(row.foreign_driver_manifest, sealDigest);
  if (!manifest) return null;
  return {
    manifest,
    finish: {
      partition: row.partition_no,
      transactionId: row.transaction_id,
      epoch: row.epoch,
      position: BigInt(row.position),
    },
    version: row.version,
  };
}

export function foreignLibraryRoleClosureCost(sql: string): readonly [points: number, resultBytes: number] | undefined {
  return sql === foreignRoleReceipt.sql ? [8, 7168] : undefined;
}

export function libraryScopeWithdrawalCost(sql: string): readonly [points: number, resultBytes: number] | undefined {
  return sql === withdrawBeforeDispatch.sql ? [11, 128] : undefined;
}

export type LibraryScopeWithdrawalReceipt = readonly [
  earlyTransactionId: string,
  copyTransactionId: string,
  proofDigest: string,
];

/** The caller holds the Source lock and has compared the tombstone with its saved
 * proof. Keep cancellation, the withdrawal receipt and retirement in that command.
 */
export async function withdrawLibraryScopeBeforeDispatch(
  tx: CommandTransaction,
  ticket: LibraryScopeEffectsKey &
    Readonly<{
      registration: string;
      captureId: string;
      preparation: { native: IdentityNativeReceipt };
      directoryDisposition: IdentityNativeReceipt;
      generation: string;
      sequence: string;
    }>,
  proof: Readonly<{
    sourceKey: string;
    planKey: string;
    original: string;
    receipt: LibraryScopeWithdrawalReceipt;
  }>,
) {
  const { job, sourceIdentity, registration, captureId, scope } = ticket;
  const { sourceKey, planKey, original, receipt } = proof;
  const withdrawn = await tx.query(withdrawBeforeDispatch.sql, [
    ticket.preparation.native.partition,
    sourceKey,
    registration,
    captureId,
    job.jobId,
    job.epoch.toString(),
    sourceIdentity.route,
    sourceIdentity.collectionId,
    planKey,
    original,
    ticket.directoryDisposition.partition,
    ticket.generation,
    currentCommand(tx).transactionId,
    ticket.sequence,
    ...receipt,
  ]);
  if (withdrawn.rowCount !== 1) return null;
  recordIdentityEpochNativeCommit(tx, 'identity-scope-cancellation');
  return {
    type: IDENTITY_SCOPE_RETIREMENT,
    data: { sourceKey, scope, registration, captureId, phase: 'retiring' },
  };
}
