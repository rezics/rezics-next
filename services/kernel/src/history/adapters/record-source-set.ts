import { currentCommand, type CommandTransaction } from '../../command/command.ts';
import {
  nativeRecordSourceSetProducer,
  type SemanticRecordSourceSet,
  type SemanticRecordSourceSetLocator,
  type SemanticRecordSourceSetSnapshot,
} from './record-source-set-native.ts';
import { type HistoryLocator, type HistoryScope, encodeLocator } from '../contract/index.ts';

export type { SemanticRecordSourceSet } from '../../semantic/record-source-set.ts';
export const MAX_NATIVE_RECORD_SOURCE_SET_MEMBERS = 512;
type Declaration = Readonly<{ handle: SemanticRecordSourceSet; locator: SemanticRecordSourceSetLocator }> & {
  needsPosition: boolean;
};
const sets = new WeakMap<CommandTransaction, Declaration>();

export function validateNativeRecordSourceSetLocator(locator: SemanticRecordSourceSetLocator): void {
  if (
    Object.keys(locator).length !== 3 ||
    !Number.isInteger(locator.partition) ||
    locator.partition < 0 ||
    locator.partition > 4095 ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(locator.transactionId) ||
    !Number.isSafeInteger(locator.revision) ||
    locator.revision < 1
  )
    throw new TypeError('Invalid native record source set locator');
}
export function validateNativeRecordSourceSetSnapshot(set: SemanticRecordSourceSetSnapshot): void {
  validateNativeRecordSourceSetLocator(set.locator);
  if (
    Object.keys(set).length !== 3 ||
    typeof set.digest !== 'string' ||
    !set.digest.length ||
    !Number.isInteger(set.members) ||
    set.members < 0 ||
    set.members > MAX_NATIVE_RECORD_SOURCE_SET_MEMBERS
  )
    throw new TypeError('Invalid native record source set snapshot');
}

/** History's existing byte keys encode the real structured locator. They are not Source IDs. */
export function recordSourceSetStorageKey(locator: SemanticRecordSourceSetLocator): [number, Buffer, Buffer] {
  validateNativeRecordSourceSetLocator(locator);
  return [locator.partition, Buffer.from(locator.transactionId, 'utf8'), Buffer.from(String(locator.revision), 'utf8')];
}
function commandLocator(tx: CommandTransaction, handle: SemanticRecordSourceSet): SemanticRecordSourceSetLocator {
  const locator = nativeRecordSourceSetProducer().semanticRecordSourceSetLocator(tx, handle);
  validateNativeRecordSourceSetLocator(locator);
  const command = currentCommand(tx);
  if (locator.partition !== command.partition || locator.transactionId !== command.transactionId)
    throw new TypeError('Native record source set belongs to another command');
  return Object.freeze({ ...locator });
}
function declaredLocator(tx: CommandTransaction, declaration: Declaration): SemanticRecordSourceSetLocator {
  const locator = commandLocator(tx, declaration.handle);
  if (locator.revision !== declaration.locator.revision)
    throw new TypeError('Native record source set revision changed');
  return locator;
}

// The real owner validates provenance synchronously, before any nested serialization.
export function rememberCommandRecordSourceSet(tx: CommandTransaction, sourceSet: SemanticRecordSourceSet): void {
  const locator = commandLocator(tx, sourceSet);
  sets.set(tx, { handle: sourceSet, locator, needsPosition: false });
}
export function hasCommandRecordSourceSet(tx: CommandTransaction): boolean {
  return sets.has(tx);
}
export function releaseCommandRecordSourceSet(tx: CommandTransaction): void {
  sets.delete(tx);
}

/** Validation of persisted provisional metadata only. Never used as native producer evidence. */
export function validateRecordSourceSetCommitment(
  set: Readonly<{
    sourcePartition: number;
    locator: Uint8Array;
    revision: Uint8Array;
    originalTransaction: string;
    memberCount: number;
  }>,
): void {
  if (
    Object.keys(set).length !== 5 ||
    !Number.isInteger(set.sourcePartition) ||
    set.sourcePartition < 0 ||
    set.sourcePartition > 4095 ||
    !(set.locator instanceof Uint8Array) ||
    set.locator.byteLength < 1 ||
    set.locator.byteLength > 256 ||
    !(set.revision instanceof Uint8Array) ||
    set.revision.byteLength < 1 ||
    set.revision.byteLength > 256 ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(set.originalTransaction) ||
    !Number.isInteger(set.memberCount) ||
    set.memberCount < 1 ||
    set.memberCount > MAX_NATIVE_RECORD_SOURCE_SET_MEMBERS
  )
    throw new TypeError('Invalid native record source set commitment');
}

/** Bind the actual codec/SDK-generated artifact inside the native command transaction.
 * Membership and digest are unknown while Source is building. Its native commit guard must
 * seal or roll back this transaction, including all these associations. No second checkout. */
export async function recordCommandRecordSourceSetCopy(
  tx: CommandTransaction,
  locator: HistoryLocator,
  position: bigint | null,
): Promise<void> {
  return recordCommandRecordSourceSetCopies(tx, [locator], position);
}

type EncodedCopy = { artifactType: HistoryLocator['artifactType']; locator: Buffer };
export type ScopedHistoryCopy = EncodedCopy & { accounts: HistoryScope['accounts'] };

export async function recordCommandRecordSourceSetCopies(
  tx: CommandTransaction,
  locators: readonly HistoryLocator[],
  position: bigint | null,
): Promise<void> {
  if (!hasCommandRecordSourceSet(tx)) return;
  const copies = locators.map((locator) => ({
    artifactType: locator.artifactType,
    locator: Buffer.from(encodeLocator(locator)),
  }));
  return associateSourceSetCopies(tx, copies, position);
}

export function recordScopedSourceSetCopies(
  tx: CommandTransaction,
  copies: readonly ScopedHistoryCopy[],
  position: bigint,
): Promise<void> {
  return associateSourceSetCopies(
    tx,
    copies,
    position,
    copies.map((copy) => copy.accounts),
  );
}

async function associateSourceSetCopies(
  tx: CommandTransaction,
  copies: readonly EncodedCopy[],
  position: bigint | null,
  accounts?: readonly HistoryScope['accounts'][],
): Promise<void> {
  const declaration = sets.get(tx);
  if (!declaration) return;
  const set = declaredLocator(tx, declaration);
  const command = currentCommand(tx);
  const key = recordSourceSetStorageKey(set);
  const verifySeal =
    accounts !== undefined && nativeRecordSourceSetProducer().requiresScopedSourceSetSeal(tx, declaration.handle);
  const sealGuard = verifySeal
    ? `AND EXISTS (
         SELECT 1 FROM semantic.record_source_set s
         WHERE (s.partition_no,s.transaction_id,s.revision)=($1,$4,$6)
           AND s.sealed AND s.native_xid=pg_current_xact_id()::text
       )`
    : '';
  // A just-inserted row is already owned by this transaction. For a prior
  // association, keep its share lock until the command commits.
  // Receipt and outbox scopes come from the same command declaration, in artifact order.
  // Staged copies already own their receiving scopes and only need the association.
  const enroll =
    accounts === undefined
      ? ''
      : `
     , roles AS (
       INSERT INTO core.history_locator
         (partition_no,account_route,account_id,artifact_type,locator,roles,minimizer_version)
       SELECT $7,a."accountRoute",a."accountId",input.kind,input.locator,a.roles,1
       FROM unnest($8::text[], $9::bytea[]) WITH ORDINALITY AS input(kind,locator,ordinal)
       CROSS JOIN LATERAL jsonb_to_recordset($10::jsonb -> ((input.ordinal - 1)::integer))
         AS a("accountRoute" integer,"accountId" uuid,roles integer)
       ORDER BY input.ordinal,a."accountRoute",a."accountId"
     )`;
  const accepted = await tx.query<{ original_ok: boolean; copy_ok: boolean; needs_position: boolean }>({
    name: verifySeal
      ? 'history_record_sealed_source_set_copies_v1'
      : accounts
        ? 'history_record_scoped_source_set_copies_v2'
        : 'history_record_source_set_copies_v2',
    text: `WITH inserted AS (
       INSERT INTO core.record_history_source_set
         (source_partition,set_locator,set_revision,original_transaction,original_position,member_count,
          producer_version,native_revision,snapshot_digest,metadata_state)
       VALUES($1,$2,$3,$4,$5,NULL,1,$6,NULL,'building') ON CONFLICT DO NOTHING
       RETURNING original_transaction,original_position,native_revision,metadata_state
     ), existing AS (
       SELECT original_transaction,original_position,native_revision,metadata_state
       FROM core.record_history_source_set
       WHERE (source_partition,set_locator,set_revision)=($1,$2,$3) AND NOT EXISTS (SELECT 1 FROM inserted)
       FOR SHARE
     ), original AS (
       SELECT * FROM inserted UNION ALL SELECT * FROM existing
     ), eligible AS MATERIALIZED (
       SELECT 1 FROM original WHERE original_transaction=$4 AND native_revision=$6 AND metadata_state<>'legacy'
         AND (original_position IS NULL OR $5::bigint IS NULL OR original_position=$5)
         ${sealGuard}
     ), copy AS (
       INSERT INTO core.record_history_source_set_copy
         (source_partition,set_locator,set_revision,partition_no,artifact_type,locator,
          original_transaction,original_position,producer_version)
       SELECT $1,$2,$3,$7,input.kind,input.locator,$4,$5,1 FROM eligible
       CROSS JOIN unnest($8::text[], $9::bytea[]) AS input(kind,locator)
       ON CONFLICT (partition_no,artifact_type,locator) DO SELECT FOR SHARE
       RETURNING source_partition,set_locator,set_revision,original_transaction,original_position,producer_version
     )
     ${enroll}
     SELECT EXISTS (SELECT 1 FROM eligible) AS original_ok,
       (SELECT count(*) FROM copy WHERE (source_partition,set_locator,set_revision)=($1,$2,$3)
         AND original_transaction=$4 AND producer_version=1
         AND (original_position IS NULL OR $5::bigint IS NULL OR original_position=$5)) = cardinality($8::text[]) AS copy_ok,
       (EXISTS (SELECT 1 FROM original WHERE original_position IS NULL)
        OR EXISTS (SELECT 1 FROM copy WHERE original_position IS NULL)) AS needs_position`,
    values: [
      ...key,
      set.transactionId,
      position?.toString() ?? null,
      set.revision,
      command.partition,
      copies.map((copy) => copy.artifactType),
      copies.map((copy) => copy.locator),
      ...(accounts ? [JSON.stringify(accounts)] : []),
    ],
  });
  if (!accepted.rows[0]?.original_ok) throw new TypeError('Conflicting immutable native record source set');
  if (!accepted.rows[0].copy_ok) throw new TypeError('Conflicting native record source set copy');
  // An earlier staged copy can still need its position after receipt and outbox enrollment.
  declaration.needsPosition ||= accepted.rows[0].needs_position;
}

export async function finalizeCommandRecordSourceSet(tx: CommandTransaction, position: bigint): Promise<void> {
  const declaration = sets.get(tx);
  if (!declaration) return;
  const locator = declaredLocator(tx, declaration);
  if (!declaration.needsPosition) return;
  // Existing finalization order remains after generated coordinates, before native COMMIT.
  // Locator validation is not a seal or an immutable membership assertion.
  const command = currentCommand(tx);
  await tx.query(
    `WITH positioned AS (
       UPDATE core.record_history_source_set SET original_position=$4
       WHERE (source_partition,set_locator,set_revision)=($1,$2,$3) AND original_position IS NULL
     )
     UPDATE core.record_history_source_set_copy SET original_position=$4
     WHERE partition_no=$5 AND original_transaction=$6 AND original_position IS NULL`,
    [...recordSourceSetStorageKey(locator), position.toString(), command.partition, command.transactionId],
  );
}
