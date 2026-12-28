import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { serializeIdentityValue as json } from './identity-core/index.ts';
import receivingSelectionRead from './identity-receiving-selection-read.sql';
import receivingLookup from './identity-epoch-store-receiving-lookup.sql';
import receivingPlan from './identity-epoch-store-receiving-plan.sql';
import consumerCurrent from './identity-scoped-consumer-current.sql';
import consumerReceipt from './identity-scoped-consumer-receipt.sql';
import consumerWork from './identity-scoped-consumer-work.sql';
import consumerConflict from './identity-scoped-consumer-conflict.sql';
import consumerInsert from './identity-scoped-consumer-insert.sql';
import consumerNative from './identity-scoped-consumer-native.sql';
import insertNativeCommit from './identity-epoch-store-insert-native-commit.sql';
import commandTime from '../command/time.sql';
import commandNoEffect from '../command/no-effect-fence.sql';
import partitionRead from '../partition/read.sql';

/** Only exact original owner statements have known accounting. In particular,
 * Library seal and receiving SQL need their owners' actual footprints; unfamiliar
 * SQL remains undefined and is refused by NativeCollectionWork before dispatch.
 * Each native projection below is fixed or schema-bounded (seal <=4096 bytes).
 */
export function scopeConsumerFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
  // Exact positional operands are part of the proof. Reject extra, unbounded or
  // structurally different parameters before a connection can dispatch this SQL.
  const text = (max: number) => (v: unknown) => typeof v === 'string' && Buffer.byteLength(v) <= max;
  const positive = (v: unknown) =>
    typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n;
  const integer =
    (max: number, min = 0) =>
    (v: unknown) =>
      typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
  const id = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
  const hash = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
  const document = (max: number) => (v: unknown) => {
    if (!text(max)(v)) return false;
    try {
      const parsed: unknown = JSON.parse(v as string);
      return !!parsed && typeof parsed === 'object';
    } catch {
      return false;
    }
  };
  const home = integer(4095);
  const epoch = integer(2147483647, 1);
  const scope = (v: unknown) => text(256)(v) && (v as string).length > 0;
  let operands: readonly ((v: unknown) => boolean)[];
  let rows: number;
  let outputBytes: number;
  let statements = 1;
  let emptySeeks = 1;
  if (sql === consumerCurrent.sql || sql === consumerWork.sql) {
    operands = [
      home,
      hash,
      scope,
      id,
      id,
      id,
      positive,
      document(1024),
      document(4096),
      epoch,
      id,
      id,
      integer(2147483647),
    ];
    rows = 7;
    // Both projections return only these two bigint strings, the <=256-byte
    // generation and <=4096-byte native JSON seal. Six bytes per generation byte
    // covers JSON escaping; no arbitrary capture or maintenance allowance leaves.
    outputBytes =
      Buffer.byteLength(
        JSON.stringify([
          { revision: '9'.repeat(19), version: '9'.repeat(19), source_generation: 'f'.repeat(256), seal: null },
        ]),
      ) +
      5 * 256 +
      4096;
  } else if (sql === receivingSelectionRead.sql) {
    operands = [home, id, positive, scope, id, id];
    rows = 2; // One unique receiving record and its exact native commit.
    outputBytes = 128;
  } else if (sql === receivingLookup.sql) {
    operands = [home, id, positive, scope, id, id, epoch, positive];
    // Record, original commit, current partition, gate, effect, effect commit,
    // and its exact step. The original writer bounds binding to 4096 and
    // frontier to 2048; fixed receipt locators and scalar fields fit the rest.
    rows = 7;
    outputBytes = 8192;
  } else if (sql === receivingPlan.sql) {
    operands = [home, id, positive, scope];
    rows = 3;
    outputBytes = 6144;
  } else if (
    sql ===
    `SELECT pending_job,pending_epoch FROM semantic.identity_epoch_receiving_gate
    WHERE partition_no=$1 AND owner_id=$2 AND original=$3 AND owner_epoch=$4 FOR UPDATE`
  ) {
    operands = [home, id, id, epoch];
    rows = 1;
    outputBytes = 128;
  } else if (
    sql ===
    `SELECT native_partition,native_epoch,native_position,native_transaction_id
      FROM semantic.identity_epoch_effect_receipt WHERE partition_no=$1 AND job_id=$2 AND step=$3 AND effect_key=$4 FOR UPDATE`
  ) {
    operands = [home, id, (v) => v === 'library-private-follow-counts', scope];
    rows = 1;
    outputBytes = 128;
  } else if (
    sql ===
    `SELECT c.transaction_id,c.epoch,c.position FROM semantic.identity_epoch_native_commit c
        JOIN semantic.identity_epoch_receiving_custody a ON (a.partition_no,a.transaction_id)=(c.partition_no,c.transaction_id)
        WHERE a.partition_no=$1 AND a.job_id=$2 AND a.effect_key=$3 AND c.purpose='identity-receiving-custody' AND c.xmin=a.xmin`
  ) {
    operands = [home, id, scope];
    rows = 2;
    outputBytes = 128;
  } else if (sql === consumerReceipt.sql) {
    operands = [home, hash, scope, id, id, positive, hash, id];
    rows = 3;
    outputBytes = 2048;
  } else if (
    sql === consumerConflict.sql ||
    sql === consumerNative.sql ||
    sql === partitionRead.sql ||
    sql === commandNoEffect.sql
  ) {
    operands =
      sql === consumerConflict.sql
        ? [home, hash, scope, id, id, positive]
        : sql === consumerNative.sql
          ? [home, id]
          : sql === partitionRead.sql
            ? [home]
            : [home, id, (v) => v === null]; // A receipt write is a different native command.
    rows = 1;
    outputBytes = 1024;
  } else if (sql === commandTime.sql) {
    operands = [text(128)];
    rows = 0;
    emptySeeks = 0;
    outputBytes = 128;
  } else if (sql === insertNativeCommit.sql) {
    operands = [home, id, (v) => v === 'identity-scope-finish'];
    rows = 2;
    emptySeeks = 0;
    outputBytes = 128;
  } else if (sql === consumerInsert.sql) {
    operands = [home, hash, scope, id, id, id, positive, document(1024), scope, positive, hash, epoch, positive, id];
    // One insert, two FK points and seven exact-key rows in the deferred native
    // fence constraint. None of these charges depends on returned row counts.
    rows = 1 + 2 + 7;
    statements = 1 + 2 + 1; // INSERT, two FK checks, deferred seven-key query.
    emptySeeks = 1; // The deferred EXISTS can refuse even an inserted row.
    outputBytes = 0;
  } else if (
    sql === 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' ||
    sql === 'BEGIN ISOLATION LEVEL SERIALIZABLE' ||
    sql === 'COMMIT' ||
    sql === 'ROLLBACK' ||
    sql === "SET LOCAL lock_timeout = '200ms'" ||
    /^SET LOCAL statement_timeout = '[1-9][0-9]{0,3}ms'$/.test(sql)
  ) {
    operands = [];
    rows = 0;
    emptySeeks = 0;
    outputBytes = 0;
  } else {
    return undefined;
  }
  if (values.length !== operands.length || operands.some((accept, i) => !accept(values[i]))) return undefined;
  return Object.freeze({
    // These exact bodies enumerate no candidates, read no Semantic basis metadata,
    // and expand no listing witnesses. Native indexed joins are charged below.
    candidateKeys: 0,
    identityMetadataRows: 0,
    nativeRows: rows,
    nativePoints: rows,
    witnessKeys: 0,
    statements,
    bytes: Buffer.byteLength(sql) + Buffer.byteLength(json(values)) + outputBytes,
    emptySeeks,
  });
}
