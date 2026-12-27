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

export function validateNativeRecordSourceSetSnapshot(set: SemanticRecordSourceSetSnapshot): void {
  nativeRecordSourceSetProducer().validateSemanticRecordSourceSetLocator(set.locator);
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

export function recordSourceSetStorageKey(locator: SemanticRecordSourceSetLocator): [number, string, string] {
  nativeRecordSourceSetProducer().validateSemanticRecordSourceSetLocator(locator);
  return [locator.partition, locator.transactionId, locator.incarnation];
}

function commandLocator(tx: CommandTransaction, handle: SemanticRecordSourceSet): SemanticRecordSourceSetLocator {
  const producer = nativeRecordSourceSetProducer();
  const locator = producer.semanticRecordSourceSetLocator(tx, handle);
  producer.validateSemanticRecordSourceSetLocator(locator);
  const command = currentCommand(tx);
  if (locator.partition !== command.partition || locator.transactionId !== command.transactionId)
    throw new TypeError('Native record source set belongs to another command');
  return Object.freeze({ ...locator });
}
function declaredLocator(tx: CommandTransaction, declaration: Declaration): SemanticRecordSourceSetLocator {
  const locator = commandLocator(tx, declaration.handle);
  if (locator.incarnation !== declaration.locator.incarnation)
    throw new TypeError('Native record source set incarnation changed');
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
  const key = recordSourceSetStorageKey(set);
  const verifySeal =
    accounts !== undefined && nativeRecordSourceSetProducer().requiresScopedSourceSetSeal(tx, declaration.handle);
  const sealGuard = verifySeal
    ? `AND EXISTS (
         SELECT 1 FROM semantic.record_source_set s
         WHERE (s.partition_no,s.transaction_id,s.incarnation)=($1,$2,$3)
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
       SELECT $1,a."accountRoute",a."accountId",input.kind,input.locator,a.roles,1
       FROM unnest($5::text[], $6::bytea[]) WITH ORDINALITY AS input(kind,locator,ordinal)
       CROSS JOIN LATERAL jsonb_to_recordset($7::jsonb -> ((input.ordinal - 1)::integer))
         AS a("accountRoute" integer,"accountId" uuid,roles integer)
       ORDER BY input.ordinal,a."accountRoute",a."accountId"
     )`;
  const accepted = await tx.query<{ original_ok: boolean; copy_ok: boolean; needs_position: boolean }>({
    name: verifySeal
      ? 'history_record_sealed_source_set_copies_v1'
      : accounts
        ? 'history_record_scoped_source_set_copies_v2'
        : 'history_record_source_set_copies_v2',
    text: `WITH original AS (
       INSERT INTO core.record_history_source_set
         (source_partition,original_transaction,set_incarnation,original_position,producer_version,metadata_state)
       VALUES($1,$2,$3,$4,1,'building')
       ON CONFLICT (source_partition,original_transaction) DO SELECT FOR SHARE
       RETURNING set_incarnation,original_position
     ), eligible AS MATERIALIZED (
       SELECT 1 FROM original WHERE set_incarnation=$3
         AND (original_position IS NULL OR $4::bigint IS NULL OR original_position=$4)
         ${sealGuard}
     ), copy AS (
       INSERT INTO core.record_history_source_set_copy
         (source_partition,original_transaction,set_incarnation,partition_no,artifact_type,locator,
          original_position,producer_version)
       SELECT $1,$2,$3,$1,input.kind,input.locator,$4,1 FROM eligible
       CROSS JOIN unnest($5::text[], $6::bytea[]) AS input(kind,locator)
       ON CONFLICT (partition_no,artifact_type,locator) DO SELECT FOR SHARE
       RETURNING source_partition,original_transaction,set_incarnation,original_position,producer_version
     )
     ${enroll}
     SELECT EXISTS (SELECT 1 FROM eligible) AS original_ok,
       (SELECT count(*) FROM copy WHERE (source_partition,original_transaction,set_incarnation)=($1,$2,$3)
         AND producer_version=1
         AND (original_position IS NULL OR $4::bigint IS NULL OR original_position=$4)) = cardinality($5::text[]) AS copy_ok,
       (EXISTS (SELECT 1 FROM original WHERE original_position IS NULL)
        OR EXISTS (SELECT 1 FROM copy WHERE original_position IS NULL)) AS needs_position`,
    values: [
      ...key,
      position?.toString() ?? null,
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
  await tx.query(
    `WITH positioned AS (
       UPDATE core.record_history_source_set SET original_position=$4
       WHERE (source_partition,original_transaction,set_incarnation)=($1,$2,$3) AND original_position IS NULL
     )
     UPDATE core.record_history_source_set_copy SET original_position=$4
     WHERE (source_partition,original_transaction,set_incarnation)=($1,$2,$3)
       AND partition_no=$1 AND original_position IS NULL`,
    [...recordSourceSetStorageKey(locator), position.toString()],
  );
}
