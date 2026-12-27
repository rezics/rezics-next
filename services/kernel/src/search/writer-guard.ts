import { claimSubjectBirth } from './indexer.ts';
import { bindWriterGenerationReader, readSearchWriterGenerationEvidence } from './fenced-writer-proof.ts';
import {
  dispatchBookBirth,
  enrollSubjectBirth,
  enrollmentCut,
  type WriterEnrollment,
  type SettleBookBirth,
  type SubjectBirthObservation,
} from './subject-birth-custody.ts';
import { createSubjectAllocationReader, createSubjectBirthWindow } from './subject-birth-window.ts';
import { retainTypeCollectionRankActions, TypeCollectionRankReadbackRequired } from './type-collection-rank-intake.ts';
import { createHash } from 'node:crypto';
import { SEARCH_IDENTITY_WRITER_CHUNK } from './writer-limits.ts';
import type { Pool } from 'pg';
import type { AccountDiscoveryRepairObservation } from '../access/account-discovery-source.ts';
import {
  drainGenerationPublicationProofCopy,
  drainReleasedPublicationPit,
  hasRetainedWriterPublicationCopies,
  nextWriterPublicationHomes,
} from './publication-proof-copy.ts';
import {
  advanceWriterPublicationAdmission,
  lockPublicationFence,
  lockWriterPublicationAdmission,
  readPublicationFence,
} from './publication-admission.ts';
import type { PublicFilterConsumer } from '../semantic/public-filter-source-contract.ts';
import { PUBLIC_FILTER_PREPARATION_INPUT_LIMIT } from './public-filter-budget.ts';
import type {
  PublicFilterConsumerContext,
  PublicFilterConsumerUnavailable,
} from './public-filter-consumer-contract.ts';
import { isDeepStrictEqual } from 'node:util';
import {
  currentCommand,
  currentCommandResources,
  isUnconfirmedCommandCommit,
  noEffect,
  projectionCommandAttempt,
  projectionSettlementAttempt,
  type ProjectionSettlement,
  runCommand,
  type CommandTransaction,
} from '../command/command.ts';
import { classifyUnavailability } from '../access/unavailable.ts';
import { awaitRelayTransport } from '../events/relay-transport.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readPartition } from '../partition/partition.ts';
import type { StoredSource } from './identity-receiving-native-internal.ts';
import {
  dispatchSearchIdentityOriginalSql,
  retainSearchIdentityWriterReceiptSql,
} from './identity-search-writer-dispatch-sql.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { identityJobPartition } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import {
  lockSearchIdentityOriginalSql,
  prepareSearchIdentityOriginalSql,
  readSearchIdentityPredecessorSql,
  readSearchIdentityTargetPendingSql,
  readSearchIdentityHomePendingSql,
} from './identity-search-writer-plan-sql.ts';
import { IdentityEpochStoreError } from '../semantic/contract/identity-errors.ts';
import {
  identityEpochStore,
  readAccountDiscoveryRepairObservation,
  readSubjectErasureSourceProof,
  recordIdentityEpochNativeCommit,
  verifySubjectErasureSourceProof,
  withReadTransaction,
} from './native-bindings.ts';
import gateSql from './writer-guard-gate.sql';
import inventoryWriters from './writer-guard-inventory.sql';
import repairWriters from './public-filter-custody-repair-writers.sql';
import dispatchSql from './writer-guard-dispatch.sql';
import { bookBirthAnalysisFor, type BookBirthAnalysis } from './book-birth-analysis.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import { documentActions, validateIndexObservation, type IndexAction, type SubjectDocument } from './document.ts';
import { searchIdentityWriterChanged as changed } from './identity-epoch-participant-events.ts';
import { readIdentityIndexIncarnation, readSearchWriterPhysicalTarget } from './identity-epoch-participant-physical.ts';
import type { PreparedIdentityIndexDocument } from './identity-search-writer-document.ts';
import enroll from './identity-epoch-participant-enroll.sql';
import settle from './identity-epoch-participant-settle.sql';
import fence from './identity-epoch-participant-fence.sql';
import { OpenSearchError, type OpenSearch, type SearchRequestOptions, type SearchRequestWork } from './opensearch.ts';
import { subjectPartition, type SubjectListingSource, type SubjectSource } from './source.ts';
import { prepareSubjectRelayActions } from './subject-relay-actions.ts';
import {
  decodeRejectedSubjectRelay,
  decodeSubjectRelayReady,
  findSubjectRelayReplayCandidates,
  initialSubjectRelayRejectionProof,
  matchSubjectRelayReplay,
  proveSubjectRelayDispatch,
  retainSubjectRelayReady,
  retainSubjectRelayRetry,
  SubjectRelayProofPending,
  subjectRelayIntent,
  subjectRelayReadyState,
  subjectRelayRetryState,
  submitSubjectRelay,
} from './subject-relay-recovery.ts';
import { writeIndexActions, validateRefreshResponse, validateIndexWriteReceipt } from './write-actions.ts';
import {
  readDiscoveryWriterPhysicalTarget,
  validateDiscoveryRepairWinner,
  type DiscoveryProjection,
  type DiscoveryRepairEffect,
} from './account-discovery.ts';
import type { DiscoveryIndexAction } from './discovery.ts';
import { discoveryIndexName } from './indices.ts';
import { assertNativeGenerationActionsVisible } from './generations.ts';
import { parseDiscoveryDocumentId } from './discovery-documents.ts';
import { validateDiscoveryWriteReceipt } from './write-actions.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { decode, encode } from './public-filter-codec.ts';
import { type HistoryBarrier } from '../history/contract/index.ts';
import {
  createBookIndexSourceAdmission,
  readCreditIndexSnapshot,
  type BookIndexSourceAdmission,
} from './credit-index.ts';
import type { SearchNativePublicationCompletionReader, SearchPublicFilterCost } from './semantic-source-port.ts';
import type { GenerationPublicationPin } from './generation-publication-pin.ts';

/** Durable native evidence retained by the existing writer, never supplied by Source callers. */
export type SearchRepairWriterReceipt = Readonly<{
  locator: string;
  subject: string;
  partition: number;
  epoch: number;
  incarnation: string;
  writeAlias: string;
  consumer: string;
  action: IndexAction;
  enrollment: IdentityNativeReceipt;
  completion: IdentityNativeReceipt;
  native: unknown;
}>;
/** The mixed writer retains its actual tagged actions and both allocation identities. */
export type DiscoveryRepairWriterReceipt = Readonly<{
  writer: 'discovery';
  /** Absent on retained Subject receipts written before owner separation. */
  owner?: 'semantic' | 'accounts';
  account?: AccountDiscoveryRepairObservation;
  locator: string;
  subject: string;
  partition: number;
  epoch: number;
  incarnation: string;
  allocation: string;
  writeAlias: string;
  consumer: string;
  sourcePosition: bigint;
  effects: readonly DiscoveryRepairEffect[];
  enrollment: IdentityNativeReceipt;
  completion: IdentityNativeReceipt;
}>;
export type PublicFilterRepairWriterReceipt = SearchRepairWriterReceipt | DiscoveryRepairWriterReceipt;
export function isDiscoveryRepairWriterReceipt(
  receipt: PublicFilterRepairWriterReceipt,
): receipt is DiscoveryRepairWriterReceipt {
  return 'writer' in receipt && receipt.writer === 'discovery';
}
export const repairWriterPosition = (receipt: PublicFilterRepairWriterReceipt): bigint =>
  isDiscoveryRepairWriterReceipt(receipt) ? receipt.sourcePosition : receipt.action.version;

export type RetainedSearchRepairWriter = Awaited<ReturnType<typeof repairWriters.run>>[number];

function sameRepairWriter(original: SearchRepairWriterReceipt, receipt: SearchRepairWriterReceipt) {
  return (
    receipt.locator === original.locator &&
    receipt.subject === original.subject &&
    receipt.partition === original.partition &&
    receipt.epoch === original.epoch &&
    receipt.incarnation === original.incarnation &&
    receipt.writeAlias === original.writeAlias &&
    receipt.consumer === original.consumer &&
    (isDeepStrictEqual(receipt, original) ||
      (receipt.enrollment.position > original.completion.position &&
        receipt.action.version >= receipt.enrollment.position &&
        receipt.action.version < receipt.completion.position &&
        receipt.action.version > original.action.version))
  );
}

/** A publication may repair a strictly newer ordinary settlement, using its exact native row as a CAS. */
export type SupersededSearchRepair = Readonly<{
  receipt: SearchRepairWriterReceipt;
  writer: RetainedSearchRepairWriter;
}>;

export function inspectSearchRepairWriter(
  index: string,
  original: SearchRepairWriterReceipt,
  writer: RetainedSearchRepairWriter | null | undefined,
): { current: SearchRepairWriterReceipt } | { superseded: SupersededSearchRepair } | undefined {
  if (
    !writer ||
    writer.writer_token !== null ||
    writer.dispatch_state !== 'settled' ||
    writer.closed_job ||
    writer.owner_epoch !== original.epoch ||
    writer.incarnation !== original.incarnation ||
    writer.repair_locator !== original.locator ||
    !writer.repair_receipt ||
    !writer.repair_action ||
    !writer.writer_transaction_id ||
    !writer.visible_transaction_id ||
    writer.visible_transaction_id !== writer.settled_transaction_id
  )
    return;
  const receipt = decodeSearchRepairWriterReceipt(writer.repair_receipt);
  if (
    !sameRepairWriter(original, receipt) ||
    !isDeepStrictEqual(JSON.parse(writer.repair_action, repairReviver), receipt.action)
  )
    return;
  validateSearchRepairWriterEvidence(index, receipt);
  const enrollment = BigInt(writer.writer_position ?? -1);
  const settled = BigInt(writer.settled_position ?? -1);
  const source = BigInt(writer.source_position ?? -1);
  if (BigInt(writer.visible_position ?? -1) !== settled) return;
  if (
    writer.writer_transaction_id === receipt.enrollment.transactionId &&
    enrollment === receipt.enrollment.position &&
    writer.settled_transaction_id === receipt.completion.transactionId &&
    settled === receipt.completion.position &&
    source === receipt.action.version
  )
    return { current: receipt };
  if (
    writer.writer_transaction_id !== receipt.enrollment.transactionId &&
    writer.settled_transaction_id !== receipt.completion.transactionId &&
    enrollment > receipt.completion.position &&
    source >= enrollment &&
    settled > source
  )
    return { superseded: { receipt, writer } };
}

const repairEncode = (value: unknown) =>
  JSON.stringify(value, (_key, item) => (typeof item === 'bigint' ? { nativeBigint: String(item) } : item));
export const decodeSearchRepairWriterReceipt = (value: string): SearchRepairWriterReceipt =>
  JSON.parse(value, repairReviver);

export function decodeSearchIdentityWriterAction(value: string, source: StoredSource): IndexAction {
  const action = JSON.parse(value, repairReviver) as IndexAction;
  if (
    !action ||
    action.id !== source.documentId ||
    typeof action.version !== 'bigint' ||
    action.version < 1n ||
    action.version > BigInt(Number.MAX_SAFE_INTEGER) ||
    (action.op !== 'delete' &&
      (action.op !== 'index' ||
        action.document?.id !== action.id ||
        action.document.partition !== source.receivingHome))
  )
    throw unavailable('Retained Search writer action conflicts with its native document');
  return action;
}

/** Search-visible keyed readback; absence alone never recovers an uncertain delete. */
export async function readSearchRepairWinner(search: OpenSearch, index: string, action: IndexAction) {
  const response = await search.request(
    'POST',
    `/${index}/_search`,
    {
      size: 1,
      version: true,
      track_total_hits: false,
      query: { ids: { values: [action.id] } },
    },
    { query: { allow_partial_search_results: false } },
  );
  if (response.status !== 200) throw unavailable('Native repair winner changed or is not visible');
  requireSearchRepairWinner(index, action, response.body);
  return response.body;
}

function requireSearchRepairWinner(index: string, action: IndexAction, value: unknown) {
  assertCompleteSearch(value);
  const body = value as {
    hits?: { hits?: { _id: string; _index: string; _version: number; _source: unknown }[] };
  };
  const hits = body.hits?.hits;
  if (
    !Array.isArray(hits) ||
    (action.op === 'delete'
      ? hits.length !== 0
      : hits.length !== 1 ||
        hits[0]!._id !== action.id ||
        hits[0]!._index !== index ||
        !Number.isSafeInteger(hits[0]!._version) ||
        BigInt(hits[0]!._version) !== action.version ||
        !isDeepStrictEqual(hits[0]!._source, action.document))
  )
    throw unavailable('Native repair winner changed or is not visible');
}

/** Validate only a native record loaded by custody; this is not a settlement producer. */
export function validateSearchRepairWriterEvidence(
  index: string,
  receipt: SearchRepairWriterReceipt,
  { allowReadbackRecovery = true }: { allowReadbackRecovery?: boolean } = {},
): void {
  const fail = () => {
    throw unavailable('Native repair receipt or final writer fence changed');
  };
  if (
    subjectPartition(receipt.subject) !== receipt.partition ||
    receipt.action.id !== receipt.subject ||
    receipt.enrollment.partition !== receipt.partition ||
    receipt.completion.partition !== receipt.partition ||
    receipt.enrollment.epoch !== receipt.epoch ||
    receipt.completion.epoch !== receipt.epoch ||
    receipt.completion.position <= receipt.enrollment.position
  )
    fail();
  const nativeEvidence = receipt.native as {
    evidence?: {
      kind?: string;
      bulk?: unknown;
      current?: {
        _version?: number;
        _source?: unknown;
        _id?: string;
        _index?: string;
        found?: boolean;
      };
      refresh?: unknown;
    };
    winner?: unknown;
  };
  const evidence = nativeEvidence?.evidence;
  if (evidence?.kind === 'bulk') validateIndexWriteReceipt(evidence.bulk, index, [receipt.action]);
  else if (allowReadbackRecovery && evidence?.kind === 'recovered' && receipt.action.op === 'index') {
    validateRefreshResponse(200, evidence.refresh);
    if (
      evidence.current?._id !== receipt.subject ||
      evidence.current?._index !== index ||
      evidence.current?.found !== true ||
      !Number.isSafeInteger(evidence.current?._version) ||
      BigInt(evidence.current!._version!) !== receipt.action.version ||
      !isDeepStrictEqual(evidence.current?._source, receipt.action.document)
    )
      fail();
  } else fail();
}

/** Recheck retained evidence and lock the actual existing writer through the reader boundary. */
export async function verifySearchRepairWriterReceipt(
  db: Pick<Pool, 'query'>,
  search: OpenSearch,
  index: string,
  receipt: SearchRepairWriterReceipt,
): Promise<void> {
  validateSearchRepairWriterEvidence(index, receipt);
  const fail = () => {
    throw unavailable('Native repair receipt or final writer fence changed');
  };
  await verifyRetainedRepairWriter(db, index, receipt);
  const physical = await readSearchWriterPhysicalTarget(search, index);
  if (physical.incarnation !== receipt.incarnation || physical.writeAlias !== receipt.writeAlias) fail();
  await readSearchRepairWinner(search, index, receipt.action);
}

function repairReviver(_key: string, item: unknown) {
  if (
    item &&
    typeof item === 'object' &&
    Object.keys(item).length === 1 &&
    'nativeBigint' in item &&
    typeof item.nativeBigint === 'string'
  )
    return BigInt(item.nativeBigint);
  return item;
}
type RepairGate = Readonly<{
  consumer: string;
  incarnation: string;
  owner_epoch: number;
  write_alias: string;
  closed_token: string | null;
}>;
type RepairOwner = Readonly<{ write_state: string; epoch: number; position: bigint | string }>;
type RepairWriter = Omit<RetainedSearchRepairWriter, 'original_id'>;

function changedRepairFence(): never {
  throw unavailable('Native repair receipt or final writer fence changed');
}

function checkRepairGate(receipt: PublicFilterRepairWriterReceipt, gate: RepairGate | undefined) {
  if (
    !gate ||
    gate.consumer !== receipt.consumer ||
    gate.incarnation !== receipt.incarnation ||
    gate.owner_epoch !== receipt.epoch ||
    gate.write_alias !== receipt.writeAlias ||
    gate.closed_token
  )
    changedRepairFence();
}

function checkRepairWriter(receipt: PublicFilterRepairWriterReceipt, writer: RepairWriter | undefined) {
  if (
    !writer ||
    writer.writer_token !== null ||
    writer.dispatch_state !== 'settled' ||
    writer.closed_job ||
    writer.owner_epoch !== receipt.epoch ||
    writer.incarnation !== receipt.incarnation ||
    writer.repair_locator !== receipt.locator ||
    !writer.repair_receipt ||
    !isDeepStrictEqual(JSON.parse(writer.repair_receipt, repairReviver), receipt) ||
    (isDiscoveryRepairWriterReceipt(receipt) &&
      receipt.owner === 'accounts' &&
      (!writer.repair_account ||
        !isDeepStrictEqual(JSON.parse(writer.repair_account, repairReviver), receipt.account))) ||
    (isDiscoveryRepairWriterReceipt(receipt) &&
      (!writer.repair_action ||
        !isDeepStrictEqual(
          JSON.parse(writer.repair_action, repairReviver),
          receipt.effects.map(({ action }) => action),
        ))) ||
    BigInt(writer.source_position ?? -1) !== repairWriterPosition(receipt) ||
    writer.writer_transaction_id !== receipt.enrollment.transactionId ||
    BigInt(writer.writer_position ?? -1) !== receipt.enrollment.position ||
    writer.visible_transaction_id !== receipt.completion.transactionId ||
    writer.settled_transaction_id !== receipt.completion.transactionId ||
    BigInt(writer.settled_position ?? -1) !== receipt.completion.position ||
    BigInt(writer.visible_position ?? -1) !== receipt.completion.position
  )
    changedRepairFence();
}

function checkRepairOwner(receipt: PublicFilterRepairWriterReceipt, owner: RepairOwner | undefined) {
  if (
    !owner ||
    owner.write_state !== 'active' ||
    owner.epoch !== receipt.epoch ||
    BigInt(owner.position) < receipt.completion.position
  )
    changedRepairFence();
}

function retainedFacetWrite(index: string, receipt: SearchRepairWriterReceipt) {
  // Ordinary repair reads Source before the enrollment command. Only an
  // indexed document can prove equality across two independent executions.
  if (
    receipt.action.op !== 'index' ||
    typeof receipt.enrollment.position !== 'bigint' ||
    typeof receipt.completion.position !== 'bigint' ||
    typeof receipt.enrollment.transactionId !== 'string' ||
    !receipt.enrollment.transactionId ||
    typeof receipt.completion.transactionId !== 'string' ||
    !receipt.completion.transactionId ||
    typeof receipt.action.version !== 'bigint' ||
    receipt.action.version < 1n ||
    receipt.action.version >= receipt.enrollment.position ||
    receipt.action.document.id !== receipt.subject ||
    receipt.action.document.partition !== receipt.partition
  )
    changedRepairFence();
  validatePublicFilterRepairWriterEvidence(index, receipt);
  requireSearchRepairWinner(index, receipt.action, (receipt.native as { winner: unknown }).winner);
  const { observation, execution, page, item } = decode<{
    observation: string;
    execution: string;
    page: number;
    item: number;
  }>(receipt.locator);
  if (
    typeof observation !== 'string' ||
    !observation ||
    typeof execution !== 'string' ||
    !execution ||
    !Number.isSafeInteger(page) ||
    page < 0 ||
    !Number.isSafeInteger(item) ||
    item < 0 ||
    encode({ observation, execution, page, item }) !== receipt.locator
  )
    changedRepairFence();
  return { observation, execution };
}

/** The statement consumer keeps its own verified repair and original cut.
 * A different settled repair can supply only the current physical winner. */
export function retainedFacetRepairWriterWinner(
  index: string,
  original: SearchRepairWriterReceipt,
  gate: RepairGate | undefined,
  writer: RetainedSearchRepairWriter,
  owner: RepairOwner | undefined,
): SearchRepairWriterReceipt {
  checkRepairGate(original, gate);
  checkRepairOwner(original, owner);
  if (
    !writer.repair_receipt ||
    !writer.repair_action ||
    writer.original_id !== original.subject ||
    writer.repair_account !== null
  )
    changedRepairFence();
  const next = decodeSearchRepairWriterReceipt(writer.repair_receipt);
  if (
    isDiscoveryRepairWriterReceipt(next) ||
    next.subject !== original.subject ||
    next.partition !== original.partition ||
    next.epoch !== original.epoch ||
    next.consumer !== original.consumer ||
    next.incarnation !== original.incarnation ||
    next.writeAlias !== original.writeAlias ||
    next.enrollment.position <= original.completion.position ||
    next.action.version < original.completion.position ||
    next.action.version <= original.action.version ||
    new Set([
      original.enrollment.transactionId,
      original.completion.transactionId,
      next.enrollment.transactionId,
      next.completion.transactionId,
    ]).size !== 4 ||
    !isDeepStrictEqual(JSON.parse(writer.repair_action, repairReviver), next.action) ||
    !isDeepStrictEqual({ ...next.action, version: original.action.version }, original.action)
  )
    changedRepairFence();
  checkRepairGate(next, gate);
  checkRepairWriter(next, writer);
  checkRepairOwner(next, owner);
  const before = retainedFacetWrite(index, original);
  const after = retainedFacetWrite(index, next);
  if (after.observation === before.observation || after.execution === before.execution) changedRepairFence();
  return next;
}

/** A later repair may carry the same public facts at a newer version. Verify both native writes
 * and the complete action bodies before using the current writer for the original execution. */
export function retainedRepairWriterWinner(
  index: string,
  original: PublicFilterRepairWriterReceipt,
  gate: RepairGate | undefined,
  writer: RepairWriter | undefined,
  owner: RepairOwner | undefined,
): PublicFilterRepairWriterReceipt {
  checkRepairGate(original, gate);
  checkRepairOwner(original, owner);
  if (
    !isDiscoveryRepairWriterReceipt(original) ||
    !writer?.repair_receipt ||
    writer.writer_transaction_id === original.enrollment.transactionId
  ) {
    checkRepairWriter(original, writer);
    return original;
  }
  const next: PublicFilterRepairWriterReceipt = JSON.parse(writer.repair_receipt, repairReviver);
  if (!isDiscoveryRepairWriterReceipt(next)) changedRepairFence();
  const sameAccount =
    original.owner !== 'accounts' ||
    (original.account !== undefined &&
      next.account !== undefined &&
      next.account.position >= original.account.position &&
      isDeepStrictEqual({ ...next.account, position: original.account.position }, original.account));
  if (
    (next.owner ?? 'semantic') !== (original.owner ?? 'semantic') ||
    !sameAccount ||
    next.subject !== original.subject ||
    next.partition !== original.partition ||
    next.epoch !== original.epoch ||
    next.consumer !== original.consumer ||
    next.incarnation !== original.incarnation ||
    next.allocation !== original.allocation ||
    next.writeAlias !== original.writeAlias ||
    next.enrollment.position <= original.completion.position ||
    next.sourcePosition < original.sourcePosition ||
    next.effects.length !== original.effects.length
  )
    changedRepairFence();
  validatePublicFilterRepairWriterEvidence(index, original);
  validatePublicFilterRepairWriterEvidence(index, next);
  for (const [i, { key, action }] of original.effects.entries()) {
    const current = next.effects[i]!;
    const later = current.action;
    if (
      !isDeepStrictEqual(key, current.key) ||
      later.id !== action.id ||
      later.op !== action.op ||
      later.version <= action.version ||
      (action.op === 'index' &&
        (later.op !== 'index' ||
          later.document.source_position !== String(later.version) ||
          action.document.source_position !== String(action.version) ||
          !isDeepStrictEqual({ ...later.document, source_position: action.document.source_position }, action.document)))
    )
      changedRepairFence();
  }
  checkRepairGate(next, gate);
  checkRepairWriter(next, writer);
  checkRepairOwner(next, owner);
  return next;
}

async function verifyRetainedRepairWriter(
  db: Pick<Pool, 'query'>,
  index: string,
  receipt: PublicFilterRepairWriterReceipt,
) {
  // Each query is anchored to one native home; never join observation and subject partitions.
  const gate = (
    await db.query<RepairGate>(
      `SELECT consumer,incarnation,owner_epoch,write_alias,closed_token
    FROM search.identity_writer_gate WHERE partition_no=$1 AND physical_target=$2 FOR SHARE`,
      [receipt.partition, index],
    )
  ).rows[0];
  checkRepairGate(receipt, gate);
  const writer = (
    await db.query<RepairWriter>(
      `SELECT writer_token,dispatch_state,closed_job,repair_locator,repair_receipt,repair_action,repair_account,
    owner_epoch,incarnation,source_position,visible_position,visible_transaction_id,
    settled_position,settled_transaction_id,writer_transaction_id,writer_position
    FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3 FOR SHARE`,
      [receipt.partition, index, receipt.subject],
    )
  ).rows[0];
  checkRepairWriter(receipt, writer);
  const owner = (
    await db.query<RepairOwner>(
      `SELECT epoch,write_state,position FROM core.partition
    WHERE partition_no=$1 FOR SHARE`,
      [receipt.partition],
    )
  ).rows[0];
  checkRepairOwner(receipt, owner);
}

/** Dispatch by original physical family; no mixed receipt is accepted by the Subject verifier. */
export function validatePublicFilterRepairWriterEvidence(index: string, receipt: PublicFilterRepairWriterReceipt) {
  if (!isDiscoveryRepairWriterReceipt(receipt)) {
    if (!/subjects-g[1-9][0-9]*$/.test(index)) throw unavailable('Subject receipt cannot settle a mixed target');
    return validateSearchRepairWriterEvidence(index, receipt);
  }
  if (
    !/discovery-g[1-9][0-9]*$/.test(index) ||
    subjectPartition(receipt.subject) !== receipt.partition ||
    receipt.enrollment.partition !== receipt.partition ||
    receipt.completion.partition !== receipt.partition ||
    receipt.enrollment.epoch !== receipt.epoch ||
    receipt.completion.epoch !== receipt.epoch ||
    receipt.completion.position <= receipt.enrollment.position ||
    !receipt.allocation ||
    receipt.writeAlias !== `${index}-write` ||
    receipt.effects.length < 1 ||
    receipt.effects.length > 100
  )
    throw unavailable('Mixed repair receipt changed');
  if (
    receipt.owner === 'accounts'
      ? !receipt.account ||
        receipt.account.id !== receipt.subject ||
        receipt.account.head.partition !== receipt.partition ||
        receipt.account.head.epoch !== receipt.epoch ||
        receipt.account.position > receipt.sourcePosition
      : receipt.account !== undefined
  )
    throw unavailable('Mixed repair native Account binding changed');
  if (receipt.account) {
    const { binding, account, claimHead } = receipt.account;
    if (
      (account === null) !== (binding === null) ||
      (account !== null &&
        (account.id !== receipt.subject ||
          account.revision !== binding!.revision ||
          account.handle !== binding!.handle)) ||
      (binding?.claim
        ? !claimHead ||
          claimHead.partition !== partitionOf(binding.claim.route) ||
          claimHead.epoch < 1 ||
          claimHead.revision < 1n ||
          claimHead.claimRevision < 1n ||
          binding.consumedClaimRevision < binding.claim.revision
        : claimHead !== null)
    )
      throw unavailable('Mixed repair native claim binding changed');
  }
  const seen = new Set<string>();
  let floor: bigint | undefined;
  for (const { key, action, evidence, winner } of receipt.effects) {
    if (
      key.id !== receipt.subject ||
      subjectPartition(key.id) !== receipt.partition ||
      key.route !== routeOf(key.id) ||
      (receipt.owner !== undefined && key.owner !== receipt.owner) ||
      (key.owner === 'accounts' ? key.kind !== 'account' : key.owner !== 'semantic' || key.kind === 'account') ||
      action.id !== `discovery-v1:${encodeURIComponent(key.kind)}:${key.id}` ||
      seen.has(action.id) ||
      action.version < receipt.enrollment.position ||
      action.version >= receipt.completion.position ||
      action.version > 9223372036854775807n
    )
      throw unavailable('Mixed repair keyed Source action changed');
    seen.add(action.id);
    floor = floor === undefined || action.version < floor ? action.version : floor;
    if (evidence.kind === 'bulk') validateDiscoveryWriteReceipt(evidence.bulk, index, [action]);
    else if (evidence.kind === 'recovered' && action.op === 'index') validateRefreshResponse(200, evidence.refresh);
    else throw unavailable('Mixed repair has no native dispatch receipt');
    validateDiscoveryRepairWinner(index, action, winner);
  }
  if (floor !== receipt.sourcePosition) throw unavailable('Mixed repair Source version changed');
}
export async function readPublicFilterRepairPhysicalTarget(db: Pick<Pool, 'query'>, search: OpenSearch, index: string) {
  return /discovery-g[1-9][0-9]*$/.test(index)
    ? readDiscoveryWriterPhysicalTarget(db, search, index)
    : readSearchWriterPhysicalTarget(search, index);
}
export async function verifyPublicFilterRepairWriterReceipt(
  db: Pick<Pool, 'query'>,
  search: OpenSearch,
  index: string,
  receipt: PublicFilterRepairWriterReceipt,
) {
  if (isDiscoveryRepairWriterReceipt(receipt)) return verifyDiscoveryRepairWriterReceipts(db, search, index, [receipt]);
  validatePublicFilterRepairWriterEvidence(index, receipt);
  return verifySearchRepairWriterReceipt(db, search, index, receipt);
}

export async function verifyDiscoveryRepairWriterReceipts(
  db: Pick<Pool, 'query'>,
  search: OpenSearch,
  index: string,
  receipts: readonly DiscoveryRepairWriterReceipt[],
) {
  if (!receipts.length) return;
  const target = await readDiscoveryWriterPhysicalTarget(db, search, index);
  for (const receipt of receipts) {
    validatePublicFilterRepairWriterEvidence(index, receipt);
    await verifyRetainedRepairWriter(db, index, receipt);
  }
  await verifyDiscoveryRepairWinners(db, search, index, target, receipts);
}

/** Read the exact physical winners after native receipt and writer checks. */
export async function verifyDiscoveryRepairWinners(
  db: Pick<Pool, 'query'>,
  search: OpenSearch,
  index: string,
  target: Awaited<ReturnType<typeof readDiscoveryWriterPhysicalTarget>>,
  receipts: readonly DiscoveryRepairWriterReceipt[],
) {
  const physical = /^(.*)discovery-g([1-9][0-9]*)$/.exec(index)!;
  const actions = new Map<string, DiscoveryIndexAction>();
  for (const receipt of receipts) {
    if (
      target.incarnation !== receipt.incarnation ||
      target.allocation !== receipt.allocation ||
      target.writeAlias !== receipt.writeAlias
    )
      throw unavailable('Mixed repair allocation changed');
    for (const { key, action } of receipt.effects) {
      let expected = action;
      if (receipt.owner === 'accounts' && action.op === 'index' && action.document.owner === 'accounts') {
        // The ordinary Discovery relay can republish the same Account facts at
        // a later Core position. Check its settled copy in the original home
        // and require the entire public body to match at that exact version.
        const copy = (
          await db.query<{ position: string; settled: boolean; deleted: boolean }>(
            `SELECT c.position::text,c.settled,c.deleted FROM search.discovery_copy c
             JOIN core.partition p ON p.partition_no=$8 AND p.epoch=$9 AND p.write_state='active'
             WHERE (c.route,c.source_id,c.prefix,c.generation,c.kind)=($1,$2,$3,$4,$5)
               AND c.position>$6::bigint AND c.position<=p.position AND c.revision=$7::bigint
             FOR SHARE OF c`,
            [
              key.route,
              key.id,
              physical[1],
              physical[2],
              key.kind,
              String(action.version),
              action.document.revision,
              receipt.partition,
              receipt.epoch,
            ],
          )
        ).rows[0];
        if (copy) {
          if (!copy.settled || copy.deleted) throw unavailable('Newer Account discovery copy is unsettled');
          expected = {
            ...action,
            version: BigInt(copy.position),
            document: { ...action.document, source_position: copy.position },
          };
        }
      }
      const other = actions.get(expected.id);
      if (other && !isDeepStrictEqual(other, expected)) throw unavailable('Mixed repair winners disagree');
      actions.set(expected.id, expected);
    }
  }
  const ordered = [...actions.values()];
  for (let offset = 0; offset < ordered.length; offset += 100)
    await assertNativeGenerationActionsVisible(search, index, ordered.slice(offset, offset + 100));
}

/** Uses the existing native writer enrollment, dispatch and settlement rows, with the actual
 * mixed projection as the only body/version producer. An interrupted attempt replays its retained actions;
 * no copy flag, current ACK or engine conflict is a repair receipt.
 */
export function createDiscoveryRepairWriter(options: {
  pool: Pool;
  search: OpenSearch;
  consumer: string;
  projection: DiscoveryProjection;
}) {
  const { pool, search, projection, consumer } = options;
  const index = discoveryIndexName(projection.target.prefix, projection.target.generation);
  async function gate(
    tx: CommandTransaction,
    receipt: IdentityNativeReceipt,
    physical: { incarnation: string; writeAlias: string },
  ) {
    await lockWriterPublicationAdmission(tx, index);
    const publication = await tx.query(readPublicationFence, [index]);
    if (publication.rowCount) throw unavailable('Mixed generation is fenced for native publication');
    const parameters = [receipt.partition, index, consumer, physical.incarnation, receipt.epoch, physical.writeAlias];
    const existing = await tx.query(gateSql.sql, parameters);
    const row =
      existing.rows[0] ??
      (
        await tx.query(
          `INSERT INTO search.identity_writer_gate(partition_no,physical_target,consumer,incarnation,owner_epoch,write_alias)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING closed_token`,
          parameters,
        )
      ).rows[0];
    if (!row || row.closed_token) throw unavailable('Mixed repair writer requires native generation/home handoff');
  }
  async function repair(
    subject: string,
    source: { owner: 'semantic'; position: bigint } | { owner: 'accounts' },
    locator: string,
    context: PublicFilterConsumerContext,
  ): Promise<DiscoveryRepairWriterReceipt> {
    if (!locator || locator.length > 8192 || (source.owner === 'semantic' && source.position < 0n))
      throw new TypeError('Invalid mixed repair locator');
    const { owner } = source;
    // Account preparation retains its native observation with the action. Writer commands
    // advance the home position, so a fresh read on replay can only check the original facts.
    function obligation(account?: AccountDiscoveryRepairObservation) {
      if (source.owner === 'semantic') return source.position;
      if (!account) throw unavailable('Mixed repair original Account input is unavailable');
      return account.position;
    }
    async function checkAccount(original: AccountDiscoveryRepairObservation, detail: string) {
      const current = await readAccountDiscoveryRepairObservation(pool, subject, context);
      if (
        current.position < original.position ||
        !isDeepStrictEqual({ ...current, position: original.position }, original)
      )
        throw unavailable(detail);
    }
    const partition = subjectPartition(subject);
    const commandOptions = { maintenance: true as const, partition, deadline: context.deadline };
    const physical = await readDiscoveryWriterPhysicalTarget(pool, search, index);
    if (physical.incarnation !== projection.target.uuid || physical.allocation !== projection.target.incarnation)
      throw unavailable('Mixed projection allocation changed');
    type Row = {
      repair_locator: string | null;
      repair_receipt: string | null;
      repair_action: string | null;
      repair_account: string | null;
      writer_token: string | null;
      writer_transaction_id: string;
      writer_position: string;
      owner_epoch: number;
      incarnation: string;
      dispatch_state: string;
      closed_job: string | null;
    };
    const read = async () =>
      (
        await pool.query<Row>(
          `SELECT repair_locator,repair_receipt,repair_action,repair_account,writer_token,writer_transaction_id,writer_position,owner_epoch,
         incarnation,dispatch_state,closed_job FROM search.identity_writer
         WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
          [partition, index, subject],
        )
      ).rows[0];
    let row = await read();
    if (row?.repair_locator !== locator) {
      const token = crypto.randomUUID();
      await runCommand(pool, commandOptions, async (tx, context) => {
        const enrollment = await native(tx, context.transactionId);
        await gate(tx, enrollment, physical);
        const enrolled = await tx.query(enroll.sql, [
          partition,
          index,
          physical.incarnation,
          enrollment.epoch,
          token,
          enrollment.transactionId,
          enrollment.position.toString(),
          [subject],
          false,
        ]);
        if (enrolled.rowCount !== 1) throw unavailable('Mixed repair writer is pending or structurally fenced');
        await tx.query(
          `UPDATE search.identity_writer SET repair_locator=$4,repair_action=NULL,repair_account=NULL,repair_receipt=NULL
            WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
          [partition, index, subject, locator],
        );
        await tx.query(
          `UPDATE search.identity_writer_gate SET enrollment_generation=enrollment_generation+1
            WHERE partition_no=$1 AND physical_target=$2`,
          [partition, index],
        );
        return { value: null, events: changed() };
      });
      row = await read();
    }
    if (!row || row.repair_locator !== locator || row.closed_job || row.incarnation !== physical.incarnation)
      throw unavailable('Mixed retained repair changed');
    if (row.dispatch_state === 'settled' && !row.writer_token && row.repair_receipt) {
      const receipt: PublicFilterRepairWriterReceipt = JSON.parse(row.repair_receipt, repairReviver);
      if (!isDiscoveryRepairWriterReceipt(receipt) || (receipt.owner ?? 'semantic') !== owner)
        throw unavailable('Mixed repair retained a different native owner');
      if (receipt.sourcePosition < obligation(receipt.account))
        throw unavailable('Mixed repair did not cover its own-home Source version');
      if (receipt.account) await checkAccount(receipt.account, 'Retained Account repair input changed');
      return receipt;
    }
    if (!row.repair_action && row.dispatch_state === 'enrolled' && row.writer_token) {
      const token = row.writer_token;
      const epoch = row.owner_epoch;
      const account =
        owner === 'accounts' ? await readAccountDiscoveryRepairObservation(pool, subject, context) : undefined;
      const actions = await projection.prepareRepair(subject, obligation(account), owner);
      if (account) await checkAccount(account, 'Account repair changed during preparation');
      const body = repairEncode(actions);
      if (Buffer.byteLength(body) > 1048576) throw unavailable('Mixed repair actions exceed native custody');
      await runCommand(pool, commandOptions, async (tx, command) => {
        const receipt = await native(tx, command.transactionId);
        if (receipt.epoch !== epoch) throw unavailable('Mixed repair home moved during preparation');
        await gate(tx, receipt, physical);
        const saved = await tx.query(
          `UPDATE search.identity_writer SET repair_action=$5,repair_account=$7
            WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3 AND writer_token=$4
            AND dispatch_state='enrolled' AND repair_locator=$6 AND repair_action IS NULL RETURNING original_id`,
          [partition, index, subject, token, body, locator, account ? repairEncode(account) : null],
        );
        // A concurrent prepare of this same retained locator may already have won. Use ONLY that
        // immutable native action array, never the losing callback's current Source result.
        return saved.rowCount === 1 ? { value: null, events: changed() } : noEffect(null);
      });
      row = await read();
    }
    if (!row || row.repair_locator !== locator || row.closed_job || row.incarnation !== physical.incarnation)
      throw unavailable('Mixed retained actions changed before dispatch');
    if (!row.repair_action || !row.writer_token || !['enrolled', 'dispatched'].includes(row.dispatch_state))
      throw unavailable('Mixed repair dispatch custody is unavailable');
    const token = row.writer_token;
    const dispatchState = row.dispatch_state;
    const enrollment: IdentityNativeReceipt = {
      partition,
      epoch: row.owner_epoch,
      transactionId: row.writer_transaction_id,
      position: BigInt(row.writer_position),
    };
    await runCommand(pool, commandOptions, async (tx, context) => {
      const dispatch = await native(tx, context.transactionId);
      if (dispatch.epoch !== enrollment.epoch) throw unavailable('Mixed repair home moved');
      await gate(tx, dispatch, physical);
      if (dispatchState === 'enrolled') {
        const dispatched = await tx.query(dispatchSql.sql, [
          partition,
          index,
          physical.incarnation,
          dispatch.epoch,
          token,
          [subject],
        ]);
        if (dispatched.rowCount !== 1) throw unavailable('Mixed repair dispatch was revoked');
      } else {
        // Serialize replay admission against native cancellation and retain the same enrollment.
        const retained = await tx.query(
          `SELECT 1 FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2
            AND original_id=$3 AND writer_token=$4 AND dispatch_state='dispatched' FOR UPDATE`,
          [partition, index, subject, token],
        );
        if (retained.rowCount !== 1) throw unavailable('Mixed repair replay was revoked');
      }
      return { value: null, events: changed() };
    });
    const actions: DiscoveryIndexAction[] = JSON.parse(row.repair_action, repairReviver);
    if (actions.some((action) => parseDiscoveryDocumentId(projection.registry, action.id).owner !== owner))
      throw unavailable('Mixed repair actions belong to a different native owner');
    const account: AccountDiscoveryRepairObservation | undefined = row.repair_account
      ? JSON.parse(row.repair_account, repairReviver)
      : undefined;
    if ((owner === 'accounts') !== (account !== undefined))
      throw unavailable('Mixed repair original Account input is unavailable');
    if (account) await checkAccount(account, 'Account repair changed before dispatch');
    if (!actions.length) throw unavailable('Mixed repair produced no native action');
    const sourcePosition = actions.reduce(
      (floor, action) => (action.version < floor ? action.version : floor),
      actions[0]!.version,
    );
    // Account replay reopens the retained native input. Its own dispatch advances the home
    // position, so a later invocation's live position cannot be the original action's floor.
    if (sourcePosition < obligation(account))
      throw unavailable('Mixed repair did not cover its own-home Source version');
    const effects = await projection.applyRepair(actions);
    if (!isDeepStrictEqual(await readDiscoveryWriterPhysicalTarget(pool, search, index), physical))
      throw unavailable('Mixed repair allocation changed after dispatch');
    if (account) await checkAccount(account, 'Account repair changed during dispatch');
    const completed = await runCommand(pool, commandOptions, async (tx, context) => {
      const completion = await native(tx, context.transactionId);
      if (completion.epoch !== enrollment.epoch) throw unavailable('Mixed repair home moved before settlement');
      await gate(tx, completion, physical);
      const receipt: DiscoveryRepairWriterReceipt = {
        writer: 'discovery',
        owner,
        ...(account ? { account } : {}),
        locator,
        subject,
        partition,
        epoch: enrollment.epoch,
        ...physical,
        consumer,
        sourcePosition,
        effects,
        enrollment,
        completion,
      };
      validatePublicFilterRepairWriterEvidence(index, receipt);
      const settled = await tx.query(settle.sql, [
        partition,
        index,
        physical.incarnation,
        enrollment.epoch,
        token,
        enrollment.transactionId,
        enrollment.position.toString(),
        [subject],
        completion.transactionId,
        completion.position.toString(),
        sourcePosition.toString(),
      ]);
      if (settled.rowCount !== 1) throw unavailable('Mixed repair changed at final native fence');
      await tx.query(
        `UPDATE search.identity_writer SET repair_receipt=$4
          WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3 AND repair_locator=$5`,
        [partition, index, subject, repairEncode(receipt), locator],
      );
      return { value: receipt, events: changed() };
    });
    return completed.value;
  }
  return {
    repair(subject: string, obligation: bigint, locator: string, context: PublicFilterConsumerContext) {
      return repair(subject, { owner: 'semantic', position: obligation }, locator, context);
    },
    repairAccount(account: string, locator: string, context: PublicFilterConsumerContext) {
      return repair(account, { owner: 'accounts' }, locator, context);
    },
  };
}

export { SEARCH_IDENTITY_WRITER_CHUNK } from './writer-limits.ts';
const unavailable = (detail: string) => new IdentityEpochStoreError('identity_epoch_unavailable', detail);

function keys(partition: number, ids: readonly string[]): string[] {
  if (ids.length < 1 || ids.length > SEARCH_IDENTITY_WRITER_CHUNK)
    throw new TypeError('Identity writer requires one through 100 raw keys');
  if (ids.some((id) => subjectPartition(id) !== partition) || new Set(ids).size !== ids.length)
    throw new TypeError('Identity writer requires unique keys in its native home');
  return [...ids].sort();
}

async function native(tx: CommandTransaction, transactionId: string): Promise<IdentityNativeReceipt> {
  const command = currentCommand(tx);
  if (command.basis !== null) throw new TypeError('Identity writer is trusted native projection work');
  const owner = await readPartition(tx, command.partition);
  if (!owner || owner.writeState !== 'active') throw unavailable('Search writer home is unavailable');
  // runCommand's final fence commits this exact next component or retries the entire transaction.
  return { partition: command.partition, epoch: owner.epoch, position: owner.position + 1n, transactionId };
}

/** A locator only. All adoption reads retained native rows under the current home owner. */
export type SearchWriterBarrierLocator = Readonly<{ partition: number; token: string }>;
export type SearchWriterBarrier = Readonly<{
  locator: SearchWriterBarrierLocator;
  consumer: string;
  physicalTarget: string;
  writeAlias: string;
  incarnation: string;
  physicalGeneration: number;
  enrollmentGeneration: bigint;
  fenceGeneration: bigint;
  native: IdentityNativeReceipt;
  ordinary: 'draining' | 'drained';
  /** The delivered receiving binding only accepts Library. No Search first-apply proof exists yet. */
  firstApply: 'unavailable';
  prepared: 'unavailable';
}>;
export type SearchRetainedCopy = Readonly<{
  original: string;
  sourcePosition: bigint | null;
  visible: IdentityNativeReceipt | ProjectionSettlement | null;
  enrollment: WriterEnrollment | null;
  state: 'enrolled' | 'dispatched' | 'settled' | 'cancelled';
}>;
export type SearchWriterGuard = Readonly<{
  write(partition: number, ids: readonly string[], obligation: bigint): Promise<void>;
  writeBornSubject?(
    partition: number,
    id: string,
    obligation: bigint,
    observation?: SubjectBirthObservation,
  ): Promise<void>;
}>;
export type SearchIdentityWriterAdmission = Readonly<{
  incarnation: string;
  writeAlias: string;
  enrollmentGeneration: bigint;
  fenceGeneration: bigint;
  close: string | null;
}>;

export type SearchWriterNativeCustody = SearchWriterGuard &
  Readonly<{
    /** Retained native repair, using the ordinary Source, serializer and writer enrollment. */
    repair(
      subject: string,
      obligation: bigint,
      locator: string,
      context: PublicFilterConsumerContext,
    ): Promise<SearchRepairWriterReceipt>;
    /** Re-enter ordinary dispatch with the exact superseding native row still present. */
    renewPublicationRepair(input: SupersededSearchRepair, context: PublicFilterConsumerContext): Promise<void>;
    fenceOriginal(job: IdentityJobRef, original: string): Promise<SearchIdentityWriterFence>;
    observeIdentityPreparation(
      tx: CommandTransaction,
      job: IdentityJobRef,
      original: string,
      allocation: Readonly<{ incarnation: string; writeAlias: string }>,
    ): Promise<Readonly<{ enrollmentGeneration: string; fenceGeneration: string; close: string | null }>>;
    prepareIdentityAction(
      tx: CommandTransaction,
      job: IdentityJobRef,
      original: string,
      planId: string,
      admission: SearchIdentityWriterAdmission,
      canonical?: Pick<PreparedIdentityIndexDocument, 'document' | 'compare'>,
    ): Promise<
      Readonly<{
        close: IdentityNativeReceipt;
        physicalGeneration: number;
        enrollmentGeneration: bigint;
        fenceGeneration: bigint;
        actionDigest: string;
        previousPlan: string | null;
        firstAbsence: boolean;
        previousVisible: SearchRetainedCopy['visible'];
      }>
    >;
    dispatchIdentityAction(
      tx: CommandTransaction,
      job: IdentityJobRef,
      source: StoredSource,
      token: string,
    ): Promise<IdentityNativeReceipt>;
    settleIdentityAction(
      tx: CommandTransaction,
      job: IdentityJobRef,
      source: StoredSource,
      token: string,
      dispatch: IdentityNativeReceipt,
      action: IndexAction,
      bulk: unknown,
    ): Promise<number>;
    /** Closes first absence under the same native gate as enrollment; does not assert population. */
    closeGeneration(partition: number): Promise<SearchWriterBarrier>;
    /** Publication consumes retained state, never fields from a diagnostic read or caller certificate. */
    adoptGenerationPublicationBarrier(locator: SearchWriterBarrierLocator): Promise<SearchWriterBarrier>;
    readRetainedCopies(
      locator: SearchWriterBarrierLocator,
      after: string | null,
    ): Promise<
      Readonly<{
        copies: readonly SearchRetainedCopy[];
        next: string | null;
      }>
    >;
    /** Reads the copy for exactly one original in the retained generation barrier. */
    readRetainedCopy(
      locator: SearchWriterBarrierLocator,
      original: string,
      deadline: number,
    ): Promise<SearchRetainedCopy | null>;
    /** Revokes at most 100 undispatched enrollments. Dispatched uncertainty remains a drain barrier. */
    recoverInterrupted(
      locator: SearchWriterBarrierLocator,
      after: string | null,
    ): Promise<
      Readonly<{
        examined: number;
        revoked: number;
        uncertain: number;
        next: string | null;
      }>
    >;
  }>;

export type SearchWriterPublicationFence = Readonly<{ consumer: PublicFilterConsumer; job: string; fence: string }>;
export type SearchWriterPublicationGuard = SearchWriterGuard &
  Readonly<{
    recoverInventory?(
      partition: number,
      ids: readonly string[],
      epoch: number,
      position: bigint,
      context: PublicFilterConsumerContext,
    ): Promise<number>;
    recoverRelayDispatch?(
      partition: number,
      ids: readonly string[],
      context: PublicFilterConsumerContext,
    ): Promise<boolean>;
    fencePublication(
      request: Readonly<{ consumer: PublicFilterConsumer; job: string }>,
      context: PublicFilterConsumerContext,
    ): Promise<
      | { status: 'fenced'; fence: SearchWriterPublicationFence; cost: SearchPublicFilterCost }
      | PublicFilterConsumerUnavailable
    >;
    drainPublication(
      fence: SearchWriterPublicationFence,
      context: PublicFilterConsumerContext,
      inputLimit?: number,
    ): Promise<
      | {
          status: 'draining' | 'drained';
          fence: SearchWriterPublicationFence;
          cost: SearchPublicFilterCost;
          advanced?: boolean;
        }
      | PublicFilterConsumerUnavailable
    >;
    adoptPublication(
      fence: SearchWriterPublicationFence,
      context: PublicFilterConsumerContext,
    ): Promise<
      | { status: 'held'; fence: SearchWriterPublicationFence; cost: SearchPublicFilterCost }
      | PublicFilterConsumerUnavailable
    >;
    releasePublication(
      fence: SearchWriterPublicationFence,
      context: PublicFilterConsumerContext,
    ): Promise<{ status: 'released'; cost: SearchPublicFilterCost } | PublicFilterConsumerUnavailable>;
  }>;

// The generation owner installs the current native completion reader on its existing writer.
const publicationReaders = new WeakMap<
  SearchWriterPublicationGuard,
  {
    read: SearchNativePublicationCompletionReader;
    readSubject: SearchNativePublicationCompletionReader | undefined;
  }
>();
// Associate this held result with the native Source proof read by this invocation.
const heldPublicationSources = new WeakMap<object, GenerationPublicationPin>();
export function nativeSourceForHeldPublication(result: object): GenerationPublicationPin | undefined {
  return heldPublicationSources.get(result);
}
export function bindSearchWriterPublicationReader(
  guard: SearchWriterPublicationGuard,
  reader: SearchNativePublicationCompletionReader,
  subjectReader?: SearchNativePublicationCompletionReader,
) {
  publicationReaders.set(guard, { read: reader, readSubject: subjectReader });
}

/** Read current native projection bodies with the external versions actually settled by this writer.
 * A later writer-custody command advances the home head without changing those external versions.
 * Missing/uncertain custody returns null and cannot certify a generation.
 */
export async function readSearchWriterGenerationActions(
  guard: SearchWriterGuard,
  partition: number,
  ids: readonly string[],
  obligation: bigint,
  work?: () => SearchRequestWork,
  retryHomeAdvance?: () => boolean,
): Promise<readonly IndexAction<SubjectDocument>[] | null> {
  const evidence = await readSearchWriterGenerationEvidence(guard, partition, ids, obligation, work, retryHomeAdvance);
  return evidence.status === 'settled' ? evidence.actions : null;
}

type GateRow = {
  consumer: string;
  incarnation: string;
  write_alias: string;
  owner_epoch: number;
  enrollment_generation: string;
  fence_generation: string;
  closed_token: string | null;
  closed_transaction_id: string | null;
  closed_position: string | null;
};
type CopyRow = {
  original_id: string;
  incarnation: string;
  owner_epoch: number;
  writer_token: string | null;
  dispatch_state: SearchRetainedCopy['state'];
  source_position: string | null;
  visible_transaction_id: string | null;
  visible_position: string | null;
  visible_as_observation: boolean;
  writer_transaction_id: string | null;
  writer_position: string | null;
  reservation_origin: string | null;
};

function writerVisibility(
  partition: number,
  row: Pick<CopyRow, 'owner_epoch' | 'visible_transaction_id' | 'visible_position' | 'visible_as_observation'>,
): SearchRetainedCopy['visible'] {
  if (row.visible_transaction_id === null || row.visible_position === null) return null;
  const owner = { partition, epoch: row.owner_epoch, transactionId: row.visible_transaction_id };
  const cut = BigInt(row.visible_position);
  return row.visible_as_observation ? { ...owner, kind: 'settlement', through: cut } : { ...owner, position: cut };
}

function activeEnrollment(partition: number, row: CopyRow): WriterEnrollment | null {
  if (!row.writer_token) return null;
  const owner = { partition, epoch: row.owner_epoch, transactionId: row.writer_transaction_id! };
  const cut = BigInt(row.writer_position!);
  return row.reservation_origin ? { ...owner, kind: 'reservation', through: cut } : { ...owner, position: cut };
}

// Each join uses its native primary key. Preserve a missing copy separately from a missing or moved barrier.
export const readRetainedWriterCopySql = `SELECT g.incarnation AS gate_incarnation,g.owner_epoch AS gate_epoch,
  w.original_id::text,w.source_position,w.visible_transaction_id,w.visible_position,w.visible_as_observation,
  w.writer_transaction_id,w.writer_position,w.reservation_origin,w.writer_token,w.dispatch_state,w.owner_epoch,w.incarnation
 FROM core.partition p
 JOIN search.identity_writer_gate g ON g.partition_no=p.partition_no AND g.physical_target=$2
 LEFT JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(g.partition_no,g.physical_target,$5)
 WHERE p.partition_no=$1 AND p.write_state='active' AND p.epoch=g.owner_epoch AND p.position>=g.closed_position
  AND g.closed_token=$3 AND g.consumer=$4`;

const insertWriterGateSql = `INSERT INTO search.identity_writer_gate (partition_no,physical_target,consumer,incarnation,owner_epoch,write_alias)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (partition_no,physical_target) DO NOTHING
       RETURNING enrollment_generation,fence_generation,closed_token`;
const lockOriginalWriterSql = `SELECT incarnation,owner_epoch,closed_transaction_id::text
 FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3 FOR UPDATE`;

export function searchIdentityWriterSettlementSql() {
  return settle.sql;
}

export function searchIdentityWriterAdmissionSql() {
  return {
    gate: gateSql.sql,
    insertGate: insertWriterGateSql,
    original: lockOriginalWriterSql,
  };
}

/** Ordinary writer custody, independent of the fixed participant and privacy-reduction continuation.
 * A submitted request with uncertain outcome retains its enrollment indefinitely until native reconciliation.
 * Time, retries, a refreshed 409 or a later physical UUID cannot release that request.
 */
export function createSearchWriterGuard(options: {
  pool: Pool;
  search: OpenSearch;
  index: string;
  consumer: string;
  source: SubjectSource;
  listing: SubjectListingSource;
  /** Live relay replay can replace undispatched enrollments and reconcile dispatched writes. */
  recoverRelayEnrollment?: true;
  /** Retain the complete action for a singleton ordinary index before it can send. */
  retainRelayReady?: true;
}): SearchWriterNativeCustody & SearchWriterPublicationGuard {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(options.consumer)) throw new TypeError('Invalid Search consumer');
  const match = /subjects-g([1-9][0-9]*)$/.exec(options.index);
  const generation = Number(match?.[1]);
  if (!Number.isSafeInteger(generation) || generation < 1) throw new TypeError('Invalid physical generation');
  const indexObservation = async (partition: number, ids: readonly string[]) => {
    const snapshot = await readCreditIndexSnapshot(options.source, partition, ids);
    return { snapshot };
  };
  const point = (partition: number, epoch: number, transactionId: string | null, position: string | null) =>
    transactionId === null ? null : { partition, epoch, transactionId, position: BigInt(position!) };
  function locator(value: SearchWriterBarrierLocator, after: string | null = null) {
    if (
      !Number.isInteger(value.partition) ||
      value.partition < 0 ||
      value.partition > 4095 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value.token)
    )
      throw new TypeError('Invalid native Search barrier locator');
    if (after !== null && subjectPartition(after) !== value.partition) throw new TypeError('Invalid copy frontier');
  }
  function decodeCopy(partition: number, row: CopyRow, target: { owner_epoch: number; incarnation: string }) {
    if (row.owner_epoch !== target.owner_epoch || row.incarnation !== target.incarnation)
      throw unavailable('Retained Search copy requires native handoff custody');
    return {
      original: row.original_id,
      state: row.dispatch_state,
      sourcePosition: row.source_position === null ? null : BigInt(row.source_position),
      visible: writerVisibility(partition, row),
      enrollment: activeEnrollment(partition, row),
    };
  }
  async function gate(
    tx: CommandTransaction,
    receipt: IdentityNativeReceipt,
    incarnation: string,
    writeAlias: string,
    allowCreate = true,
  ) {
    type WriterGate = Pick<GateRow, 'enrollment_generation' | 'fence_generation' | 'closed_token'>;
    const parameters = [receipt.partition, options.index, options.consumer, incarnation, receipt.epoch, writeAlias];
    const existing = await tx.query<WriterGate>(gateSql.sql, parameters);
    if (existing.rowCount === 1) return existing.rows[0]!;
    if (!allowCreate) throw unavailable('Search publication repair lost its native writer gate');
    const inserted = await tx.query<WriterGate>(insertWriterGateSql, parameters);
    if (inserted.rowCount !== 1)
      throw unavailable('Search consumer, incarnation or home requires native handoff custody');
    return inserted.rows[0]!;
  }
  async function retained(tx: CommandTransaction, value: SearchWriterBarrierLocator) {
    const owner = await readPartition(tx, value.partition);
    const row = (
      await tx.query<GateRow>(
        `SELECT * FROM search.identity_writer_gate WHERE partition_no=$1 AND physical_target=$2 AND closed_token=$3`,
        [value.partition, options.index, value.token],
      )
    ).rows[0];
    if (
      !owner ||
      owner.writeState !== 'active' ||
      !row ||
      row.owner_epoch !== owner.epoch ||
      row.consumer !== options.consumer ||
      owner.position < BigInt(row.closed_position!)
    )
      throw unavailable('Search publication barrier is missing, moved or foreign');
    return row;
  }
  async function inspect(value: SearchWriterBarrierLocator): Promise<SearchWriterBarrier> {
    locator(value);
    const { incarnation, writeAlias } = await readSearchWriterPhysicalTarget(options.search, options.index);
    const barrier = await withReadTransaction(options.pool, async (tx) => {
      const row = await retained(tx, value);
      if (row.incarnation !== incarnation || row.write_alias !== writeAlias)
        throw unavailable('Search publication physical incarnation changed');
      const pending = await tx.query(
        `SELECT original_id FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2
         AND writer_token IS NOT NULL ORDER BY original_id LIMIT 1`,
        [value.partition, options.index],
      );
      return {
        locator: { partition: value.partition, token: value.token },
        consumer: row.consumer,
        physicalTarget: options.index,
        writeAlias: row.write_alias,
        incarnation: row.incarnation,
        physicalGeneration: generation,
        enrollmentGeneration: BigInt(row.enrollment_generation),
        fenceGeneration: BigInt(row.fence_generation),
        native: point(value.partition, row.owner_epoch, row.closed_transaction_id, row.closed_position)!,
        ordinary: pending.rows.length ? ('draining' as const) : ('drained' as const),
        firstApply: 'unavailable' as const,
        prepared: 'unavailable' as const,
      };
    });
    if ((await readIdentityIndexIncarnation(options.search, options.index)) !== incarnation)
      throw unavailable('Search publication physical incarnation changed during adoption');
    return barrier;
  }
  type PublicationRow = GateRow & {
    publication_job: string | null;
    publication_consumer: PublicFilterConsumer | null;
    publication_fence: string | null;
    publication_released_fence: string | null;
    publication_home: number;
    publication_after: string | null;
    publication_revision: string;
  };
  type PublicationCost = { -readonly [K in keyof SearchPublicFilterCost]: number };
  const publicationCost = (): PublicationCost => ({
    inputKeys: 0,
    candidates: 0,
    accessPoints: 0,
    dependencyPoints: 0,
    engineSearches: 0,
    engineIteratorSteps: 0,
    outputSlots: 0,
    resultWrites: 0,
    frontierWrites: 0,
  });
  class PublicationPending extends Error {}
  const pendingPublication = () => {
    throw new PublicationPending();
  };
  function publicationDeadline(context: PublicFilterConsumerContext) {
    if (!Number.isSafeInteger(context.deadline)) throw new TypeError('Invalid publication deadline');
    if (context.deadline <= Date.now()) throw new PublicationPending('deadline');
  }
  async function publicationCall<T>(
    context: PublicFilterConsumerContext,
    work: (cost: PublicationCost, context: PublicFilterConsumerContext) => Promise<T>,
  ): Promise<T | PublicFilterConsumerUnavailable> {
    const cost = publicationCost();
    try {
      publicationDeadline(context);
      // Preserve an earlier ambient caller lifetime; outside a request the supplied deadline wins.
      context = Object.freeze({
        ...context,
        deadline: Math.min(context.deadline, deadlineFor(Math.max(1, context.deadline - Date.now()))),
      });
      return await withRequestDeadline(context.deadline, async () => {
        publicationDeadline(context);
        const result = await work(cost, context);
        publicationDeadline(context);
        return result;
      });
    } catch (error) {
      if (error instanceof TypeError) throw error;
      const expired =
        Date.now() >= context.deadline ||
        classifyUnavailability(error) === 'deadline' ||
        (error instanceof PublicationPending && error.message === 'deadline');
      // Only an actual negative ownership or Source check can invalidate the held pass.
      if (!expired && !(error instanceof PublicationPending))
        return { status: 'unavailable', reason: 'dependency_unavailable', cost };
      return { status: 'unready', reason: expired ? 'deadline' : 'source_pending', cost };
    }
  }
  async function publicationAdmission(tx: CommandTransaction, fenceError?: IdentityEpochStoreError) {
    await lockWriterPublicationAdmission(tx, options.index);
    const result = await tx.query(readPublicationFence, [options.index]);
    if (result.rowCount) throw fenceError ?? unavailable('Search generation is fenced for native publication');
  }
  async function publicationJob(
    tx: CommandTransaction,
    request: Readonly<{ consumer: PublicFilterConsumer; job: string }>,
    context: PublicFilterConsumerContext,
  ) {
    publicationDeadline(context);
    if (request.consumer.physicalTarget !== options.index || !/^[0-9a-f-]{36}$/.test(request.job))
      return pendingPublication();
    const result = await tx.query<{ phase: string; family: string; subscription_protocol: number }>(
      `SELECT phase,family,subscription_protocol FROM search.generation_publication WHERE partition_no=0 AND job=$1
       AND physical_target=$2 AND consumer=$3 AND native_incarnation=$4`,
      [request.job, options.index, request.consumer, request.consumer.incarnation],
    );
    publicationDeadline(context);
    if (result.rowCount === 1) return { ...result.rows[0]!, barrier: null };
    // Erasure is an actual retained operational job in this same physical home, not an identity job
    // or a caller token. Match the immutable consumer, incarnation and committed Account locator.
    const erasure = await tx.query<{ phase: string; barrier: HistoryBarrier }>(
      `SELECT phase,barrier FROM search.erasure_effect WHERE partition_no=0 AND job=$1
       AND physical_target=$2 AND consumer=$3 AND incarnation=$4`,
      [request.job, options.index, request.consumer, request.consumer.incarnation],
    );
    publicationDeadline(context);
    if (erasure.rowCount !== 1) return pendingPublication();
    return { ...erasure.rows[0]!, family: null, subscription_protocol: 0 };
  }
  const settlingPublication = Symbol('settling publication');
  async function publicationSource(
    value: SearchWriterPublicationFence,
    context: PublicFilterConsumerContext,
    cost: PublicationCost,
    allowProgress: boolean,
  ) {
    // Finish the local snapshot before entering either native Source owner on the original Pool.
    const job = await withReadTransaction(options.pool, (tx) => publicationJob(tx, value, context), context.deadline);
    publicationDeadline(context);
    if (!job.barrier) {
      const readers = publicationReaders.get(guard);
      if (!readers) return pendingPublication();
      const read = (job.subscription_protocol === 1 && readers.readSubject) || readers.read;
      const completion = await read({ job: value.job }, context);
      for (const key of Object.keys(cost) as (keyof SearchPublicFilterCost)[]) cost[key] += completion.cost[key];
      publicationDeadline(context);
      if (completion.status !== 'complete') {
        if (allowProgress && job.subscription_protocol === 1 && completion.status === 'pending' && completion.advanced)
          return settlingPublication;
        if ('reason' in completion && completion.reason === 'deadline') throw new PublicationPending('deadline');
        if (completion.status === 'unavailable')
          throw unavailable('Native publication Source completion is unavailable');
        return pendingPublication();
      }
      return completion.publication;
    }
    const proof = await readSubjectErasureSourceProof({ pool: options.pool }, job.barrier, context);
    publicationDeadline(context);
    if (!proof) return pendingPublication();
    const verified = await runCommand(
      options.pool,
      { maintenance: true, partition: job.barrier.accountRoute >> 4, deadline: context.deadline },
      async (tx) => {
        publicationDeadline(context);
        const valid = await verifySubjectErasureSourceProof(tx, job.barrier, proof);
        publicationDeadline(context);
        return noEffect(valid);
      },
    );
    publicationDeadline(context);
    if (!verified.value) return pendingPublication();
  }
  async function publicationRetained(
    tx: CommandTransaction,
    value: SearchWriterPublicationFence,
    context: PublicFilterConsumerContext,
  ) {
    const job = await publicationJob(tx, value, context);
    const owner = await readPartition(tx, 0);
    publicationDeadline(context);
    const row = (
      await tx.query<PublicationRow>(
        'SELECT * FROM search.identity_writer_gate WHERE partition_no=0 AND physical_target=$1',
        [options.index],
      )
    ).rows[0];
    publicationDeadline(context);
    if (
      !owner ||
      owner.writeState !== 'active' ||
      !row ||
      row.owner_epoch !== owner.epoch ||
      row.consumer !== options.consumer ||
      row.incarnation !== value.consumer.incarnation ||
      row.publication_job !== value.job ||
      row.publication_fence !== value.fence ||
      !isDeepStrictEqual(row.publication_consumer, value.consumer)
    )
      return pendingPublication();
    return { ...row, subjectPublication: job.family === 'subjects' };
  }
  function publicationQueries(tx: CommandTransaction, context: PublicFilterConsumerContext): CommandTransaction {
    // Local SQL helpers may span several waits. Native receipt readers still receive the original tx.
    const guarded = Object.create(tx) as CommandTransaction;
    guarded.query = new Proxy(tx.query, {
      async apply(query, _receiver, args) {
        publicationDeadline(context);
        const result: unknown = await Reflect.apply(query, tx, args);
        publicationDeadline(context);
        return result;
      },
    });
    return guarded;
  }
  async function publicationPhysical(
    value: Readonly<{ consumer: PublicFilterConsumer }>,
    context: PublicFilterConsumerContext,
  ) {
    publicationDeadline(context);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expire = () => {
      const remaining = context.deadline - Date.now();
      if (remaining > 0) timer = setTimeout(expire, Math.min(remaining, 2_147_483_647));
      else controller.abort(new PublicationPending('deadline'));
    };
    expire();
    try {
      const target = await readSearchWriterPhysicalTarget(
        {
          ...options.search,
          request<T = unknown>(
            method: Parameters<OpenSearch['request']>[0],
            path: string,
            body?: unknown,
            requestOptions?: SearchRequestOptions,
          ) {
            publicationDeadline(context);
            return options.search.request<T>(method, path, body, {
              ...requestOptions,
              timeoutMs: Math.min(
                requestOptions?.timeoutMs ?? Infinity,
                Math.max(1, context.deadline - Date.now()),
                2_147_483_647,
              ),
              signal: controller.signal,
            });
          },
        },
        options.index,
      );
      // Await native cancellation/settlement; a detached race is not transport custody.
      publicationDeadline(context);
      if (target.incarnation !== value.consumer.incarnation) return pendingPublication();
      return target;
    } finally {
      clearTimeout(timer);
    }
  }
  const publicationHomeInputLimit = 35; // Two target heads, 32 writers and a lookahead for a direct drain.
  function writerPageSize(inputLimit: number, cost: PublicationCost) {
    // Charge both target seeks for every home already admitted. Keep the same
    // minimum reservation on a cursor replay, which skips the occupied-home seek.
    const remaining = inputLimit - Math.max(2, cost.inputKeys);
    return remaining < publicationHomeInputLimit - 2 ? 0 : Math.min(256, remaining - 1);
  }
  async function drainPublicationHome(
    input: SearchWriterPublicationFence,
    context: PublicFilterConsumerContext,
    cost: PublicationCost,
    before: PublicationRow,
    home: number,
    inputLimit: number,
  ) {
    // Core retains checkout, commit and rollback custody for the home command.
    const result = await runCommand(
      options.pool,
      { maintenance: true, partition: home, deadline: context.deadline },
      async (tx, command) => {
        publicationDeadline(context);
        const receipt = await native(tx, command.transactionId);
        publicationDeadline(context);
        await lockWriterPublicationAdmission(tx, options.index);
        publicationDeadline(context);
        const retained = await publicationRetained(tx, input, context);
        if (retained.publication_revision !== before.publication_revision) return pendingPublication();
        const copies = publicationQueries(tx, context);
        cost.dependencyPoints++;
        if ((await copies.query(readSearchIdentityHomePendingSql, [home, options.index])).rowCount)
          return pendingPublication();
        let proof: { registration: string; observation: string } | undefined;
        const proofDrained = await drainGenerationPublicationProofCopy(
          copies,
          home,
          options.index,
          input.job,
          (registration, observation) => {
            proof = { registration, observation };
          },
        );
        publicationDeadline(context);
        const copiesPending = await hasRetainedWriterPublicationCopies(copies, home, options.index, input.job);
        publicationDeadline(context);
        if (copiesPending && proof) {
          // Reserve the registration seek and at most eight native custody checks. An
          // unchanged protected root still blocks the fence and retains its own work.
          const limit = Math.min(8, Math.floor((inputLimit - cost.inputKeys - 4) / 27));
          if (limit > 0) {
            const cleanup = await drainReleasedPublicationPit(
              copies,
              proof.registration,
              proof.observation,
              Date.now(),
              limit,
            );
            cost.inputKeys += 4 + 27 * cleanup.examined;
            cost.dependencyPoints += 1 + 12 * cleanup.examined;
            cost.candidates += cleanup.examined;
            cost.resultWrites += Number(cleanup.changed);
            const progress = { after: before.publication_after, changed: cleanup.changed, uncertain: true };
            return cleanup.changed ? { value: progress, events: changed() } : noEffect(progress);
          }
        }
        const limit = writerPageSize(inputLimit, cost);
        if (!limit) return pendingPublication();
        const page = (
          await tx.query<{
            copies: {
              original_id: string;
              dispatch_state: string;
              writer_token: string | null;
              incarnation: string;
              owner_epoch: number;
            }[];
            more: boolean;
          }>(
            `WITH page AS MATERIALIZED (
           SELECT original_id,dispatch_state,writer_token,incarnation,owner_epoch FROM search.identity_writer
           WHERE partition_no=$1 AND physical_target=$2 AND ($3::uuid IS NULL OR original_id>$3)
           ORDER BY original_id LIMIT $4 FOR UPDATE
         ) SELECT COALESCE(jsonb_agg(to_jsonb(page) ORDER BY original_id),'[]') AS copies,
           EXISTS(SELECT 1 FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2
             AND original_id>COALESCE((SELECT max(original_id::text)::uuid FROM page),$3::uuid)
             LIMIT 1) AS more FROM page`,
            [home, options.index, before.publication_after, limit],
          )
        ).rows[0]!;
        cost.inputKeys += page.copies.length + Number(page.more);
        publicationDeadline(context);
        if (
          page.copies.some((row) => row.incarnation !== input.consumer.incarnation || row.owner_epoch !== receipt.epoch)
        )
          return pendingPublication();
        const revocable = page.copies
          .filter((row) => row.writer_token && row.dispatch_state === 'enrolled')
          .map((row) => row.original_id);
        cost.resultWrites += revocable.length;
        if (revocable.length)
          await tx.query(
            `UPDATE search.identity_writer SET writer_token=NULL,dispatch_state='cancelled',settled_transaction_id=$4,
         settled_position=$5 WHERE partition_no=$1 AND physical_target=$2 AND original_id=ANY($3::uuid[])
         AND dispatch_state='enrolled'`,
            [home, options.index, revocable, receipt.transactionId, receipt.position.toString()],
          );
        publicationDeadline(context);
        const progress = {
          after: page.more ? page.copies.at(-1)!.original_id : null,
          changed: revocable.length > 0 || proofDrained,
          uncertain:
            copiesPending || page.copies.some((row) => row.writer_token && row.dispatch_state === 'dispatched'),
        };
        return progress.changed ? { value: progress, events: changed() } : noEffect(progress);
      },
    );
    return result.value;
  }
  async function confirmDrainedPublication(
    input: SearchWriterPublicationFence,
    context: PublicFilterConsumerContext,
    cost: PublicationCost,
    allowProgress = false,
  ) {
    const publication = await publicationSource(input, context, cost, allowProgress);
    await publicationPhysical(input, context);
    const row = await withReadTransaction(
      options.pool,
      (tx) => publicationRetained(tx, input, context),
      context.deadline,
    );
    publicationDeadline(context);
    if (row.publication_home !== 4096) return pendingPublication();
    return publication;
  }
  // Only these three Subject publication commands move the gate without changing any mixed index or owner.
  // The native command fence commits precisely this next home-zero position. A different write breaks the run.
  function publicationPositions(parameter: 2 | 5) {
    const next = `$${parameter}::bigint`;
    return `publication_gate_from=CASE WHEN publication_gate_through=${next}-1 THEN publication_gate_from
                                      ELSE ${next}-1 END,publication_gate_through=${next}`;
  }
  const publication: Omit<SearchWriterPublicationGuard, 'write'> = {
    fencePublication(request, context) {
      const input = structuredClone(request);
      return publicationCall(context, async (cost, context) => {
        const target = await publicationPhysical(input, context);
        const result = await runCommand(
          options.pool,
          { maintenance: true, partition: 0, deadline: context.deadline },
          async (tx, command) => {
            publicationDeadline(context);
            // Charge attempted native work even if a later wait expires or the command retries.
            cost.frontierWrites++;
            const receipt = await native(tx, command.transactionId);
            publicationDeadline(context);
            await tx.query(lockPublicationFence, [options.index]);
            publicationDeadline(context);
            const job = await publicationJob(tx, input, context);
            await gate(publicationQueries(tx, context), receipt, target.incarnation, target.writeAlias);
            publicationDeadline(context);
            const row = (
              await tx.query<PublicationRow>(
                'SELECT * FROM search.identity_writer_gate WHERE partition_no=0 AND physical_target=$1 FOR UPDATE',
                [options.index],
              )
            ).rows[0]!;
            publicationDeadline(context);
            if (
              row.publication_job === input.job &&
              row.publication_fence &&
              isDeepStrictEqual(row.publication_consumer, input.consumer)
            )
              return noEffect(row.publication_fence);
            if (row.publication_fence) return pendingPublication();
            await advanceWriterPublicationAdmission(tx, options.index);
            cost.dependencyPoints++;
            if ((await tx.query(readSearchIdentityTargetPendingSql, [options.index])).rowCount)
              return pendingPublication();
            const token = crypto.randomUUID();
            await tx.query(
              `UPDATE search.identity_writer_gate SET publication_job=$2,publication_consumer=$3,
               publication_fence=$4,publication_home=0,publication_after=NULL,publication_revision=publication_revision+1,
               ${publicationPositions(5)}
               WHERE partition_no=0 AND physical_target=$1`,
              [
                options.index,
                input.job,
                input.consumer,
                token,
                job.family === 'subjects' ? String(receipt.position) : null,
              ],
            );
            publicationDeadline(context);
            return { value: token, events: changed() };
          },
        );
        await publicationPhysical(input, context);
        return {
          status: 'fenced' as const,
          fence: { ...input, fence: result.value },
          cost,
        };
      });
    },
    drainPublication(value, context, inputLimit = publicationHomeInputLimit) {
      const input = structuredClone(value);
      return publicationCall(context, async (cost, context) => {
        // Direct guard callers retain their one-home allowance.
        if (!Number.isSafeInteger(inputLimit) || inputLimit < 0) throw new TypeError('Invalid drain input limit');
        inputLimit = Math.min(inputLimit, PUBLIC_FILTER_PREPARATION_INPUT_LIMIT);
        const homeLimit = Math.min(8, Math.floor(inputLimit / publicationHomeInputLimit));
        await publicationPhysical(input, context);
        const { before, homes } = await withReadTransaction(
          options.pool,
          async (tx) => {
            const before = await publicationRetained(tx, input, context);
            const from = before.publication_home;
            if (!homeLimit) return { before, homes: [] };
            // Replays within a writer page must stay in that home. Across homes the exact
            // held fence makes occupancy monotone; the final revision check also detects
            // release or replacement while this read was in flight.
            if (before.publication_after !== null || from === 4096) return { before, homes: [from] };
            const homes = await nextWriterPublicationHomes(
              publicationQueries(tx, context),
              from,
              options.index,
              homeLimit,
            );
            cost.inputKeys += 2 * homes.length;
            return { before, homes };
          },
          context.deadline,
        );
        publicationDeadline(context);
        if (!homes.length) return { status: 'draining' as const, fence: input, cost, advanced: false };
        if (before.publication_home === 4096) {
          const source = await confirmDrainedPublication(input, context, cost, true);
          if (source === settlingPublication)
            return { status: 'draining' as const, fence: input, cost, advanced: true };
          const result = { status: 'drained' as const, fence: input, cost };
          if (source) heldPublicationSources.set(result, source);
          return result;
        }
        // Each home still settles in its own native command. One revision-checked
        // frontier can record the entire verified prefix under the same gate.
        let nextHome = before.publication_home;
        let after = before.publication_after;
        let copiesChanged = false;
        let longest = 0;
        for (const home of homes) {
          nextHome = home;
          if (home === 4096 || !writerPageSize(inputLimit, cost)) break;
          const homeStarted = Date.now();
          if (longest && homeStarted + 2 * longest >= context.deadline) break;
          const progress = await drainPublicationHome(input, context, cost, before, home, inputLimit);
          publicationDeadline(context);
          copiesChanged ||= progress.changed;
          if (progress.uncertain) break;
          after = progress.after;
          if (after !== null) break;
          nextHome = home + 1;
          longest = Math.max(1, longest, Date.now() - homeStarted);
        }
        const moved = nextHome !== before.publication_home || after !== before.publication_after;
        if (moved) {
          await runCommand(
            options.pool,
            { maintenance: true, partition: 0, deadline: context.deadline },
            async (tx, command) => {
              publicationDeadline(context);
              const receipt = await native(tx, command.transactionId);
              publicationDeadline(context);
              await tx.query(lockPublicationFence, [options.index]);
              publicationDeadline(context);
              const row = await publicationRetained(tx, input, context);
              if (row.publication_revision !== before.publication_revision) return pendingPublication();
              cost.frontierWrites++;
              await tx.query(
                `UPDATE search.identity_writer_gate SET publication_home=$3,publication_after=$4,
              publication_revision=publication_revision+1,${publicationPositions(5)}
              WHERE partition_no=0 AND physical_target=$1 AND publication_fence=$2`,
                [options.index, input.fence, nextHome, after, row.subjectPublication ? String(receipt.position) : null],
              );
              publicationDeadline(context);
              return { value: null, events: changed() };
            },
          );
        }
        await publicationPhysical(input, context);
        return {
          status: 'draining' as const,
          fence: input,
          cost,
          advanced: moved || copiesChanged,
        };
      });
    },
    adoptPublication(value, context) {
      const input = structuredClone(value);
      return publicationCall(context, async (cost, context) => {
        const publication = await confirmDrainedPublication(input, context, cost);
        if (publication === settlingPublication) return pendingPublication();
        const result = { status: 'held' as const, fence: input, cost };
        if (publication) heldPublicationSources.set(result, publication);
        return result;
      });
    },
    releasePublication(value, context) {
      const input = structuredClone(value);
      return publicationCall(context, async (cost, context) => {
        await publicationPhysical(input, context);
        await runCommand(
          options.pool,
          { maintenance: true, partition: 0, deadline: context.deadline },
          async (tx, command) => {
            publicationDeadline(context);
            cost.frontierWrites++;
            const receipt = await native(tx, command.transactionId);
            publicationDeadline(context);
            await tx.query(lockPublicationFence, [options.index]);
            publicationDeadline(context);
            const job = await publicationJob(tx, input, context);
            const row = (
              await tx.query<PublicationRow>(
                'SELECT * FROM search.identity_writer_gate WHERE partition_no=0 AND physical_target=$1 FOR UPDATE',
                [options.index],
              )
            ).rows[0];
            publicationDeadline(context);
            // A released locator remains retained for idempotent replay; another job cannot release it.
            const owner = await readPartition(tx, 0);
            publicationDeadline(context);
            if (
              owner?.writeState === 'active' &&
              row?.owner_epoch === owner.epoch &&
              row.consumer === options.consumer &&
              row.incarnation === input.consumer.incarnation &&
              row.publication_job === input.job &&
              row.publication_fence === null &&
              row.publication_released_fence === input.fence &&
              isDeepStrictEqual(row.publication_consumer, input.consumer)
            )
              return noEffect(null);
            await publicationRetained(tx, input, context);
            // Erasure never switches an alias. A fully drained gate can also be safely aborted
            // when a current Source page changes, before repairing the replacement page.
            if (job.barrier ? row!.publication_home !== 4096 : job.phase === 'intent') return pendingPublication();
            await advanceWriterPublicationAdmission(tx, options.index);
            await tx.query(
              `UPDATE search.identity_writer_gate SET publication_released_fence=publication_fence,publication_fence=NULL,
            publication_revision=publication_revision+1,${publicationPositions(2)} WHERE partition_no=0 AND physical_target=$1`,
              [options.index, job.family === 'subjects' ? String(receipt.position) : null],
            );
            publicationDeadline(context);
            return { value: null, events: changed() };
          },
        );
        return { status: 'released' as const, cost };
      });
    },
  };

  async function identityActionFence(tx: CommandTransaction, job: IdentityJobRef, source: StoredSource) {
    const command = currentCommand(tx);
    if (
      source.barrier.kind !== 'original' ||
      source.original !== source.documentId ||
      source.physicalTarget !== options.index ||
      source.consumer !== options.consumer ||
      currentCommandResources(tx).pool !== options.pool ||
      command.partition !== source.receivingHome
    )
      throw unavailable('Search writer action requires its exact native original');
    await identityEpochStore().admitHomeEffect(tx, { kind: 'structural', job, original: source.original });
    const own = await native(tx, command.transactionId);
    await publicationAdmission(tx);
    const target = (
      await tx.query(gateSql.sql, [
        own.partition,
        options.index,
        options.consumer,
        source.incarnation,
        own.epoch,
        source.writeAlias,
      ])
    ).rows[0];
    if (
      !target ||
      target.closed_token ||
      own.epoch !== source.receivingEpoch ||
      BigInt(target.fence_generation) !== BigInt(source.fenceGeneration) ||
      BigInt(target.enrollment_generation) < BigInt(source.enrollmentGeneration)
    )
      throw unavailable('Search writer action allocation or fence changed');
    return own;
  }

  const pending = unavailable('Search writer is enrolled, structurally closed, or awaiting owner custody');
  const admitBookIndexSource = createBookIndexSourceAdmission(options.source, options.pool, 'subject', options.listing);
  const sendBirth = createSubjectBirthWindow(options.search, options.index);
  const readAllocation = () => readSearchWriterPhysicalTarget(options.search, options.index);
  const readBirthAllocation = createSubjectAllocationReader(readAllocation);
  const birthAnalysis = bookBirthAnalysisFor(options.search, options.index);
  const prepareActions = async (
    partition: number,
    actionIds: readonly string[],
    floor: bigint,
    ordinaryRelay = false,
    bookSource?: BookIndexSourceAdmission,
    analysis?: BookBirthAnalysis,
  ) => {
    const snapshot = bookSource
      ? await bookSource.read(floor)
      : (await indexObservation(partition, actionIds)).snapshot;
    const subjects = validateIndexObservation(snapshot, partition, actionIds, floor);
    const visible = actionIds.filter((id) => {
      const subject = subjects.get(id);
      return subject?.visibility === 'visible' && subject.redirect === null;
    });
    if (ordinaryRelay && visible.length) {
      const actions = await prepareSubjectRelayActions(
        options.search,
        options.index,
        snapshot,
        actionIds,
        async () => bookSource?.listing(snapshot) ?? options.listing.read(partition, visible),
        visible.length === 1 && subjects.get(visible[0]!)?.type === 'schema:Book' ? analysis : undefined,
        options.pool,
      );
      return { actions, position: snapshot.position };
    }
    const counts = visible.length ? await options.listing.read(partition, visible) : undefined;
    const actions = await prepareBoundedSortKeys(
      options.search,
      options.index,
      documentActions(snapshot, actionIds, counts),
    );
    return { actions, position: snapshot.position };
  };

  function relayCustody(
    commandOptions: { maintenance: true; partition: number; deadline?: number },
    ids: readonly string[],
    { incarnation, writeAlias }: { incarnation: string; writeAlias: string },
  ) {
    const { partition } = commandOptions;
    const verifyAllocation = (current: Awaited<ReturnType<typeof readAllocation>>) => {
      if (current.incarnation !== incarnation || current.writeAlias !== writeAlias)
        throw unavailable('Search physical index changed after dispatch');
    };
    const checkAllocation = async (birth = false) => {
      verifyAllocation(await (birth ? awaitRelayTransport(options.pool, readBirthAllocation) : readAllocation()));
    };
    type RelayDispatch = {
      original_id: string;
      owner_epoch: number;
      writer_token: string;
      writer_transaction_id: string;
      writer_position: string;
      relay_intent: string | null;
      source_position: string | null;
      relay_rejected_action: string | null;
    };
    type ReadyRelayDispatch = Omit<RelayDispatch, 'source_position' | 'relay_intent' | 'relay_rejected_action'> & {
      relay_intent: string;
      relay_rejected_action: string;
    };

    async function submit(
      token: string,
      enrollment: Readonly<{ epoch: number; transactionId: string; cut: bigint }>,
      actions: readonly IndexAction[],
      {
        transport = options.search,
        retryAction = null,
        initialIntents,
        settleBook = false,
        settleBirth,
        onBirth,
      }: {
        transport?: OpenSearch;
        retryAction?: string | null;
        initialIntents?: readonly string[];
        settleBook?: boolean;
        settleBirth?: SettleBookBirth;
        onBirth?: () => void;
      } = {},
    ) {
      const send = () => {
        const one = actions[0];
        if (
          settleBook &&
          onBirth &&
          initialIntents &&
          retryAction === null &&
          actions.length === 1 &&
          one?.op === 'index'
        ) {
          // Custody belongs to the committed dispatch from this point,
          // including while a sealed peer is still waiting for refresh.
          onBirth();
          return sendBirth(partition, writeAlias, one);
        }
        return submitSubjectRelay(transport, options.index, writeAlias, actions, {
          previousOutcomeUncertain: retryAction !== null,
        });
      };
      // The positive birth item and its post-reply allocation GET are one
      // transport wait. A failed GET must still return the exact ACK to the
      // funded owner for retention. Nothing native can run before readmission.
      const birth = settleBirth
        ? await awaitRelayTransport(
            options.pool,
            async () => {
              const response = await send();
              const [allocation] =
                response.kind === 'response' && !response.failure && response.items[0] != null
                  ? await Promise.allSettled([Promise.resolve().then(readBirthAllocation)])
                  : [];
              return { response, allocation };
            },
            'visibility',
          )
        : undefined;
      const outcomes = birth
        ? birth.response
        : initialIntents || retryAction !== null
          ? await awaitRelayTransport(options.pool, send, settleBook ? 'visibility' : undefined)
          : await send();
      const retained = outcomes.items.flatMap((item, offset) =>
        item === null ? [] : [{ id: actions[offset]!.id, item, intent: initialIntents?.[offset] ?? null }],
      );
      if (retained.length) {
        const save = async (tx: CommandTransaction, hold: IdentityNativeReceipt) => {
          if (hold.epoch !== enrollment.epoch) throw unavailable('Search writer owner changed before bulk retention');
          // A positive initial ACK can settle the exact dispatch after a replay claims it.
          return tx.query(
            `UPDATE search.identity_writer AS w SET
               relay_receipt=CASE WHEN NOT $10::boolean THEN input.receipt END,
               relay_rejected_action=CASE WHEN $10 THEN input.receipt END
             FROM unnest($8::uuid[],$9::text[],$12::text[]) AS input(id,receipt,intent)
             WHERE w.partition_no=$1 AND w.physical_target=$2 AND w.incarnation=$3 AND w.owner_epoch=$4
               AND w.writer_token=$5 AND w.writer_transaction_id=$6 AND w.writer_position=$7
               AND w.original_id=input.id AND w.dispatch_state='dispatched' AND w.relay_receipt IS NULL
               AND (NOT $13::boolean OR w.relay_intent=input.intent)
               AND (
                 w.relay_rejected_action IS NOT DISTINCT FROM $11::text
                 OR (NOT $10 AND $11 IS NULL AND w.relay_intent=input.intent
                     AND w.relay_rejected_action::jsonb->>'rejected'='${subjectRelayRetryState}')
               )
             RETURNING w.original_id`,
            [
              partition,
              options.index,
              incarnation,
              enrollment.epoch,
              token,
              enrollment.transactionId,
              String(enrollment.cut),
              retained.map(({ id }) => id),
              retained.map(({ item }) => item),
              outcomes.kind === 'not_sent',
              retryAction,
              retained.map(({ intent }) => intent),
              settleBirth !== undefined,
            ],
          );
        };
        const retain = async () => {
          const retention = await runCommand(options.pool, commandOptions, async (tx, context) => {
            const hold = await native(tx, context.transactionId);
            if (hold.epoch !== enrollment.epoch) throw unavailable('Search writer owner changed before bulk retention');
            await gate(tx, hold, incarnation, writeAlias, false);
            const saved = await save(tx, hold);
            const complete = saved.rowCount === retained.length;
            if (!complete && outcomes.kind === 'not_sent')
              throw unavailable('Search writer lost its original bulk dispatch');
            if (!saved.rowCount) return noEffect(false);
            // A concurrent visibility proof can already have settled a sibling.
            // Keep the positive receipts for rows that still have this dispatch.
            return { value: complete, events: changed() };
          });
          if (!retention.value) throw unavailable('Search writer lost its original bulk dispatch');
        };
        if (settleBook && outcomes.kind === 'response' && !outcomes.failure) {
          let attempted: Pick<IdentityNativeReceipt, 'transactionId' | 'position'> | undefined;
          try {
            if (settleBirth) {
              if (!birth?.allocation) throw unavailable('Subject birth has no allocation observation');
              if (birth.allocation.status === 'rejected') throw birth.allocation.reason;
              verifyAllocation(birth.allocation.value);
              await settleBirth(retained[0]!.item);
            } else {
              await settleRelay(token, 'all', actions, async (tx, completion) => {
                attempted = completion;
                // An existing writer can have older receipts or a repair locator.
                if ((await save(tx, completion)).rowCount !== retained.length)
                  throw unavailable('Search writer lost its original bulk dispatch');
              });
            }
            return true;
          } catch (error) {
            if (settleBirth) attempted = projectionCommandAttempt(error);
            const attempt = attempted ?? (settleBirth && projectionSettlementAttempt(error));
            if (attempt && isUnconfirmedCommandCommit(error)) {
              const observed = 'through' in attempt;
              if (observed && (attempt.partition !== partition || attempt.epoch !== enrollment.epoch)) throw error;
              const [book] = actions;
              const confirmed = await options.pool.query(
                `SELECT 1 FROM search.identity_writer w JOIN core.partition p USING (partition_no)
                 WHERE (w.partition_no,w.physical_target,w.original_id,w.owner_epoch,w.incarnation)=($1,$2,$3,$4,$5)
                   AND (w.writer_transaction_id,w.writer_position)=($6,$7)
                   AND (w.settled_transaction_id,w.settled_position,w.visible_transaction_id,w.visible_position)=($8,$9,$8,$9)
                   AND w.source_position=$10 AND w.dispatch_state='settled' AND w.writer_token IS NULL
                   AND w.visible_as_observation=$11 AND p.position>=w.settled_position
                   AND p.epoch=w.owner_epoch AND p.write_state='active' AND p.moved_to IS NULL`,
                [
                  partition,
                  options.index,
                  book!.id,
                  enrollment.epoch,
                  incarnation,
                  enrollment.transactionId,
                  String(enrollment.cut),
                  attempt.transactionId,
                  String(observed ? attempt.through : attempt.position),
                  String(book!.version),
                  observed,
                ],
              );
              if (confirmed.rowCount === 1) return true;
            }
            // If physical qualification or settlement failed, keep the exact bulk
            // ACK with its original token for recovery. The CAS cannot replace a
            // newer dispatch or recreate a settlement whose COMMIT reply was lost.
            await retain();
            throw error;
          }
        }
        await retain();
      }

      if (outcomes.failure) throw outcomes.failure;
      return false;
    }

    async function resolveReady(row: ReadyRelayDispatch, obligation: bigint) {
      const action = decodeSubjectRelayReady(row.relay_rejected_action);
      const enrollment = {
        epoch: row.owner_epoch,
        transactionId: row.writer_transaction_id,
        cut: BigInt(row.writer_position),
      };
      if (
        action.id !== row.original_id ||
        subjectRelayIntent(action) !== row.relay_intent ||
        action.version < enrollment.cut
      )
        throw pending;

      await awaitRelayTransport(options.pool, checkAllocation);
      const floor = action.version > obligation ? action.version : obligation;
      const observed = await prepareActions(partition, [action.id], floor, true);
      const obsolete =
        action.version < obligation ||
        !matchSubjectRelayReplay(observed.actions[0]!, action.version, row.relay_intent, null);
      const resolution = await runCommand(options.pool, commandOptions, async (tx, context) => {
        const own = await native(tx, context.transactionId);
        if (own.epoch !== enrollment.epoch || own.position <= action.version)
          return noEffect<'claimed' | 'cancelled' | null>(null);
        await lockWriterPublicationAdmission(tx, options.index);
        const fence = await tx.query(readPublicationFence, [options.index]);
        const target = await gate(tx, own, incarnation, writeAlias, false);
        const cancel = obsolete || !!fence.rowCount || target.closed_token !== null;
        // A proven unsent row can release a closed gate, but only an open, current home can claim it.
        const updated = await tx.query<{ cancelled: boolean }>(
          `UPDATE search.identity_writer SET
             relay_rejected_action=NULL,
             writer_token=CASE WHEN $11::boolean OR closed_job IS NOT NULL THEN NULL ELSE writer_token END,
             relay_intent=CASE WHEN $11 OR closed_job IS NOT NULL THEN NULL ELSE relay_intent END,
             dispatch_state=CASE WHEN $11 OR closed_job IS NOT NULL THEN 'cancelled' ELSE dispatch_state END,
             settled_transaction_id=CASE WHEN $11 OR closed_job IS NOT NULL THEN $12::uuid ELSE settled_transaction_id END,
             settled_position=CASE WHEN $11 OR closed_job IS NOT NULL THEN $13::bigint ELSE settled_position END
           WHERE (partition_no,physical_target,original_id,incarnation,owner_epoch)=($1,$2,$3,$4,$5)
             AND (writer_token,writer_transaction_id,writer_position,relay_intent)=($6,$7,$8,$9)
             AND dispatch_state='dispatched' AND relay_receipt IS NULL
             AND relay_rejected_action=$10 AND relay_rejected_action::jsonb->>'rejected'='${subjectRelayReadyState}'
             AND ($11 OR closed_job IS NOT NULL OR $14::boolean)
           RETURNING dispatch_state='cancelled' AS cancelled`,
          [
            partition,
            options.index,
            row.original_id,
            incarnation,
            enrollment.epoch,
            row.writer_token,
            enrollment.transactionId,
            row.writer_position,
            row.relay_intent,
            row.relay_rejected_action,
            cancel,
            own.transactionId,
            String(own.position),
            own.position === observed.position + 1n,
          ],
        );
        const accepted = updated.rows[0];
        if (!accepted) return noEffect(null);
        return { value: accepted.cancelled ? ('cancelled' as const) : ('claimed' as const), events: changed() };
      });
      return { status: resolution.value, action, enrollment };
    }

    async function recoverReady(obligation: bigint) {
      const {
        rows: [row],
      } = await options.pool.query<ReadyRelayDispatch>(
        `SELECT original_id::text,owner_epoch,writer_token::text,writer_transaction_id::text,
                writer_position::text,relay_intent,relay_rejected_action
         FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2 AND incarnation=$3
           AND original_id=ANY($4::uuid[]) AND dispatch_state='dispatched' AND writer_token IS NOT NULL
           AND relay_receipt IS NULL AND relay_rejected_action::jsonb->>'rejected'='${subjectRelayReadyState}'
         ORDER BY original_id LIMIT 1`,
        [partition, options.index, incarnation, ids],
      );
      if (!row) return null;
      const result = await resolveReady(row, obligation);
      if (result.status === 'claimed')
        await submit(row.writer_token, result.enrollment, [result.action], { initialIntents: [row.relay_intent] });
      return result.status;
    }

    async function retryRejected(ordinaryObligation?: bigint): Promise<'cancelled' | void> {
      // Resolve one confirmed rejection. A claimed index retry keeps its exact body under uncertain custody.
      const row = await withReadTransaction(
        options.pool,
        async (tx) =>
          (
            await tx.query<
              Omit<RelayDispatch, 'source_position'> & {
                relay_rejected_action: string;
                initial_not_sent: boolean | null;
                confirmed_siblings: boolean;
              }
            >(
              `SELECT r.original_id, r.owner_epoch, r.writer_token, r.writer_transaction_id, r.writer_position::text,
                  r.relay_intent, r.relay_rejected_action,
                  r.relay_rejected_action::jsonb->>'proof'='${initialSubjectRelayRejectionProof}' AS initial_not_sent,
                  EXISTS (
                    SELECT FROM search.identity_writer AS w
                    WHERE (w.partition_no,w.physical_target,w.incarnation,w.owner_epoch)=
                          (r.partition_no,r.physical_target,r.incarnation,r.owner_epoch)
                      AND w.original_id=ANY($4::uuid[]) AND w.dispatch_state='dispatched'
                      AND w.writer_token IS NOT NULL AND w.relay_receipt IS NOT NULL
                  ) AS confirmed_siblings
           FROM search.identity_writer AS r
           WHERE r.partition_no=$1 AND r.physical_target=$2 AND r.incarnation=$3 AND r.original_id=ANY($4::uuid[])
             AND r.closed_job IS NULL AND r.dispatch_state='dispatched'
             AND r.relay_rejected_action::jsonb->>'rejected'='http_request'
           ORDER BY r.original_id LIMIT 1`,
              [partition, options.index, incarnation, ids],
            )
          ).rows[0],
      );
      if (!row) return;
      // A second rejection must leave the checkpoint held without stranding a confirmed sibling.
      if (row.confirmed_siblings) await recoverRelay('confirmed');
      const action = decodeRejectedSubjectRelay(row.relay_rejected_action);
      const enrollment = {
        epoch: row.owner_epoch,
        transactionId: row.writer_transaction_id,
        cut: BigInt(row.writer_position),
      };
      if (
        action.id !== row.original_id ||
        subjectRelayIntent(action) !== row.relay_intent ||
        action.version < enrollment.cut
      )
        throw pending;
      let cancel = false;
      if (ordinaryObligation !== undefined && row.initial_not_sent && action.op === 'index') {
        // Older markers may describe a rejected replay of an earlier uncertain transport.
        const floor = action.version > ordinaryObligation ? action.version : ordinaryObligation;
        const { actions } = await prepareActions(partition, [action.id], floor, true);
        cancel = !matchSubjectRelayReplay(actions[0]!, action.version, row.relay_intent, null);
        if (cancel) await checkAllocation();
      }
      const retryAction = !cancel && action.op === 'index' ? retainSubjectRelayRetry(action) : null;
      const updated = await runCommand(options.pool, commandOptions, async (tx, context) => {
        const own = await native(tx, context.transactionId);
        if (own.epoch !== enrollment.epoch || action.version >= own.position) throw pending;
        await publicationAdmission(tx);
        const target = await gate(tx, own, incarnation, writeAlias, false);
        if (target.closed_token) throw pending;
        const changedRow = await tx.query(
          `UPDATE search.identity_writer SET relay_rejected_action=$11,
             writer_token=CASE WHEN $12::boolean THEN NULL ELSE writer_token END,
             relay_intent=CASE WHEN $12 THEN NULL ELSE relay_intent END,
             dispatch_state=CASE WHEN $12 THEN 'cancelled' ELSE dispatch_state END,
             settled_transaction_id=CASE WHEN $12 THEN $13::uuid ELSE settled_transaction_id END,
             settled_position=CASE WHEN $12 THEN $14::bigint ELSE settled_position END
           WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3 AND incarnation=$4 AND owner_epoch=$5
             AND writer_token=$6 AND writer_transaction_id=$7 AND writer_position=$8 AND relay_intent=$9
             AND relay_rejected_action=$10 AND closed_job IS NULL AND dispatch_state='dispatched'
             AND relay_receipt IS NULL
             AND (NOT $12 OR relay_rejected_action::jsonb->>'proof'='${initialSubjectRelayRejectionProof}')`,
          [
            partition,
            options.index,
            row.original_id,
            incarnation,
            own.epoch,
            row.writer_token,
            enrollment.transactionId,
            row.writer_position,
            row.relay_intent,
            row.relay_rejected_action,
            retryAction,
            cancel,
            own.transactionId,
            String(own.position),
          ],
        );
        if (!changedRow.rowCount) return noEffect(false);
        return { value: true, events: changed() };
      });
      if (!updated.value) return;
      if (cancel) return 'cancelled';
      // Index claims go through the live engine and current Source checks in ordinary recovery.
      if (retryAction === null) await submit(row.writer_token, enrollment, [action]);
    }
    async function retryReceiptlessIndex(candidates: readonly string[]) {
      const { rows: originals } = await options.pool.query<RelayDispatch>(
        `SELECT original_id::text,owner_epoch,writer_token::text,writer_transaction_id::text,
                  writer_position::text,relay_intent,source_position::text,relay_rejected_action
           FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2 AND incarnation=$3
             AND original_id=ANY($4::uuid[]) AND dispatch_state='dispatched' AND writer_token IS NOT NULL
             AND closed_job IS NULL AND relay_receipt IS NULL
             AND (relay_rejected_action IS NULL OR relay_rejected_action::jsonb->>'rejected'='${subjectRelayRetryState}')
             AND relay_intent ~ '^[1-9][0-9]{0,15}:[0-9a-f]{64}$'
           ORDER BY original_id`,
        [partition, options.index, incarnation, candidates],
      );
      const versions = new Map<string, bigint>();
      for (const row of originals) {
        if (!row.relay_intent) continue;
        const version = BigInt(row.relay_intent.split(':', 1)[0]!);
        if (version >= BigInt(row.writer_position) && version <= BigInt(Number.MAX_SAFE_INTEGER))
          versions.set(row.original_id, version);
      }
      const eligible = await findSubjectRelayReplayCandidates(options.search, options.index, versions);
      if (!eligible.length) return false;
      const byId = new Map(originals.map((row) => [row.original_id, row]));
      const floor = eligible.reduce((max, id) => {
        const position = BigInt(byId.get(id)!.writer_position);
        return position > max ? position : max;
      }, 0n);
      // Observe the current Source once for this bounded home and send only its first exact original.
      const { actions } = await prepareActions(partition, eligible, floor);
      let replay: { original: RelayDispatch; action: Extract<IndexAction, { op: 'index' }> } | undefined;
      for (const current of actions) {
        const original = byId.get(current.id)!;
        const action = matchSubjectRelayReplay(
          current,
          versions.get(current.id)!,
          original.relay_intent,
          original.relay_rejected_action,
        );
        if (action) {
          replay = { original, action };
          break;
        }
      }
      if (!replay) return false;
      const { original, action } = replay;
      const position = BigInt(original.writer_position);
      const previousRetry = original.relay_rejected_action;
      const retryAction = previousRetry ?? retainSubjectRelayRetry(action);
      const admitted = await runCommand(options.pool, commandOptions, async (tx, context) => {
        const own = await native(tx, context.transactionId);
        if (own.epoch !== original.owner_epoch) return noEffect(false);
        await publicationAdmission(tx);
        const target = await gate(tx, own, incarnation, writeAlias, false);
        if (target.closed_token) return noEffect(false);
        const custody = `WHERE (partition_no,physical_target,original_id,incarnation,owner_epoch)=($1,$2,$3,$4,$5)
             AND (writer_token,writer_transaction_id,writer_position,relay_intent)=($6,$7,$8,$9)
             AND closed_job IS NULL AND dispatch_state='dispatched'
             AND relay_receipt IS NULL`;
        const parameters = [
          partition,
          options.index,
          original.original_id,
          incarnation,
          original.owner_epoch,
          original.writer_token,
          original.writer_transaction_id,
          original.writer_position,
          original.relay_intent,
        ];
        if (previousRetry !== null) {
          const retained = await tx.query(
            `SELECT 1 FROM search.identity_writer ${custody} AND relay_rejected_action=$10::text FOR UPDATE`,
            [...parameters, previousRetry],
          );
          return noEffect(retained.rowCount === 1);
        }
        // The initial rejection covers only its own request once a replay can send.
        const claimed = await tx.query(
          `UPDATE search.identity_writer SET relay_rejected_action=$10 ${custody} AND relay_rejected_action IS NULL`,
          [...parameters, retryAction],
        );
        if (!claimed.rowCount) return noEffect(false);
        return { value: true, events: changed() };
      });
      if (!admitted.value) return false;
      // External versioning handles a late original request. The retained digest
      // admits only the original body, and settlement still needs engine evidence.
      // A pre-send rejection of this replay cannot resolve an earlier attempt.
      await checkAllocation();
      await submit(
        original.writer_token,
        {
          epoch: original.owner_epoch,
          transactionId: original.writer_transaction_id,
          cut: position,
        },
        [action],
        { retryAction },
      );
      return true;
    }
    type RecoveryEvidence = 'all' | 'withoutLegacy' | 'confirmed';
    type VisibleRelayAction = { row: RelayDispatch; retained: string | null; action: IndexAction };
    const recoverVisibleActions = async (evidence: RecoveryEvidence) => {
      const dispatched = await withReadTransaction(options.pool, async (tx) => {
        const owner = await readPartition(tx, partition);
        if (!owner || owner.writeState !== 'active') return [];
        const { rows } = await tx.query<RelayDispatch & { relay_receipt: string | null; needs_rank_readback: boolean }>(
          `SELECT original_id::text,owner_epoch,writer_token::text,writer_transaction_id::text,
                  writer_position::text,relay_intent,source_position::text,relay_receipt,relay_rejected_action,
                  CASE WHEN relay_receipt::jsonb->>'op'='index' THEN EXISTS (
                    SELECT FROM search.type_collection_rank_build WHERE (partition_no,physical_target,incarnation)=(0,$2,$3)
                      AND phase IN ('backfill','ready')
                  ) ELSE false END AS needs_rank_readback
           FROM search.identity_writer
           WHERE partition_no=$1 AND physical_target=$2 AND incarnation=$3 AND owner_epoch=$4
             AND original_id=ANY($5::uuid[]) AND dispatch_state='dispatched' AND writer_token IS NOT NULL
             AND (relay_rejected_action IS NULL OR relay_rejected_action::jsonb->>'rejected'='${subjectRelayRetryState}')
             AND (
               ($7 AND relay_receipt IS NULL AND (relay_intent IS NOT NULL OR ($6 AND repair_locator IS NULL)))
               OR relay_receipt IS NOT NULL
             )
           ORDER BY original_id`,
          [partition, options.index, incarnation, owner.epoch, ids, evidence === 'all', evidence !== 'confirmed'],
        );
        return rows;
      });
      const legacy = dispatched.filter((row) => row.relay_intent === null && row.relay_receipt === null);
      const expected = new Map<string, string>();
      if (legacy.length) {
        // Older rows have no intent. Their enrollment point is the only recoverable version:
        // a completed predecessor's version is below it, and a later Source cut cannot supply it.
        const floor = legacy.reduce((max, row) => {
          const position = BigInt(row.writer_position);
          return position > max ? position : max;
        }, 0n);
        const { actions } = await prepareActions(
          partition,
          legacy.map((row) => row.original_id),
          floor,
        );
        for (const [offset, action] of actions.entries()) {
          const row = legacy[offset]!;
          const version = BigInt(row.writer_position);
          if (action.op !== 'index' || version <= BigInt(row.source_position ?? '0')) throw pending;
          expected.set(action.id, subjectRelayIntent({ ...action, version }));
        }
      }
      const directReceipts: string[] = [];
      for (const row of dispatched) {
        if (row.relay_receipt !== null && !row.needs_rank_readback) {
          directReceipts.push(row.original_id);
          continue;
        }
        if (row.relay_intent === null) {
          if (row.relay_receipt !== null) {
            const { op, version, bulk } = JSON.parse(row.relay_receipt);
            if (op !== 'index' || typeof version !== 'string' || !/^[1-9]\d{0,15}$/.test(version)) throw pending;
            validateIndexWriteReceipt(bulk, options.index, [{ op, id: row.original_id, version: BigInt(version) }]);
            expected.set(row.original_id, version);
          }
          continue;
        }
        const unconfirmedDelete = row.relay_receipt === null && /^[1-9]\d{0,15}:delete$/.test(row.relay_intent);
        if (!unconfirmedDelete && !/^[1-9]\d{0,15}:[a-f0-9]{64}$/.test(row.relay_intent)) throw pending;
        expected.set(row.original_id, row.relay_intent);
      }
      let visibility: Awaited<ReturnType<typeof proveSubjectRelayDispatch>> | undefined;
      let proofFailure: { error: unknown } | undefined;
      if (expected.size) {
        try {
          visibility = await proveSubjectRelayDispatch(options.search, options.index, expected);
        } catch (error) {
          if (!directReceipts.length) throw error;
          // All hits from the failed read are unusable, but independent bulk receipts still supply evidence.
          proofFailure = { error };
        }
      }
      const proven = new Map<string, VisibleRelayAction>();
      for (const { relay_receipt, needs_rank_readback: _rankReadback, ...row } of dispatched) {
        const action = visibility?.actions.get(row.original_id);
        if (action) proven.set(row.original_id, { row, retained: relay_receipt, action });
      }
      return {
        proven,
        missingIds: visibility?.missingIds ?? [],
        unconfirmedDeleteIds: visibility?.unconfirmedDeleteIds ?? [],
        directReceipts,
        proofFailure,
      };
    };
    const settleRelay = async (
      ownToken: string | null,
      evidence: RecoveryEvidence = 'all',
      submitted: readonly IndexAction[] = [],
      retain?: (tx: CommandTransaction, completion: IdentityNativeReceipt) => Promise<void>,
    ) => {
      const ownActions = new Map(submitted.map((action) => [action.id, action]));
      const { proven, missingIds, unconfirmedDeleteIds, directReceipts, proofFailure } = ownToken
        ? {
            proven: new Map<string, VisibleRelayAction>(),
            missingIds: [],
            unconfirmedDeleteIds: [],
            directReceipts: [],
            proofFailure: undefined,
          }
        : await recoverVisibleActions(evidence);
      const pendingProof =
        missingIds.length || unconfirmedDeleteIds.length
          ? new SubjectRelayProofPending(
              missingIds.length
                ? 'Search relay original dispatch is not visible'
                : 'Search relay original delete lacks its native acknowledgement',
              missingIds,
            )
          : null;
      if (pendingProof && !proven.size && !directReceipts.length) throw pendingProof;
      const settlementIds = proofFailure ? directReceipts : ids;
      // First prove the original allocation is still addressed by the retained write alias.
      await checkAllocation();
      const result = await runCommand(options.pool, commandOptions, async (tx, context) => {
        const completion = await native(tx, context.transactionId);
        const target = await tx.query(gateSql.sql, [
          partition,
          options.index,
          options.consumer,
          incarnation,
          completion.epoch,
          writeAlias,
        ]);
        if (target.rowCount !== 1) {
          if (ownToken) throw unavailable('Search relay lost its native writer gate');
          return noEffect(false);
        }
        await retain?.(tx, completion);
        const { rows } = await tx.query<RelayDispatch & { relay_receipt: string | null }>(
          `SELECT original_id::text,owner_epoch,writer_token::text,writer_transaction_id::text,
                  writer_position::text,relay_intent,source_position::text,relay_receipt,relay_rejected_action
           FROM search.identity_writer
           WHERE partition_no=$1 AND physical_target=$2 AND incarnation=$3 AND owner_epoch=$4
             AND original_id=ANY($5::uuid[]) AND dispatch_state='dispatched' AND writer_token IS NOT NULL
             AND ($6::uuid IS NULL OR writer_token=$6)
             AND (relay_rejected_action IS NULL OR relay_rejected_action::jsonb->>'rejected'='${subjectRelayRetryState}')
             AND (relay_receipt IS NOT NULL OR original_id=ANY($7::uuid[]))
             AND NOT (original_id=ANY($8::uuid[]))
           ORDER BY original_id FOR UPDATE`,
          [
            partition,
            options.index,
            incarnation,
            completion.epoch,
            settlementIds,
            ownToken,
            [...proven.keys()],
            missingIds,
          ],
        );
        if (ownToken && rows.length !== ids.length) throw unavailable('Search relay lost its original bulk receipt');
        if (!rows.length) return noEffect(false);
        const attempts = new Map<string, { txId: string; position: string; version: string; ids: string[] }>();
        const actions: IndexAction[] = [];
        const recoveredRetries: { id: string; action: string }[] = [];
        for (const { relay_receipt: retained, ...row } of rows) {
          const proof = proven.get(row.original_id);
          if (proof && (proof.retained !== retained || !isDeepStrictEqual(row, proof.row)))
            throw unavailable('Search relay dispatch changed after visibility proof');
          let action = ownActions.get(row.original_id) ?? proof?.action;
          let version: string;
          if (retained !== null) {
            const { op, version: received, bulk } = JSON.parse(retained);
            if (
              (op !== 'index' && op !== 'delete') ||
              typeof received !== 'string' ||
              !/^[1-9]\d{0,15}$/.test(received)
            )
              throw unavailable('Search relay receipt has an invalid action');
            version = received;
            if (op === 'delete') action = { op: 'delete', id: row.original_id, version: BigInt(version) };
            if (
              action &&
              (action.op !== op ||
                action.version !== BigInt(version) ||
                (row.relay_intent !== null && subjectRelayIntent(action) !== row.relay_intent))
            )
              throw unavailable('Search relay receipt conflicts with its visible action');
            validateIndexWriteReceipt(bulk, options.index, [{ op, id: row.original_id, version: BigInt(version) }]);
          } else {
            if (!proof) throw unavailable('Search relay dispatch lacks visibility proof');
            version = String(proof.action.version);
            if (row.relay_rejected_action !== null)
              recoveredRetries.push({ id: row.original_id, action: row.relay_rejected_action });
          }
          if (action) actions.push(action);
          const source = BigInt(version);
          if (source < BigInt(row.writer_position) || source >= completion.position)
            throw unavailable('Search relay dispatch has an invalid Source version');
          const previous = attempts.get(row.writer_token);
          if (previous) {
            if (
              previous.txId !== row.writer_transaction_id ||
              previous.position !== row.writer_position ||
              previous.version !== version
            )
              throw unavailable('Search relay receipt conflicts with its original batch');
            previous.ids.push(row.original_id);
          } else {
            attempts.set(row.writer_token, {
              txId: row.writer_transaction_id,
              position: row.writer_position,
              version,
              ids: [row.original_id],
            });
          }
        }
        if (recoveredRetries.length) {
          // Only an exact visibility proof can release a retained retry without a positive bulk receipt.
          const cleared = await tx.query(
            `UPDATE search.identity_writer AS w SET relay_rejected_action=NULL
             FROM unnest($5::uuid[],$6::text[]) AS proved(id,action)
             WHERE (w.partition_no,w.physical_target,w.incarnation,w.owner_epoch)=($1,$2,$3,$4)
               AND w.original_id=proved.id AND w.relay_rejected_action=proved.action`,
            [
              partition,
              options.index,
              incarnation,
              completion.epoch,
              recoveredRetries.map(({ id }) => id),
              recoveredRetries.map(({ action }) => action),
            ],
          );
          if (cleared.rowCount !== recoveredRetries.length)
            throw unavailable('Search relay retry changed before settlement');
        }
        for (const [writer, attempt] of attempts) {
          const settled = await tx.query(settle.sql, [
            partition,
            options.index,
            incarnation,
            completion.epoch,
            writer,
            attempt.txId,
            attempt.position,
            attempt.ids,
            completion.transactionId,
            String(completion.position),
            attempt.version,
          ]);
          if (settled.rowCount !== attempt.ids.length)
            throw unavailable('Search relay dispatch changed before settlement');
        }
        await retainTypeCollectionRankActions(
          tx,
          options.index,
          incarnation,
          completion.epoch,
          actions,
          actions.length !== rows.length,
        );
        return { value: true, events: changed() };
      });
      // Record exact effects before requesting a replay, but keep batch completion behind the unresolved IDs.
      if (proofFailure) throw proofFailure.error;
      if (pendingProof) throw pendingProof;
      return result.value;
    };

    async function recoverRelay(evidence: RecoveryEvidence = 'all') {
      try {
        return await settleRelay(null, evidence);
      } catch (error) {
        if (error instanceof TypeCollectionRankReadbackRequired) return settleRelay(null, evidence);
        if (
          evidence === 'confirmed' ||
          !(error instanceof SubjectRelayProofPending) ||
          !error.missingIds?.length ||
          !(await retryReceiptlessIndex(error.missingIds))
        )
          throw error;
        return settleRelay(null, evidence);
      }
    }

    return { checkAllocation, resolveReady, recoverReady, retryRejected, settleRelay, recoverRelay, submit };
  }

  const guard: SearchWriterNativeCustody &
    SearchWriterPublicationGuard & {
      write(
        partition: number,
        input: readonly string[],
        obligation: bigint,
        request?: Readonly<{ input: SupersededSearchRepair; context: PublicFilterConsumerContext }> | 'inventory',
        bookSource?: BookIndexSourceAdmission,
        observation?: SubjectBirthObservation,
      ): Promise<void>;
    } = {
    ...publication,
    async recoverInventory(partition, input, epoch, position, context) {
      const ids = keys(partition, input);
      const pending = await withReadTransaction(
        options.pool,
        (tx) =>
          inventoryWriters.run(tx, {
            partition_no: partition,
            physical_target: options.index,
            consumer: options.consumer,
            epoch,
            position: position.toString(),
            ids,
          }),
        context.deadline,
      );
      if (!pending.length) return 0;
      publicationDeadline(context);
      // The probe never grants custody. Use ordinary relay enrollment so a
      // lost commit can resume with the existing age, token and dispatch guards.
      const originals = pending.map(({ id }) => {
        if (!id) throw unavailable('Missing inventory original');
        return id;
      });
      await guard.write(partition, originals, position, 'inventory');
      return originals.length;
    },
    async recoverRelayDispatch(partition, input, context) {
      const ids = keys(partition, input);
      // Settle retained receipts before an original that still needs a transport attempt.
      const original = await withReadTransaction(
        options.pool,
        async (tx) =>
          (
            await tx.query<{ original_id: string; rejected: boolean; ready: boolean }>(
              `SELECT original_id,
               COALESCE(relay_rejected_action::jsonb->>'rejected'='http_request',false) AS rejected,
               COALESCE(relay_rejected_action::jsonb->>'rejected'='${subjectRelayReadyState}',false) AS ready
           FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2
             AND original_id=ANY($3::uuid[]) AND dispatch_state='dispatched' AND writer_token IS NOT NULL
             AND (relay_intent IS NOT NULL OR relay_receipt IS NOT NULL)
           ORDER BY (relay_receipt IS NULL), rejected DESC, ready DESC, original_id LIMIT 1`,
              [partition, options.index, ids],
            )
          ).rows[0],
      );
      if (!original) return false;
      const target = await readSearchWriterPhysicalTarget(options.search, options.index);
      const custody = relayCustody(
        { maintenance: true, partition, deadline: context.deadline },
        [original.original_id],
        target,
      );
      if (original.ready && (await custody.recoverReady(0n)) === 'cancelled') return true;
      if (original.rejected) await custody.retryRejected();
      try {
        return await custody.recoverRelay('withoutLegacy');
      } catch (error) {
        if (error instanceof SubjectRelayProofPending) return false;
        throw error;
      }
    },
    fenceOriginal: (job, original) =>
      fenceSearchIdentityWriter(options.pool, { job, original, index: options.index, search: options.search }),
    async observeIdentityPreparation(tx, job, original, allocation) {
      const command = currentCommand(tx);
      if (currentCommandResources(tx).pool !== options.pool || command.partition !== subjectPartition(original))
        throw unavailable('Search writer preparation requires the original home and Pool');
      await identityEpochStore().admitHomeEffect(tx, { kind: 'structural', job, original });
      const receipt = await native(tx, command.transactionId);
      await publicationAdmission(tx);
      const target = await gate(tx, receipt, allocation.incarnation, allocation.writeAlias);
      const row = (
        await tx.query<{ incarnation: string; owner_epoch: number; closed_transaction_id: string | null }>(
          lockOriginalWriterSql,
          [receipt.partition, options.index, original],
        )
      ).rows[0];
      if (!/^(0|[1-9][0-9]*)$/.test(target.enrollment_generation) || !/^(0|[1-9][0-9]*)$/.test(target.fence_generation))
        throw unavailable('Search writer preparation has invalid gate generations');
      if (row && (row.owner_epoch !== receipt.epoch || row.incarnation !== allocation.incarnation))
        throw unavailable('Search writer preparation requires original owner handoff');
      return {
        enrollmentGeneration: target.enrollment_generation,
        fenceGeneration: target.fence_generation,
        close: row?.closed_transaction_id ?? null,
      };
    },
    async prepareIdentityAction(tx, job, original, planId, admission, canonical) {
      const command = currentCommand(tx);
      if (currentCommandResources(tx).pool !== options.pool || command.partition !== subjectPartition(original))
        throw unavailable('Search writer preparation requires the original home and Pool');
      await identityEpochStore().admitHomeEffect(tx, { kind: 'structural', job, original });
      const close = await native(tx, command.transactionId);
      if (canonical) await canonical.compare(tx, close);
      // The durable plan and the target witness move together under the exclusive
      // admission lock. A publication waiter with an earlier snapshot must retry.
      await tx.query(lockPublicationFence, [options.index]);
      await advanceWriterPublicationAdmission(tx, options.index);
      if ((await tx.query(readPublicationFence, [options.index])).rowCount)
        throw unavailable('Search generation is fenced for native publication');
      const target = (
        await tx.query(gateSql.sql, [
          close.partition,
          options.index,
          options.consumer,
          admission.incarnation,
          close.epoch,
          admission.writeAlias,
        ])
      ).rows[0];
      if (
        !target ||
        target.closed_token ||
        BigInt(target.fence_generation) !== admission.fenceGeneration ||
        BigInt(target.enrollment_generation) < admission.enrollmentGeneration
      )
        throw unavailable('Search generation changed before the original writer closed');
      const before = (
        await tx.query<{
          incarnation: string;
          owner_epoch: number;
          writer_token: string | null;
          dispatch_state: string;
          source_position: string | null;
          visible_transaction_id: string | null;
          visible_position: string | null;
          visible_as_observation: boolean;
          closed_job: string | null;
          closed_epoch: string | null;
          closed_transaction_id: string | null;
          repair_locator: string | null;
        }>(lockSearchIdentityOriginalSql, [close.partition, options.index, original])
      ).rows[0];
      if (
        (before?.closed_transaction_id ?? null) !== admission.close ||
        (before && (before.incarnation !== admission.incarnation || before.owner_epoch !== close.epoch))
      )
        throw unavailable('Search original close or owner changed after admission');
      if (before?.writer_token || (before && !['settled', 'cancelled'].includes(before.dispatch_state)))
        throw unavailable('Search original requires settlement of its outstanding writer');
      if (before?.source_position != null && BigInt(before.source_position) >= close.position)
        throw unavailable('Search original writer version exceeds its native close component');
      if (before?.visible_position != null && BigInt(before.visible_position) >= close.position)
        throw unavailable('Search original visibility is newer than its native close');
      const firstAbsence =
        !before ||
        (before.dispatch_state === 'cancelled' &&
          before.visible_transaction_id === null &&
          before.source_position === null &&
          before.closed_job === null);
      let previousPlan: string | null = null;
      if (before?.closed_job) {
        if (
          before.closed_job === job.jobId ||
          !before.closed_epoch ||
          !before.repair_locator ||
          !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(before.repair_locator)
        )
          throw unavailable('Search writer needs the exact previous closed plan for handoff');
        const previousJob = { jobId: before.closed_job, epoch: BigInt(before.closed_epoch) };
        previousPlan =
          (
            await tx.query<{ plan_id: string }>(readSearchIdentityPredecessorSql, [
              close.partition,
              options.index,
              original,
              before.repair_locator,
              before.closed_job,
              before.closed_epoch,
              before.closed_transaction_id,
              identityJobPartition(previousJob),
              close.epoch,
            ])
          ).rows[0]?.plan_id ?? null;
        if (!previousPlan) throw unavailable('Previous Search original has no published and released writer handoff');
      }
      const previousVisible = before ? writerVisibility(close.partition, before) : null;
      if (!firstAbsence && !previousVisible)
        throw unavailable('Search original prior visibility requires retained writer custody');
      if (close.position > BigInt(Number.MAX_SAFE_INTEGER))
        throw unavailable('Search writer close cannot be represented as an external version');
      const document = canonical?.document;
      if (document && (document.id !== original || document.partition !== close.partition))
        throw unavailable('Canonical Search document does not belong to its original');
      const action: IndexAction = document
        ? { op: 'index', id: original, version: close.position, document }
        : { op: 'delete', id: original, version: close.position };
      const body = repairEncode(action);
      const prepared = await tx.query(prepareSearchIdentityOriginalSql, [
        close.partition,
        options.index,
        original,
        admission.incarnation,
        close.epoch,
        job.jobId,
        String(job.epoch),
        close.transactionId,
        String(close.position),
        planId,
        body,
        admission.close,
      ]);
      if (prepared.rowCount !== 1) throw unavailable('Search original changed while retaining its action');
      return {
        close,
        physicalGeneration: generation,
        firstAbsence,
        previousPlan,
        previousVisible,
        enrollmentGeneration: BigInt(target.enrollment_generation),
        fenceGeneration: BigInt(target.fence_generation),
        actionDigest: createHash('sha256').update(body).digest('hex'),
      };
    },
    async dispatchIdentityAction(tx, job, source, token) {
      const own = await identityActionFence(tx, job, source);
      const written = await tx.query(dispatchSearchIdentityOriginalSql, [
        own.partition,
        options.index,
        source.documentId,
        source.locator.planId,
        token,
        own.transactionId,
        String(own.position),
      ]);
      if (written.rowCount !== 1) throw unavailable('Search writer action is already dispatched or changed');
      return own;
    },
    async settleIdentityAction(tx, job, source, token, dispatch, action, bulk) {
      const own = await identityActionFence(tx, job, source);
      const written = await tx.query(settle.sql, [
        own.partition,
        options.index,
        source.incarnation,
        dispatch.epoch,
        token,
        dispatch.transactionId,
        String(dispatch.position),
        [source.documentId],
        own.transactionId,
        String(own.position),
        String(action.version),
      ]);
      if (written.rowCount !== 1) throw unavailable('Search writer lost original dispatch at settlement');
      const receipt: SearchRepairWriterReceipt = {
        locator: source.locator.planId,
        subject: source.documentId,
        partition: own.partition,
        epoch: own.epoch,
        incarnation: source.incarnation,
        writeAlias: source.writeAlias,
        consumer: options.consumer,
        action,
        enrollment: dispatch,
        completion: own,
        native: { evidence: { kind: 'bulk', bulk } },
      };
      const value = repairEncode(receipt);
      const bytes = Buffer.byteLength(value);
      if (bytes > 1048576) throw unavailable('Search writer receipt exceeds retained custody');
      const saved = await tx.query(retainSearchIdentityWriterReceiptSql, [
        own.partition,
        options.index,
        source.documentId,
        source.locator.planId,
        value,
      ]);
      if (saved.rowCount !== 1) throw unavailable('Search writer lost its original bulk receipt');
      await retainTypeCollectionRankActions(tx, options.index, source.incarnation, own.epoch, [action]);
      return bytes;
    },
    adoptGenerationPublicationBarrier: inspect,
    async closeGeneration(partition) {
      const { incarnation, writeAlias } = await readSearchWriterPhysicalTarget(options.search, options.index);
      const token = crypto.randomUUID();
      const closed = await runCommand(options.pool, { maintenance: true, partition }, async (tx, context) => {
        const receipt = await native(tx, context.transactionId);
        await lockWriterPublicationAdmission(tx, options.index);
        const row = await gate(tx, receipt, incarnation, writeAlias);
        if (row.closed_token) return noEffect(row.closed_token);
        if ((await tx.query(readSearchIdentityHomePendingSql, [partition, options.index])).rowCount)
          throw unavailable('Pending Search identity plans still hold the generation open');
        await tx.query(
          `UPDATE search.identity_writer_gate SET closed_token=$3,closed_transaction_id=$4,
          closed_position=$5,fence_generation=fence_generation+1 WHERE partition_no=$1 AND physical_target=$2`,
          [partition, options.index, token, receipt.transactionId, receipt.position.toString()],
        );
        return { value: token, events: changed() };
      });
      return inspect({ partition, token: closed.value });
    },
    async readRetainedCopies(value, after) {
      locator(value, after);
      return withReadTransaction(options.pool, async (tx) => {
        const target = await retained(tx, value);
        const frontier = after === null ? '' : 'AND original_id>$3::uuid';
        const parameters = after === null ? [value.partition, options.index] : [value.partition, options.index, after];
        const rows = (
          await tx.query<CopyRow>(
            `SELECT original_id::text,source_position,visible_transaction_id,
          visible_position,visible_as_observation,writer_transaction_id,writer_position,reservation_origin,writer_token,dispatch_state,owner_epoch,incarnation
          FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2
          ${frontier} ORDER BY original_id LIMIT 100`,
            parameters,
          )
        ).rows;
        return {
          copies: rows.map((row) => decodeCopy(value.partition, row, target)),
          next: rows.length === 100 ? rows.at(-1)!.original_id : null,
        };
      });
    },
    async readRetainedCopy(value, original, deadline) {
      locator(value, original);
      return withReadTransaction(
        options.pool,
        async (tx) => {
          const row = (
            await tx.query<{ gate_incarnation: string; gate_epoch: number } & (CopyRow | { original_id: null })>(
              readRetainedWriterCopySql,
              [value.partition, options.index, value.token, options.consumer, original],
            )
          ).rows[0];
          if (!row) throw unavailable('Search publication barrier is missing, moved or foreign');
          if (row.original_id === null) return null;
          return decodeCopy(value.partition, row, { owner_epoch: row.gate_epoch, incarnation: row.gate_incarnation });
        },
        deadline,
      );
    },
    async recoverInterrupted(value, after) {
      locator(value, after);
      const result = await runCommand(
        options.pool,
        { maintenance: true, partition: value.partition },
        async (tx, context) => {
          const receipt = await native(tx, context.transactionId);
          const target = await retained(tx, value);
          await gate(tx, receipt, target.incarnation, target.write_alias);
          const frontier = after === null ? '' : 'AND original_id>$3::uuid';
          const parameters =
            after === null ? [value.partition, options.index] : [value.partition, options.index, after];
          const rows = (
            await tx.query<CopyRow>(
              `SELECT original_id::text,dispatch_state,owner_epoch,incarnation FROM search.identity_writer
          WHERE partition_no=$1 AND physical_target=$2 AND writer_token IS NOT NULL
          ${frontier} ORDER BY original_id LIMIT 100 FOR UPDATE`,
              parameters,
            )
          ).rows;
          if (rows.some((row) => row.owner_epoch !== target.owner_epoch || row.incarnation !== target.incarnation))
            throw unavailable('Interrupted Search writer requires native handoff custody');
          const revocable = rows.filter((row) => row.dispatch_state === 'enrolled').map((row) => row.original_id);
          if (revocable.length)
            await tx.query(
              `UPDATE search.identity_writer SET writer_token=NULL,dispatch_state='cancelled',
          settled_transaction_id=$4,settled_position=$5 WHERE partition_no=$1 AND physical_target=$2
          AND original_id=ANY($3::uuid[]) AND dispatch_state='enrolled'`,
              [value.partition, options.index, revocable, receipt.transactionId, receipt.position.toString()],
            );
          const progress = {
            examined: rows.length,
            revoked: revocable.length,
            uncertain: rows.length - revocable.length,
            next: rows.length === 100 ? rows.at(-1)!.original_id : null,
          };
          return revocable.length ? { value: progress, events: changed() } : noEffect(progress);
        },
      );
      return result.value;
    },
    async repair(subject, obligation, repairLocator, context) {
      if (!repairLocator || repairLocator.length > 8192 || obligation < 0n)
        throw new TypeError('Repair requires its retained native step and own-home Source obligation');
      const partition = subjectPartition(subject);
      keys(partition, [subject]);
      const commandOptions = { maintenance: true as const, partition, deadline: context.deadline };
      const physical = await readSearchWriterPhysicalTarget(options.search, options.index);
      type RepairRow = {
        repair_locator: string | null;
        repair_action: string | null;
        repair_receipt: string | null;
        writer_token: string | null;
        writer_transaction_id: string;
        writer_position: string;
        owner_epoch: number;
        incarnation: string;
        dispatch_state: string;
        closed_job: string | null;
      };
      const readWriter = async () =>
        (
          await options.pool.query<RepairRow>(
            `SELECT repair_locator,repair_action,repair_receipt,writer_token,writer_transaction_id,
        writer_position,owner_epoch,incarnation,dispatch_state,closed_job FROM search.identity_writer
        WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
            [partition, options.index, subject],
          )
        ).rows[0];
      let row = await readWriter();
      if (row?.repair_locator !== repairLocator) {
        // Ordinary current Source, counts and serializer; never splice a stale engine document.
        const { snapshot } = await indexObservation(partition, [subject]);
        const subjects = validateIndexObservation(snapshot, partition, [subject], obligation);
        const sourceSubject = subjects.get(subject);
        const counts =
          sourceSubject?.visibility === 'visible' && sourceSubject.redirect === null
            ? await options.listing.read(partition, [subject])
            : undefined;
        const actions = await prepareBoundedSortKeys(
          options.search,
          options.index,
          documentActions(snapshot, [subject], counts),
        );
        const action = actions[0];
        if (!action || action.version < obligation || action.version > BigInt(Number.MAX_SAFE_INTEGER))
          throw unavailable('Repair Source version is not an ordinary exact native version');
        const encoded = repairEncode(action);
        if (Buffer.byteLength(encoded) > 1048576) throw unavailable('Repair action exceeds native custody');
        const token = crypto.randomUUID();
        await runCommand(options.pool, commandOptions, async (tx, command) => {
          const receipt = await native(tx, command.transactionId);
          await publicationAdmission(tx);
          const target = await gate(tx, receipt, physical.incarnation, physical.writeAlias);
          if (target.closed_token) throw unavailable('Search generation is closed to repair enrollment');
          const enrolled = await tx.query(enroll.sql, [
            partition,
            options.index,
            physical.incarnation,
            receipt.epoch,
            token,
            receipt.transactionId,
            receipt.position.toString(),
            [subject],
            false,
          ]);
          if (enrolled.rowCount !== 1) throw unavailable('Repair writer is pending or structurally fenced');
          await tx.query(
            `UPDATE search.identity_writer SET repair_locator=$4,repair_action=$5,repair_receipt=NULL
            WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3`,
            [partition, options.index, subject, repairLocator, encoded],
          );
          await tx.query(
            `UPDATE search.identity_writer_gate SET enrollment_generation=enrollment_generation+1
            WHERE partition_no=$1 AND physical_target=$2`,
            [partition, options.index],
          );
          return { value: null, events: changed() };
        });
        row = await readWriter();
      }
      if (
        !row ||
        row.repair_locator !== repairLocator ||
        !row.repair_action ||
        row.closed_job ||
        row.incarnation !== physical.incarnation
      )
        throw unavailable('Retained repair writer changed');
      if (row.dispatch_state === 'settled' && row.writer_token === null && row.repair_receipt)
        return decodeSearchRepairWriterReceipt(row.repair_receipt);
      if (!row.writer_token || !['enrolled', 'dispatched'].includes(row.dispatch_state))
        throw unavailable('Repair writer was cancelled or lost');
      const action = JSON.parse(row.repair_action, (_key, item) =>
        item && typeof item === 'object' && Object.keys(item).length === 1 && typeof item.nativeBigint === 'string'
          ? BigInt(item.nativeBigint)
          : item,
      ) as IndexAction;
      const token = row.writer_token;
      const enrollment: IdentityNativeReceipt = {
        partition,
        epoch: row.owner_epoch,
        transactionId: row.writer_transaction_id,
        position: BigInt(row.writer_position),
      };
      let evidence: unknown;
      if (row.dispatch_state === 'enrolled') {
        await runCommand(options.pool, commandOptions, async (tx, command) => {
          const receipt = await native(tx, command.transactionId);
          if (receipt.epoch !== enrollment.epoch) throw unavailable('Repair owner moved before dispatch');
          await gate(tx, receipt, physical.incarnation, physical.writeAlias);
          const dispatched = await tx.query(dispatchSql.sql, [
            partition,
            options.index,
            physical.incarnation,
            receipt.epoch,
            token,
            [subject],
          ]);
          if (dispatched.rowCount !== 1) throw unavailable('Repair dispatch was revoked');
          return { value: null, events: changed() };
        });
        let bulk: unknown;
        const transport: OpenSearch = {
          ...options.search,
          async bulk(lines, opts) {
            const response = await options.search.bulk(lines, opts);
            bulk = response;
            return response as never;
          },
        };
        // A throw after this boundary retains dispatched custody. No finally releases uncertainty.
        await writeIndexActions(transport, options.index, [action], {
          rejectConflicts: true,
          writeAlias: physical.writeAlias,
        });
        evidence = { kind: 'bulk', bulk };
      } else {
        if (action.op === 'delete') throw unavailable('An uncertain delete has no exact native item receipt');
        let current: {
          status: number;
          body: { _version?: number; _source?: unknown; _id?: string; _index?: string; found?: boolean };
        };
        try {
          current = await options.search.request('GET', `/${options.index}/_doc/${subject}`);
        } catch (error) {
          if (!(error instanceof OpenSearchError) || error.status !== 404) throw error;
          current = { status: 404, body: {} };
        }
        if (
          current.status !== 404 &&
          (current.status !== 200 ||
            current.body._id !== subject ||
            current.body._index !== options.index ||
            current.body.found !== true ||
            !Number.isSafeInteger(current.body._version))
        )
          throw unavailable('Repair response recovery has no current native winner');
        const version = current.status === 404 ? null : BigInt(current.body._version!);
        if (version === null || version < action.version) {
          // Absence authorizes only replay of the retained external-version action. A newer native
          // delete tombstone still rejects it; absence itself is never a successful item receipt.
          let bulk: unknown;
          const transport: OpenSearch = {
            ...options.search,
            async bulk(lines, opts) {
              const response = await options.search.bulk(lines, opts);
              bulk = response;
              return response as never;
            },
          };
          await writeIndexActions(transport, options.index, [action], {
            rejectConflicts: true,
            writeAlias: physical.writeAlias,
          });
          evidence = { kind: 'bulk', bulk };
        } else {
          if (version !== action.version || !isDeepStrictEqual(current.body._source, action.document))
            throw unavailable('Uncertain repair has a different current winner');
          const refreshed = await options.search.request('POST', `/${options.index}/_refresh`);
          validateRefreshResponse(refreshed.status, refreshed.body);
          evidence = { kind: 'recovered', current: current.body, refresh: refreshed.body };
        }
      }
      const winner = await readSearchRepairWinner(options.search, options.index, action);
      const finalPhysical = await readSearchWriterPhysicalTarget(options.search, options.index);
      if (!isDeepStrictEqual(finalPhysical, physical)) throw unavailable('Repair allocation changed after dispatch');
      const completed = await runCommand(options.pool, commandOptions, async (tx, command) => {
        const completion = await native(tx, command.transactionId);
        if (completion.epoch !== enrollment.epoch) throw unavailable('Repair owner moved before final fence');
        const target = await gate(tx, completion, physical.incarnation, physical.writeAlias);
        if (target.closed_token) throw unavailable('Repair generation closed before final fence');
        const receipt: SearchRepairWriterReceipt = {
          locator: repairLocator,
          subject,
          partition,
          epoch: enrollment.epoch,
          incarnation: physical.incarnation,
          writeAlias: physical.writeAlias,
          consumer: options.consumer,
          action,
          enrollment,
          completion,
          native: { evidence, winner },
        };
        const settled = await tx.query(settle.sql, [
          partition,
          options.index,
          physical.incarnation,
          enrollment.epoch,
          token,
          enrollment.transactionId,
          enrollment.position.toString(),
          [subject],
          completion.transactionId,
          completion.position.toString(),
          action.version.toString(),
        ]);
        if (settled.rowCount !== 1) throw unavailable('Repair writer changed at final fence');
        await retainTypeCollectionRankActions(tx, options.index, physical.incarnation, completion.epoch, [action]);
        await tx.query(
          `UPDATE search.identity_writer SET repair_receipt=$4
          WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3 AND repair_locator=$5`,
          [partition, options.index, subject, repairEncode(receipt), repairLocator],
        );
        return { value: receipt, events: changed() };
      });
      return completed.value;
    },
    async renewPublicationRepair(input, context) {
      const { receipt, writer } = input;
      const inspected = inspectSearchRepairWriter(options.index, receipt, writer);
      if (!inspected || !('superseded' in inspected)) throw unavailable('Search publication writer is not superseded');
      await guard.write(receipt.partition, [receipt.subject], BigInt(writer.settled_position!), { input, context });
    },
    async writeBornSubject(partition, id, obligation, observation) {
      if (!options.recoverRelayEnrollment || !options.source.readBookIndexCohort)
        return guard.write(partition, [id], obligation);
      const source = admitBookIndexSource(partition, id);
      try {
        await guard.write(partition, [id], obligation, undefined, source, observation);
      } finally {
        source.skip();
      }
    },
    async write(
      partition,
      input,
      obligation,
      request?: Readonly<{ input: SupersededSearchRepair; context: PublicFilterConsumerContext }> | 'inventory',
      bookSource?: BookIndexSourceAdmission,
      observation?: SubjectBirthObservation,
    ) {
      if (typeof obligation !== 'bigint' || obligation < 0n)
        throw new TypeError('Search writer requires a native nonnegative obligation');
      const ids = keys(partition, input);
      const renewal = request === 'inventory' ? undefined : request;
      const relay = (options.recoverRelayEnrollment === true || request === 'inventory') && !renewal;
      const born = bookSource !== undefined && relay && ids.length === 1;
      const observed = born ? claimSubjectBirth(guard, partition, ids[0]!, obligation, observation) : undefined;
      // No writer is enrolled and no PostgreSQL session is held during this physical lookup.
      const { incarnation, writeAlias } = await (relay
        ? awaitRelayTransport(options.pool, born ? readBirthAllocation : readAllocation)
        : readAllocation());
      const token = crypto.randomUUID();
      const commandOptions = {
        maintenance: true as const,
        partition,
        ...(renewal && { deadline: renewal.context.deadline }),
      };
      const publicationFenced = unavailable('Search generation is fenced for native publication');
      const generationClosed = unavailable('Search generation is closed to writer enrollment');
      const enrollWriter = () =>
        runCommand(options.pool, commandOptions, async (tx, context) => {
          const receipt = await native(tx, context.transactionId);
          await publicationAdmission(tx, publicationFenced);
          const target = await gate(tx, receipt, incarnation, writeAlias, !renewal);
          if (target.closed_token) throw generationClosed;
          if (renewal) {
            const { receipt: original, writer } = renewal.input;
            // Re-read the same locked row projection that raised the original settlement challenge.
            const [current] = await repairWriters.run(tx, {
              subjects: [{ partition_no: partition, original_id: original.subject }],
              physical_target: options.index,
            });
            if (
              !isDeepStrictEqual(current, writer) ||
              BigInt(writer.settled_position!) >= receipt.position ||
              original.consumer !== options.consumer ||
              original.incarnation !== incarnation ||
              original.writeAlias !== writeAlias
            )
              throw unavailable('Superseding Search writer changed before repair enrollment');
          }
          await tx.query(
            `UPDATE search.identity_writer_gate SET enrollment_generation=enrollment_generation+1
             WHERE partition_no=$1 AND physical_target=$2`,
            [partition, options.index],
          );
          const result = await tx.query(enroll.sql, [
            partition,
            options.index,
            incarnation,
            receipt.epoch,
            token,
            receipt.transactionId,
            receipt.position.toString(),
            ids,
            // Dispatch and replacement use the same native row. The old token can no longer dispatch.
            relay,
          ]);
          if (result.rowCount !== ids.length) throw pending;
          return { value: receipt, events: changed() };
        });
      const { checkAllocation, resolveReady, recoverReady, retryRejected, settleRelay, recoverRelay, submit } =
        relayCustody(commandOptions, ids, {
          incarnation,
          writeAlias,
        });
      const initial =
        born && !options.retainRelayReady
          ? await enrollSubjectBirth(options.pool, partition, {
              target: options.index,
              consumer: options.consumer,
              incarnation,
              alias: writeAlias,
              original: ids[0]!,
              token,
              ...(observed && { observation: observed }),
            })
          : undefined;
      const enrollment =
        initial ??
        (await enrollWriter().catch(async (error) => {
          if (!relay || (error !== pending && error !== publicationFenced && error !== generationClosed)) throw error;
          const readiness = await recoverReady(obligation);
          const rejection = !readiness && error === pending ? await retryRejected(obligation) : undefined;
          const recovered = await recoverRelay();
          if (readiness === 'claimed' && recovered && ids.length === 1 && error === pending) return undefined;
          if ((readiness !== 'cancelled' && rejection !== 'cancelled' && !recovered) || error !== pending) throw error;
          // Keep the current batch behind a fresh Source apply after settling or cancelling the original.
          return enrollWriter();
        }));
      if (!enrollment) return;
      const receipt = enrollment.value;
      const cut = enrollmentCut(receipt);
      let mayCancel = true;
      let sourcePosition: bigint | null = null;
      let visibleActions: readonly IndexAction[] = [];
      let renewedEffect: { action: IndexAction; bulk: unknown } | undefined;
      const release = async () => {
        await runCommand(options.pool, commandOptions, async (tx, context) => {
          const completion = await native(tx, context.transactionId);
          if (completion.epoch !== receipt.epoch) throw unavailable('Search writer owner changed before custody');
          const custody = [
            partition,
            options.index,
            incarnation,
            receipt.epoch,
            token,
            receipt.transactionId,
            cut.toString(),
            ids,
            completion.transactionId,
            completion.position.toString(),
          ];
          // Only this live relay can know its transport was never invoked after the native dispatch commit.
          const result = relay
            ? await tx.query(
                `UPDATE search.identity_writer SET writer_token=NULL, relay_intent=NULL, dispatch_state='cancelled',
                   settled_transaction_id=$9, settled_position=$10
                 WHERE partition_no=$1 AND physical_target=$2 AND incarnation=$3 AND owner_epoch=$4
                   AND writer_token=$5 AND writer_transaction_id=$6 AND writer_position=$7
                   AND original_id=ANY($8::uuid[]) AND dispatch_state IN ('enrolled','dispatched')
                   AND relay_receipt IS NULL AND relay_rejected_action IS NULL`,
                custody,
              )
            : await tx.query(settle.sql, [...custody, sourcePosition?.toString() ?? null]);
          if (result.rowCount !== ids.length) throw unavailable('Search writer enrollment changed before custody');
          if (sourcePosition !== null)
            await retainTypeCollectionRankActions(tx, options.index, incarnation, completion.epoch, visibleActions);
          if (renewal && renewedEffect) {
            if ('through' in receipt) throw unavailable('Repair requires a command enrollment');
            const fresh: SearchRepairWriterReceipt = {
              ...renewal.input.receipt,
              action: renewedEffect.action,
              enrollment: receipt,
              completion,
              native: { evidence: { kind: 'bulk', bulk: renewedEffect.bulk } },
            };
            validateSearchRepairWriterEvidence(options.index, fresh, { allowReadbackRecovery: false });
            const retained = await tx.query(
              `UPDATE search.identity_writer SET repair_action=$4,repair_receipt=$5
               WHERE (partition_no,physical_target,original_id)=($1,$2,$3) AND repair_locator=$6`,
              [partition, options.index, fresh.subject, repairEncode(fresh.action), repairEncode(fresh), fresh.locator],
            );
            if (retained.rowCount !== 1)
              throw unavailable('Search publication writer lost its original repair locator');
          }
          return { value: null, events: changed() };
        });
      };
      try {
        const floor = cut > obligation ? cut : obligation;
        const { actions, position } = await prepareActions(
          partition,
          ids,
          floor,
          relay,
          bookSource,
          initial && birthAnalysis(incarnation, writeAlias),
        );
        const intents = relay ? actions.map(subjectRelayIntent) : null;
        const singleton = actions[0];
        const ready =
          relay && options.retainRelayReady && actions.length === 1 && singleton?.op === 'index'
            ? retainSubjectRelayReady(singleton)
            : null;
        if (ready) mayCancel = false;
        else await checkAllocation(initial !== undefined && born);
        const settleBook =
          !ready &&
          bookSource !== undefined &&
          actions.length === 1 &&
          singleton?.op === 'index' &&
          singleton.document.type === 'schema:Book';
        // A registered Subject creation need not still project a visible Book.
        // Retire an unsent reservation before re-entering the ordinary writer.
        if ('through' in receipt && !settleBook) {
          mayCancel = false;
          await release();
          return guard.write(partition, ids, obligation);
        }
        // Native CAS makes pre-dispatch recovery revoke a delayed continuation before external I/O.
        let settleBirth: SettleBookBirth | undefined;
        if (initial && settleBook && intents) {
          settleBirth = await dispatchBookBirth(options.pool, initial.admission, receipt, singleton, intents[0]!);
        } else {
          await runCommand(options.pool, commandOptions, async (tx, context) => {
            const dispatch = await native(tx, context.transactionId);
            if (dispatch.epoch !== receipt.epoch) throw unavailable('Search writer home changed before dispatch');
            await gate(tx, dispatch, incarnation, writeAlias);
            const parameters = [partition, options.index, incarnation, receipt.epoch, token, ids];
            const result = intents
              ? await tx.query(
                  `UPDATE search.identity_writer AS w
                     SET dispatch_state='dispatched',relay_intent=input.intent,relay_rejected_action=$10
                   FROM unnest($6::uuid[],$7::text[]) AS input(id,intent)
                   WHERE w.partition_no=$1 AND w.physical_target=$2 AND w.incarnation=$3 AND w.owner_epoch=$4
                     AND w.writer_token=$5 AND w.original_id=input.id AND w.dispatch_state='enrolled'
                     AND w.writer_transaction_id=$8 AND w.writer_position=$9
                   RETURNING w.original_id`,
                  [...parameters, intents, receipt.transactionId, String(cut), ready],
                )
              : await tx.query(dispatchSql.sql, parameters);
            if (result.rowCount !== ids.length) {
              mayCancel = false;
              throw unavailable('Search writer was revoked before dispatch');
            }
            return { value: null, events: changed() };
          });
        }
        if (ready) {
          const resolution = await resolveReady(
            {
              original_id: ids[0]!,
              owner_epoch: receipt.epoch,
              writer_token: token,
              writer_transaction_id: receipt.transactionId,
              writer_position: String(cut),
              relay_intent: intents![0]!,
              relay_rejected_action: ready,
            },
            obligation,
          );
          if (resolution.status !== 'claimed') throw pending;
        }
        // Other guarded writers transfer custody at native dispatch. The live relay transfers it at bulk.
        if (!relay) mayCancel = false;
        let bulk: unknown;
        const transport: OpenSearch =
          renewal || relay
            ? {
                ...options.search,
                async bulk(lines, opts) {
                  mayCancel = false;
                  const response = await options.search.bulk(lines, opts);
                  bulk = response;
                  return response as never;
                },
              }
            : options.search;
        if (intents) {
          const settled = await submit(
            token,
            { epoch: receipt.epoch, transactionId: receipt.transactionId, cut },
            actions,
            {
              transport,
              initialIntents: intents,
              onBirth: () => {
                mayCancel = false;
              },
              settleBook,
              ...(settleBirth && { settleBirth }),
            },
          );
          if (!settled) await settleRelay(token, 'all', actions);
          return;
        }
        await writeIndexActions(transport, options.index, actions, { rejectConflicts: true, writeAlias });
        await checkAllocation();
        sourcePosition = position;
        visibleActions = actions;
        if (renewal) renewedEffect = { action: actions[0]!, bulk };
      } catch (error) {
        // No engine mutation was invoked on this branch. A failed release still retains native custody.
        if (mayCancel) await release();
        throw error;
      }
      // Source and engine have released before this one-home native command. Failure retains enrollment.
      await release();
    },
  };
  bindWriterGenerationReader(guard, async (partition, input, obligation, work, retryHomeAdvance) => {
    const ids = keys(partition, input);
    // Name analysis can issue concurrent requests. Settle bytes in sequence when
    // this proof shares the validation turn's allowance.
    let previous = Promise.resolve();
    const transport: OpenSearch = work
      ? {
          ...options.search,
          request<T>(...[method, path, body, request]: Parameters<OpenSearch['request']>) {
            const response = previous.then(() =>
              options.search.request<T>(method, path, body, { ...request, work: work() }),
            );
            previous = response.then(
              () => undefined,
              () => undefined,
            );
            return response;
          },
        }
      : options.search;
    const target = await readSearchWriterPhysicalTarget(transport, options.index);
    for (let attempt = 0; ; attempt++) {
      const { snapshot } = await indexObservation(partition, ids);
      const subjects = validateIndexObservation(snapshot, partition, ids, obligation);
      const visible = ids.filter((id) => {
        const subject = subjects.get(id);
        return subject?.visibility === 'visible' && subject.redirect === null;
      });
      const counts = visible.length ? await options.listing.read(partition, visible) : undefined;
      const actions = await prepareBoundedSortKeys(transport, options.index, documentActions(snapshot, ids, counts));
      const versions = await withReadTransaction(options.pool, async (tx) => {
        const owner = await readPartition(tx, partition);
        if (!owner || owner.writeState !== 'active' || owner.position < snapshot.position) return null;
        if (owner.position > snapshot.position)
          return { status: 'home-advanced', epoch: owner.epoch, position: owner.position } as const;
        const rows = (
          await tx.query<CopyRow>(
            `SELECT original_id::text,incarnation,owner_epoch,writer_token,dispatch_state,
           source_position::text,visible_transaction_id,visible_position::text
           FROM search.identity_writer WHERE partition_no=$1 AND physical_target=$2 AND original_id=ANY($3::uuid[])`,
            [partition, options.index, ids],
          )
        ).rows;
        if (
          rows.length !== ids.length ||
          rows.some(
            (row) =>
              row.incarnation !== target.incarnation ||
              row.owner_epoch !== owner.epoch ||
              row.writer_token !== null ||
              row.dispatch_state !== 'settled' ||
              row.source_position === null ||
              row.visible_transaction_id === null ||
              row.visible_position === null ||
              BigInt(row.source_position) > snapshot.position ||
              BigInt(row.visible_position) > snapshot.position,
          )
        )
          return null;
        return new Map(rows.map((row) => [row.original_id, BigInt(row.source_position!)]));
      });
      if (versions && !(versions instanceof Map) && attempt === 0 && retryHomeAdvance?.()) continue;
      const current = await readSearchWriterPhysicalTarget(transport, options.index);
      if (!versions || current.incarnation !== target.incarnation || current.writeAlias !== target.writeAlias)
        return { status: 'unavailable' };
      if (!(versions instanceof Map)) return versions;
      return {
        status: 'settled',
        actions: actions.map((action) => ({ ...action, version: versions.get(action.id)! })),
      };
    }
  });
  return guard;
}

export type SearchIdentityWriterFence = Readonly<{
  state: 'draining' | 'closed';
  gate: IdentityNativeReceipt;
  writer: WriterEnrollment | null;
  settlement: SearchRetainedCopy['visible'];
  sourcePosition: bigint | null;
}>;

/** Install the real home-local structural close, including first absence, and observe in-flight custody.
 * This is a local operational record, NEVER a fixed participant completion or a complete-support proof.
 * There is deliberately no timeout, force-release, caller completion flag or reopen method.
 */
export async function fenceSearchIdentityWriter(
  pool: Pool,
  options: Readonly<{ job: IdentityJobRef; original: string; index: string; search: OpenSearch }>,
): Promise<SearchIdentityWriterFence> {
  const partition = subjectPartition(options.original);
  const { incarnation } = await readSearchWriterPhysicalTarget(options.search, options.index);
  const result = await runCommand(pool, { maintenance: true, partition }, async (tx, context) => {
    await identityEpochStore().admitHomeEffect(tx, {
      kind: 'structural',
      job: options.job,
      original: options.original,
    });
    const receipt = await native(tx, context.transactionId);
    await lockWriterPublicationAdmission(tx, options.index);
    const previous = (
      await tx.query(
        `SELECT * FROM search.identity_writer
       WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3 FOR UPDATE`,
        [partition, options.index, options.original],
      )
    ).rows[0];
    if (previous && (previous.owner_epoch !== receipt.epoch || previous.incarnation !== incarnation))
      throw unavailable('Search writer incarnation or home requires native handoff custody');
    const point = (transactionId: string | null, position: string | null): IdentityNativeReceipt | null =>
      transactionId === null ? null : { partition, epoch: receipt.epoch, transactionId, position: BigInt(position!) };
    // A cancelled successor keeps the prior visibility, but has a
    // separate, positioned cancellation transaction of its own.
    const settlement = (row: typeof previous) =>
      row.visible_as_observation && row.visible_transaction_id === row.settled_transaction_id
        ? writerVisibility(partition, row)
        : point(row.settled_transaction_id, row.settled_position);
    const decode = (row: typeof previous): SearchIdentityWriterFence => ({
      state: row.writer_token === null ? 'closed' : 'draining',
      gate: point(row.closed_transaction_id, row.closed_position)!,
      writer: activeEnrollment(partition, row),
      settlement: settlement(row),
      sourcePosition: row.source_position === null ? null : BigInt(row.source_position),
    });
    if (previous?.closed_job) {
      if (previous.closed_job !== options.job.jobId || BigInt(previous.closed_epoch) !== options.job.epoch)
        throw unavailable('Search writer is closed for another native identity job');
      return noEffect(decode(previous));
    }
    if (!previous && (await tx.query(readPublicationFence, [options.index])).rowCount)
      throw unavailable('Search generation is fenced for native publication');
    const written = await tx.query(fence.sql, [
      partition,
      options.index,
      options.original,
      incarnation,
      receipt.epoch,
      options.job.jobId,
      options.job.epoch.toString(),
      receipt.transactionId,
      receipt.position.toString(),
    ]);
    if (written.rowCount !== 1) throw unavailable('Search writer structural close raced enrollment or handoff');
    recordIdentityEpochNativeCommit(tx, 'search-canonical-index');
    return {
      value: {
        state: previous?.writer_token ? ('draining' as const) : ('closed' as const),
        gate: receipt,
        writer: previous ? activeEnrollment(partition, previous) : null,
        settlement: previous ? settlement(previous) : null,
        sourcePosition: previous?.source_position == null ? null : BigInt(previous.source_position),
      },
      events: changed(),
    };
  });
  return result.value;
}

/** Provisional publication surface until the native producer installs its admission/copy barrier.
 * Composing these methods with the real ordinary writer grants no publication authority.
 */
const publicationUnavailable = async (): Promise<PublicFilterConsumerUnavailable> => ({
  status: 'unready',
  reason: 'source_pending',
  cost: {
    inputKeys: 0,
    candidates: 0,
    accessPoints: 0,
    dependencyPoints: 0,
    engineSearches: 0,
    engineIteratorSteps: 0,
    outputSlots: 0,
    resultWrites: 0,
    frontierWrites: 0,
  },
});
export const unavailableSearchWriterPublication: Omit<SearchWriterPublicationGuard, 'write'> = Object.freeze({
  fencePublication: publicationUnavailable,
  drainPublication: publicationUnavailable,
  adoptPublication: publicationUnavailable,
  releasePublication: publicationUnavailable,
});
