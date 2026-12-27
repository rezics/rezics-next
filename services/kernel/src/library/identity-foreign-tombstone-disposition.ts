import type { Pool } from 'pg';
import { classifyUnavailability } from '../access/unavailable.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { identityJobPartition, serializeIdentityValue as json } from '../semantic/identity-adapters/index.ts';
import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { identityScopeAddress } from '../semantic/identity-scoped-observations.ts';
import {
  identitySourceConsumerLibraryWork,
  isPrepaidIdentitySourceConsumerMaintenance,
} from '../semantic/identity-source-consumer-maintenance.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { builtinCollectionId } from './builtin-identity.ts';
import { instrumentNativeCollectionWork, type NativeCollectionWork } from './collection-native-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import type { ForeignLibraryAdmissionTicket } from './identity-foreign-consumed-ticket.ts';
import { readForeignLibraryDriverManifest } from './identity-foreign-driver-manifest.ts';
import disposition from './identity-foreign-tombstone-disposition.sql';
import { digestLibraryIdentityValue, libraryIdentityPlanKey } from './identity-native-planner.ts';
import { bindLibraryIdentityPrepaidWork, libraryIdentityFootprint } from './identity-native-planner-work.ts';
import type { LibraryScopeEffectsKey } from './identity-scope-effects.ts';

type Ticket = Pick<
  ForeignLibraryAdmissionTicket,
  | 'job'
  | 'scope'
  | 'sourceIdentity'
  | 'captureId'
  | 'registration'
  | 'preparation'
  | 'directoryTransactionId'
  | 'sealDigest'
  | 'context'
>;
type Row = {
  tombstone_receipt: string;
  tombstone_transaction: string;
  authn_epoch: string;
  finish_transaction: string;
  finish_position: string;
  version: string;
  foreign_driver_manifest: unknown;
  seal: unknown;
};
export type ForeignLibraryTombstoneDisposition = Readonly<{
  key: LibraryScopeEffectsKey;
  registration: string;
  captureId: string;
  directory: Readonly<{ transactionId: string; pageId: string }>;
  tombstone: Readonly<{ receiptId: string; transactionId: string; minimumAuthnEpoch: string }>;
  finish: IdentityNativeReceipt;
  preparation: IdentityNativeReceipt;
  scopeVersion: string;
  sealDigest: string;
  driverManifestDigest: string;
}>;

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function tombstoneFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  if (sql !== disposition.sql) return undefined;
  return {
    candidateKeys: 0,
    nativeRows: 16,
    nativePoints: 16,
    identityMetadataRows: 0,
    witnessKeys: 0,
    statements: 1,
    bytes: statementBytes(sql) + Buffer.byteLength(json(values)) + 7168,
    emptySeeks: 16,
  };
}

/** Native negative disposition for an already-finished foreign private Source.
 * The account cannot serve, and every sealed effect was settled before Source finish.
 * The job home still owns copying and deciding whether these receipts can count.
 */
export async function readForeignLibraryTombstoneDisposition(
  pool: Pool,
  input: Ticket,
  work: NativeCollectionWork,
): Promise<ForeignLibraryTombstoneDisposition | null> {
  const { registration, captureId, directoryTransactionId, context, sealDigest: expectedSeal } = input;
  const key: LibraryScopeEffectsKey = structuredClone({
    job: input.job,
    sourceIdentity: input.sourceIdentity,
    scope: input.scope,
  });
  const { job, sourceIdentity: source, scope } = key;
  const preparation = structuredClone(input.preparation);
  if (
    source.scope !== 'private_builtin' ||
    source.incarnation !== `${source.collectionId}:everything` ||
    source.collectionId !== builtinCollectionId(source.accountId, { kind: 'everything' }) ||
    scope !== 'collection-source' ||
    !uuid.test(registration) ||
    !uuid.test(captureId) ||
    !uuid.test(directoryTransactionId) ||
    !uuid.test(preparation.pageId) ||
    !uuid.test(preparation.native.transactionId) ||
    isPrepaidIdentitySourceConsumerMaintenance(pool)
  )
    return null;
  const home = partitionOf(source.route);
  const route = routeOf(source.accountId);
  if (
    route === null ||
    partitionOf(route) !== home ||
    identityJobPartition(job) === home ||
    preparation.native.partition !== home ||
    preparation.native.epoch !== source.ownerEpoch ||
    preparation.native.position <= 0n ||
    identitySourceConsumerLibraryWork(pool, context.identityConsumerWork, context.deadline) !== work
  )
    return null;
  bindLibraryIdentityPrepaidWork(pool, work, context.deadline);
  const sourceKey = identityScopeAddress({ source: { kind: 'library', identity: source }, scopeId: scope }).source;
  const plan = libraryIdentityPlanKey(key);
  try {
    const row = await instrumentNativeCollectionWork(
      pool,
      work,
      (sql, values) => tombstoneFootprint(sql, values) ?? libraryIdentityFootprint(sql, values, work),
      () =>
        withReadTransaction(
          pool,
          async (tx) => {
            const { rows } = await tx.query<Row>(disposition.sql, [
              source.route,
              source.collectionId,
              route,
              source.accountId,
              home,
              sourceKey,
              registration,
              job.jobId,
              job.epoch.toString(),
              captureId,
              json(source),
              plan,
              preparation.pageId,
              directoryTransactionId,
              preparation.native.transactionId,
              source.ownerEpoch,
              preparation.native.position.toString(),
            ]);
            return rows.length === 1 ? rows[0]! : null;
          },
          context.deadline,
        ),
    );
    if (!row?.seal) return null;
    const sealDigest = digestLibraryIdentityValue(row.seal);
    if (expectedSeal !== undefined && expectedSeal !== sealDigest) return null;
    const manifest = readForeignLibraryDriverManifest(row.foreign_driver_manifest, sealDigest);
    if (!manifest) return null;
    return {
      key,
      registration,
      captureId,
      directory: { transactionId: directoryTransactionId, pageId: preparation.pageId },
      tombstone: {
        receiptId: row.tombstone_receipt,
        transactionId: row.tombstone_transaction,
        minimumAuthnEpoch: row.authn_epoch,
      },
      finish: {
        partition: home,
        epoch: source.ownerEpoch,
        transactionId: row.finish_transaction,
        position: BigInt(row.finish_position),
      },
      preparation: preparation.native,
      scopeVersion: row.version,
      sealDigest,
      driverManifestDigest: digestLibraryIdentityValue(manifest),
    };
  } catch (error) {
    if (work.failure || classifyUnavailability(error)) return null;
    throw error;
  }
}
