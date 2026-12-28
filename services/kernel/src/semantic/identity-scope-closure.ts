import type { Pool } from 'pg';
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
